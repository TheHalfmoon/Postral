import {
  BadRequestException, Body, ConflictException, Controller, ForbiddenException,
  Get, Header, Headers, HttpException, NotFoundException, Post, Res, StreamableFile, UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { getCookieUrlFromDomain } from '@postral/helpers/subdomain/subdomain.management';
import { compare } from 'bcrypt';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { mastodonEnabled } from '@postral/helpers/commercial/delivery';
import type { Organization, User } from '@prisma/client';
import { GetOrgFromRequest } from '@postral/nestjs-libraries/user/org.from.request';
import { GetUserFromRequest } from '@postral/nestjs-libraries/user/user.from.request';
import { PrismaService } from '@postral/nestjs-libraries/database/prisma/prisma.service';
import catalog from '@postral/helpers/commercial/catalog.json';
import { directSession } from './commercial-session';

type Principal = Pick<User, 'id'>;
type Tenant = Pick<Organization, 'id'>;

const draftIdentity = z.object({
  expectedOrg: z.string().min(1).max(128),
  spaceId: z.string().uuid(), brandId: z.string().uuid(),
  postId: z.string().min(1).max(128), channelId: z.string().min(1).max(128),
  revision: z.string().min(1).max(64),
});
const reviewRequest = draftIdentity.extend({ approve: z.boolean() }).strict();
const scheduleRequest = draftIdentity.extend({
  publishDate: z.string().datetime({ precision: 3 }),
}).strict();

@UseGuards(directSession)
@Controller('/commercial')
export class CommercialRoutes {
  constructor(private readonly db: PrismaService) {}

  private enabled() {
    if (process.env.POSTRAL_CLOUD_PREVIEW !== '1') throw new NotFoundException();
  }

  @Get('/preferences')
  @Header('Cache-Control', 'private, no-store')
  async preferences(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal) {
    this.enabled();
    const [row] = await this.db.$queryRaw<object[]>`
      SELECT name,bio,success,failure,streak,info,revision FROM postral.account_preferences
      WHERE id=${user.id} AND postral.member_role(${org.id},id) IS NOT NULL`;
    if (!row) throw new ForbiddenException();
    return row;
  }

  @Post('/preferences')
  @Header('Cache-Control', 'private, no-store')
  async savePreferences(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal,
                        @Headers('x-postral-action') action: string, @Body() input: unknown) {
    this.enabled();
    if (action !== 'preferences') throw new ForbiddenException();
    const parsed = z.object({
      expectedOrg: z.string().min(1).max(128), revision: z.string().regex(/^[0-9a-f]{64}$/),
      name: z.string().trim().min(3).max(80).regex(/^[^<>\p{Cc}]+$/u),
      bio: z.string().trim().max(500).regex(/^[^<>\p{Cc}]*$/u),
      success: z.boolean(), failure: z.boolean(), streak: z.boolean(), info: z.boolean(),
    }).strict().safeParse(input);
    if (!parsed.success) throw new BadRequestException('Invalid preferences');
    const data = parsed.data;
    if (data.expectedOrg !== org.id) throw new ConflictException('Organization changed');
    return this.db.$transaction(async tx => {
      const [access] = await tx.$queryRaw<object[]>`
        SELECT u.id FROM "User" u JOIN "UserOrganization" m ON m."userId"=u.id
        JOIN "Organization" o ON m."organizationId"=o.id
        WHERE u.id=${user.id} AND o.id=${org.id} AND u.activated AND NOT m.disabled
          AND u."deletedAt" IS NULL AND o."deletedAt" IS NULL
        FOR UPDATE OF u FOR SHARE OF m,o`;
      if (!access) throw new ForbiddenException();
      const changed = await tx.$executeRaw`
        UPDATE "User" u SET name=${data.name},bio=${data.bio},
          "sendSuccessEmails"=${data.success},"sendFailureEmails"=${data.failure},
          "sendStreakEmails"=${data.streak},"sendInfoEmails"=${data.info},
          "updatedAt"=clock_timestamp() AT TIME ZONE 'UTC'
        FROM postral.account_preferences p WHERE p.id=u.id AND p.id=${user.id} AND p.revision=${data.revision}`;
      if (changed !== 1) throw new ConflictException('Refresh account preferences');
      await tx.$executeRaw`INSERT INTO postral.audit(org,actor,action)
        VALUES ('platform',${user.id},'preferences-updated')`;
      const [saved] = await tx.$queryRaw<object[]>`
        SELECT name,bio,success,failure,streak,info,revision FROM postral.account_preferences WHERE id=${user.id}`;
      return saved;
    });
  }

  @Post('/close-account')
  @Header('Cache-Control', 'private, no-store')
  async closeAccount(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal,
                     @Headers('x-postral-action') action: string, @Body() input: unknown,
                     @Res({passthrough:true}) response: Response) {
    this.enabled();
    if (action !== 'close-account') throw new ForbiddenException();
    const parsed = z.object({
      expectedOrg: z.string().min(1).max(128), confirmation: z.literal('DELETE'),
      password: z.string().min(1).max(1024),
    }).strict().safeParse(input);
    if (!parsed.success) throw new BadRequestException('Confirm account deletion');
    if (parsed.data.expectedOrg !== org.id) throw new ConflictException('Organization changed');
    const [actor] = await this.db.$queryRaw<{password:string}[]>`
      SELECT password FROM "User" WHERE id=${user.id} AND password IS NOT NULL
      AND "providerName"='LOCAL' AND postral.member_role(${org.id},id)='SUPERADMIN'`;
    if (!actor || !await compare(parsed.data.password,actor.password)) throw new ForbiddenException();
    // Hash comparison runs outside database locks. Recheck the exact stored
    // credential after locking, so an intervening reset invalidates consent.
    const domain = getCookieUrlFromDomain(process.env.FRONTEND_URL!);
    await this.db.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "Organization" WHERE id=${org.id} FOR UPDATE`;
      const [current] = await tx.$queryRaw<{password:string|null}[]>`
        SELECT password FROM "User" WHERE id=${user.id} FOR UPDATE`;
      if (current?.password !== actor.password) throw new ForbiddenException();
      const [result] = await tx.$queryRaw<{closed:boolean}[]>`
        SELECT postral.close_trial(${org.id},${user.id}) AS closed`;
      if (!result?.closed) throw new ConflictException('This account requires assisted closure');
    });
    // The console redirects after reading the result. The generic logout
    // header would navigate away before it can confirm the transaction.
    for (const name of ['auth','showorg','impersonate','connect']) {
      response.clearCookie(name, {domain, path:'/', ...(!process.env.NOT_SECURED ?
        {secure:true, httpOnly:true, sameSite:'none' as const} : {})});
    }
    return {deleted:true};
  }

  @Get('/overview')
  @Header('Cache-Control', 'no-store')
  async overview(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal) {
    this.enabled();
    // Resolve membership inside the same statement as the counts. Never read
    // an org identifier from the query string or return provider credentials.
    const [row] = await this.db.$queryRaw<{ result: object }[]>`
      SELECT jsonb_build_object(
        'orgId',o.id, 'name',o.name, 'role',m.role,
        'contract',CASE WHEN c.org IS NULL THEN NULL ELSE jsonb_build_object(
          'plan',c.plan,'state',CASE WHEN c.state='cancelled' THEN c.state WHEN c.ends <= clock_timestamp() THEN 'expired' ELSE c.state END,
          'ends',c.ends,'trialEnd',c.trial_end,'version',c.version,
          'channels',postral.capacity(o.id,'channels'),'scheduled',postral.capacity(o.id,'scheduled')) END,
        'spaces',coalesce((SELECT jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'role',sm.level,
          'brands',(SELECT count(*) FROM postral.brand b WHERE b.org=s.org AND b.space=s.id)) ORDER BY s.name)
          FROM postral.space s JOIN postral.member sm ON sm.org=s.org AND sm.space=s.id
          WHERE s.org=o.id AND sm.actor=${user.id}), '[]'::jsonb),
        'channels',(SELECT count(*) FROM "Integration" i WHERE i."organizationId"=o.id AND NOT i.disabled AND i."deletedAt" IS NULL),
        'posts',(SELECT jsonb_object_agg(p.state,p.n) FROM
          (SELECT state,count(*) n FROM "Post" WHERE "organizationId"=o.id AND "deletedAt" IS NULL
            AND "parentPostId" IS NULL GROUP BY state) p),
        'history',CASE WHEN m.role='SUPERADMIN' THEN coalesce((SELECT jsonb_agg(jsonb_build_object(
          'kind',h.kind,'at',h.at) ORDER BY h.seq DESC) FROM
          (SELECT kind,at,seq FROM postral.history WHERE org=o.id ORDER BY seq DESC LIMIT 12) h),'[]'::jsonb) ELSE '[]'::jsonb END
      ) result
      FROM "Organization" o LEFT JOIN postral.contract c ON c.org=o.id
      CROSS JOIN LATERAL (SELECT postral.member_role(o.id,${user.id}) AS role) m
      WHERE o.id=${org.id} AND m.role IS NOT NULL`;
    if (!row) throw new ForbiddenException();
    return row.result;
  }

  @Post('/trial')
  async trial(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal,
              @Headers('x-postral-action') action: string, @Body('name') input: unknown,
              @Body('expectedOrg') expectedOrg: unknown) {
    this.enabled();
    if (action !== 'trial') throw new ForbiddenException();
    if (expectedOrg !== org.id) throw new ConflictException('Organization changed');
    if (typeof input !== 'string' || !input.trim() || input.trim().length > 80) {
      throw new BadRequestException('Workspace name must be 1–80 characters');
    }
    try {
      const [created] = await this.db.$queryRaw<{spaceId: string}[]>`
        SELECT postral.start_trial(${org.id},${user.id},${catalog.version},${input.trim()})::text AS "spaceId"`;
      return created;
    } catch (error) {
      const code = (error as {meta?: {code?: string}}).meta?.code;
      if (code === '42501') throw new ForbiddenException();
      if (code === 'P0001') throw new ConflictException('Review the existing subscription');
      throw error;
    }
  }

  @Get('/team')
  @Header('Cache-Control', 'no-store')
  async team(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal) {
    this.enabled();
    const [row] = await this.db.$queryRaw<{result: object}[]>`
      SELECT jsonb_build_object(
        'orgId',${org.id}::text,'address',a.address,
        'spaces',coalesce((
          SELECT jsonb_agg(jsonb_build_object(
            'id',s.id,'name',s.name,'limit',postral.capacity(s.org,'members'),'used',postral.seats(s.org),
            'invites',coalesce((
              SELECT jsonb_agg(jsonb_build_object(
                'id',i.id,'label',i.label,'state',CASE WHEN i.accepted IS NULL THEN 'pending' ELSE 'accepted' END
              ) ORDER BY i.label,i.id)
              FROM postral.workspace_invite i
              WHERE (i.org,i.space)=(s.org,s.id) AND i.revoked IS NULL
                AND (i.accepted IS NOT NULL OR i.expires>clock_timestamp())
            ),'[]'::jsonb)
          ) ORDER BY s.name,s.id)
          FROM postral.space s JOIN postral.member m ON (m.org,m.space)=(s.org,s.id)
          WHERE s.org=${org.id} AND m.actor=a.actor AND m.level='owner'
            AND postral.member_role(s.org,a.actor)='SUPERADMIN'
        ),'[]'::jsonb),
        'inbox',coalesce((
          SELECT jsonb_agg(jsonb_build_object(
            'id',i.id,'space',i.name,'state',CASE WHEN i.accepted IS NULL THEN 'pending' ELSE 'accepted' END,
            'brands',coalesce((SELECT jsonb_agg(b.name ORDER BY b.name,b.id) FROM postral.brand b
               WHERE i.accepted IS NOT NULL AND (b.org,b.space)=(i.org,i.space)),'[]'::jsonb)
          ) ORDER BY i.name,i.id)
          FROM postral.visible_invite i WHERE i.recipient=a.actor
        ),'[]'::jsonb)
      ) AS result FROM postral.team_address a
      WHERE a.actor=${user.id} AND postral.member_role(${org.id},a.actor) IS NOT NULL`;
    if (!row) throw new ForbiddenException();
    return row.result;
  }

  @Post('/team')
  @Header('Cache-Control', 'no-store')
  async changeTeam(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal,
                   @Headers('x-postral-action') action: string, @Body() input: unknown) {
    this.enabled();
    if (action !== 'team') throw new ForbiddenException();
    const expectedOrg = z.string().min(1).max(128);
    const parsed = z.union([
      z.object({
        expectedOrg, action:z.literal('invite'), spaceId:z.string().uuid(), address:z.string().uuid(),
        label:z.string().trim().min(1).max(64).regex(/^[^<>\x00-\x1f\x7f]+$/),
      }).strict(),
      z.object({expectedOrg,action:z.enum(['accept','revoke']),id:z.string().uuid()}).strict(),
    ]).safeParse(input);
    if (!parsed.success) throw new BadRequestException('Check the team request');
    const data = parsed.data;
    if (data.expectedOrg !== org.id) throw new ConflictException('Organization changed');
    const invite = data.action === 'invite' ? data : null;
    const item = data.action === 'invite' ? data.spaceId : data.id;
    try {
      const [changed] = await this.db.$queryRaw<{id:string}[]>`
        SELECT postral.team_change(${org.id},${user.id},${data.action},${item}::uuid,
          ${invite?.address ?? null}::uuid,${invite?.label ?? null}::text)::text AS id`;
      return changed;
    } catch (error) {
      const code = (error as {meta?: {code?: string}}).meta?.code;
      if (code === '42501') throw new ForbiddenException();
      if (code && ['P0001','23505','23514'].includes(code)) {
        throw new ConflictException('Check the invitation and workspace capacity');
      }
      throw error;
    }
  }

  @Post('/contribution')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Content-Security-Policy', "default-src 'none'; sandbox")
  async contribution(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal,
                     @Headers('x-postral-action') action: string, @Body() input: unknown) {
    this.enabled();
    if (action !== 'contribution') throw new ForbiddenException();
    const id = z.string().uuid();
    const base = {expectedOrg:z.string().min(1).max(128),inviteId:id};
    const reference = {...base,briefId:id,digest:z.string().regex(/^[a-f0-9]{64}$/)};
    const parsed = z.union([
      z.object({...base,action:z.literal('view')}).strict(),
      z.object({...base,action:z.literal('assign'),mediaId:id}).strict(),
      z.object({...reference,action:z.literal('submit'),text:z.string().trim().min(1).max(2000).regex(/^[^<>\x00]+$/)}).strict(),
      z.object({...reference,action:z.literal('preview')}).strict(),
      z.object({...reference,action:z.enum(['approve','return']),expectedText:z.string().min(1).max(2000).regex(/^[^<>\x00]+$/)}).strict(),
    ]).safeParse(input);
    if (!parsed.success) throw new BadRequestException('Check the submission');
    const data = parsed.data;
    if (data.expectedOrg !== org.id) throw new ConflictException('Organization changed');

    return this.db.$transaction(async tx => {
      // A contributor stays signed in to their own organization. Resolve the
      // destination through the accepted invitation. Serialize with revocation.
      const access = await tx.$queryRaw<{org:string}[]>`
        SELECT o.id AS org FROM postral.workspace_invite i JOIN "Organization" o ON o.id=i.org
        WHERE i.id=${data.inviteId}::uuid AND i.accepted IS NOT NULL AND i.revoked IS NULL
          AND ((i.issuer=${user.id} AND i.org=${org.id}) OR i.recipient=${user.id})
        FOR NO KEY UPDATE OF o`;
      if (!access.length) throw new ForbiddenException();
      const [grant] = await tx.$queryRaw<{org:string,space:string,owner:boolean}[]>`
        SELECT i.org,i.space,i.issuer=${user.id} AS owner
        FROM postral.visible_invite i
        WHERE i.id=${data.inviteId}::uuid AND i.accepted IS NOT NULL
          AND ((i.issuer=${user.id} AND i.org=${org.id}) OR i.recipient=${user.id})
          AND postral.member_role(${org.id},${user.id}) IS NOT NULL
          AND postral.owner_at(i.org,i.issuer,i.space)`;
      if (!grant) throw new ForbiddenException();
      if (data.action==='view') {
        const [brief] = await tx.$queryRaw<{id:string,imageName:string,digest:string,state:string,text:string|null}[]>`
          SELECT c.id,w.display_name AS "imageName",encode(c.digest,'hex') AS digest,c.body AS text,
            CASE WHEN c.decision THEN 'approved' WHEN NOT c.decision THEN 'returned'
              WHEN c.body IS NULL THEN 'assigned' ELSE 'submitted' END AS state
          FROM postral.contribution c JOIN postral.workspace_media w ON c.media=w.media
          WHERE c.invite=${data.inviteId}::uuid`;
        const images = grant.owner && !brief ? await tx.$queryRaw<{id:string,name:string}[]>`
          SELECT id,name FROM postral.media_listing
          WHERE org=${grant.org} AND "spaceId"=${grant.space}::uuid
          ORDER BY "createdAt" DESC,id LIMIT 50` : [];
        return {inviteId:data.inviteId,owner:grant.owner,images,brief:brief ?? null};
      }
      if (data.action==='preview') {
        const [row] = await tx.$queryRaw<{payload:Uint8Array}[]>`
          SELECT w.payload FROM postral.contribution c JOIN postral.workspace_media w ON w.media=c.media
          WHERE c.invite=${data.inviteId}::uuid AND c.id=${data.briefId}::uuid
            AND c.digest=decode(${data.digest},'hex') AND sha256(w.payload)=c.digest`;
        if (!row) throw new ConflictException('Review the assigned image');
        return new StreamableFile(Buffer.from(row.payload), {type:'image/webp'});
      }
      if (grant.owner === (data.action==='submit')) throw new ForbiddenException();
      let result: {id:string}[];
      if (data.action==='assign') {
        result = await tx.$queryRaw<{id:string}[]>`
          INSERT INTO postral.contribution(org,space,invite,media,digest)
          SELECT w.org,w.space,${data.inviteId}::uuid,w.media,w.digest
          FROM postral.workspace_media w JOIN postral.media_listing l ON l.id=w.media
          WHERE w.org=${grant.org} AND w.space=${grant.space}::uuid AND w.media=${data.mediaId}
          ON CONFLICT (invite) DO NOTHING RETURNING id`;
      } else if (data.action==='submit') {
        result = await tx.$queryRaw<{id:string}[]>`
          UPDATE postral.contribution SET body=${data.text},submitted_at=clock_timestamp()
          WHERE invite=${data.inviteId}::uuid AND id=${data.briefId}::uuid
            AND digest=decode(${data.digest},'hex') AND body IS NULL RETURNING id`;
      } else {
        result = await tx.$queryRaw<{id:string}[]>`
          UPDATE postral.contribution SET decision=${data.action==='approve'},decided_at=clock_timestamp()
          WHERE invite=${data.inviteId}::uuid AND id=${data.briefId}::uuid
            AND digest=decode(${data.digest},'hex') AND body=${data.expectedText} AND decision IS NULL RETURNING id`;
      }
      if (!result.length) throw new ConflictException('Review the current submission');
      await tx.$executeRaw`INSERT INTO postral.audit(org,actor,action,target)
        VALUES(${grant.org},${user.id},${'contribution.'+data.action},${result[0].id})`;
      return result[0];
    });
  }

  @Get('/targets')
  @Header('Cache-Control', 'no-store')
  async targets(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal) {
    this.enabled();
    const [row] = await this.db.$queryRaw<{result: object}[]>`
      SELECT jsonb_build_object('orgId',${org.id}::text,'items',coalesce((
        SELECT jsonb_agg(jsonb_build_object(
          'spaceId',c.space,'space',c.space_name,'brandId',c.brand,'brand',c.brand_name,
          'channelId',c.channel,'channel',c.channel_name,'provider',c.provider)
          ORDER BY c.space_name,c.brand_name,c.channel_name,c.channel)
        FROM postral.owner_channel c WHERE c.org=${org.id} AND c.actor=${user.id}
          AND c.available AND (SELECT postral.capacity(${org.id},'scheduled'))>0
      ),'[]'::jsonb)) AS result
      WHERE postral.member_role(${org.id},${user.id})='SUPERADMIN'`;
    if (!row) throw new ForbiddenException();
    return row.result;
  }

  @Post('/drafts')
  @Header('Cache-Control', 'no-store')
  async createDraft(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal,
                    @Headers('x-postral-action') action: string, @Body() input: unknown) {
    this.enabled();
    if (action !== 'draft') throw new ForbiddenException();
    const parsed = draftIdentity.omit({ postId: true, revision: true }).extend({
      requestId: z.string().uuid(),
      studioAttempt: z.string().uuid().optional(),
      alsoChannelId: z.string().min(1).max(128).optional(),
      content: z.string().trim().min(1).max(2000).regex(/^[^<>\u0000]+$/),
      publishDate: z.string().datetime({ precision: 3 }),
    }).strict().safeParse(input);
    if (!parsed.success) throw new BadRequestException('Check the text and UTC date');
    const data = parsed.data;
    if (data.expectedOrg !== org.id) throw new ConflictException('Organization changed');
    const publishDate = new Date(data.publishDate);
    if (!Number.isFinite(publishDate.getTime()) || publishDate.toISOString() !== data.publishDate) {
      throw new BadRequestException('Use an exact UTC date');
    }
    if (data.alsoChannelId===data.channelId) throw new BadRequestException('Choose distinct channels');
    const channels=data.alsoChannelId ? [data.channelId,data.alsoChannelId] : [data.channelId];
    return this.db.$transaction(async tx => {
      // Lock destinations in a fixed order regardless of which one is primary.
      // Both must belong to this one workspace and brand.
      const targets = await tx.$queryRaw<{channel:string,provider:string}[]>`
        SELECT c.channel,c.provider FROM postral.owner_channel c
        JOIN "Integration" i ON i.id=c.channel
        WHERE c.org=${org.id} AND c.actor=${user.id}
          AND c.channel IN (${data.channelId},${data.alsoChannelId ?? data.channelId})
          AND c.space=${data.spaceId}::uuid AND c.brand=${data.brandId}::uuid AND c.available
        ORDER BY i.id FOR SHARE OF i,c`;
      if (targets.length!==channels.length) throw new ForbiddenException();
      await tx.$queryRaw`SELECT id FROM "Organization" WHERE id=${org.id} FOR NO KEY UPDATE`;
      const [scope] = await tx.$queryRaw<{allowed:boolean,active:boolean}[]>`
        SELECT postral.owner_at(${org.id},${user.id},${data.spaceId}::uuid) AS allowed,
               postral.capacity(${org.id},'scheduled') > 0 AS active`;
      if (!scope?.allowed || !scope.active) throw new ForbiddenException();
      // Studio uses the generation key for the editable draft. Even a lost
      // response cannot fork a second draft or redirect it to another client.
      const [attempt] = await tx.$queryRaw<{eligible:boolean}[]>`
        SELECT actor=${user.id} AND space=${data.spaceId}::uuid AND completed_at IS NOT NULL
          AND failed_at IS NULL AS eligible
        FROM postral.draft_attempt WHERE org=${org.id} AND request_id=${data.requestId}::uuid`;
      if ((attempt || data.studioAttempt) && (!attempt?.eligible || data.alsoChannelId ||
          data.studioAttempt?.toLowerCase() !== data.requestId.toLowerCase())) {
        throw new ForbiddenException();
      }
      const [previous] = await tx.$queryRaw<{id:string,alsoId:string|null,same:boolean}[]>`
        SELECT r.post AS id,a.post AS "alsoId",
          (r.actor=${user.id} AND r.space=${data.spaceId}::uuid AND r.brand=${data.brandId}::uuid
            AND r.campaign_id IS NULL AND r.channel=${data.channelId} AND p."integrationId"=r.channel AND p."deletedAt" IS NULL
            AND p.content=${data.content} AND p."group"=r.request::text
            AND p."publishDate"=(${data.publishDate}::timestamptz AT TIME ZONE 'UTC')
            AND a.channel IS NOT DISTINCT FROM ${data.alsoChannelId ?? null}::text
            AND (r.paired_with IS NULL OR (
              (a.actor,a.space,a.brand)=(r.actor,r.space,r.brand)
              AND q."integrationId"=a.channel AND q."deletedAt" IS NULL
              AND q.content=p.content AND q."publishDate"=p."publishDate" AND q."group"=a.request::text
            ))) AS same
        FROM postral.draft_request r LEFT JOIN "Post" p ON p.id=r.post AND p."organizationId"=r.org
        LEFT JOIN postral.draft_request a ON (a.org,a.request)=(r.org,r.paired_with)
        LEFT JOIN "Post" q ON q.id=a.post AND q."organizationId"=a.org
        WHERE r.org=${org.id} AND r.request=${data.requestId}::uuid`;
      if (previous) {
        if (!previous.same) throw new ConflictException('Review the existing draft');
        return previous.alsoId ? { id:previous.id,alsoId:previous.alsoId } : { id:previous.id };
      }
      if (publishDate.getTime() <= Date.now()) throw new BadRequestException('Select a future time');
      const paired=data.alsoChannelId ? randomUUID() : null;
      const ids:string[]=[];
      for (const channel of channels) {
        const target=targets.find(t=>t.channel===channel);
        if (!target) throw new ForbiddenException();
        const group=channel===data.channelId ? data.requestId.toLowerCase() : paired!;
        const post = await tx.post.create({
          data: {
            organizationId: org.id, integrationId: channel, group,
            creationMethod: 'WEB', state: 'DRAFT', content: data.content, publishDate,
            image: '[]', settings: JSON.stringify({ __type: target.provider }),
          }, select: { id:true },
        });
        await tx.$executeRaw`INSERT INTO postral.draft_request(org,request,actor,space,brand,channel,post,paired_with)
          VALUES(${org.id},${group}::uuid,${user.id},${data.spaceId}::uuid,${data.brandId}::uuid,
            ${channel},${post.id},${channel===data.channelId ? paired : null}::uuid)`;
        await tx.$executeRaw`INSERT INTO postral.audit(org,actor,action,target)
          VALUES(${org.id},${user.id},'draft-created',${post.id})`;
        ids.push(post.id);
      }
      return paired ? {id:ids[0],alsoId:ids[1]} : {id:ids[0]};
    });
  }

  @Post('/campaigns')
  @Header('Cache-Control', 'no-store')
  async campaign(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal,
                 @Headers('x-postral-action') action: string, @Body() input: unknown) {
    this.enabled();
    if (action !== 'campaign') throw new ForbiddenException();
    const parsed = draftIdentity.omit({postId:true,revision:true}).extend({
      studioAttempt:z.string().uuid(),
      items:z.array(z.object({
        content:z.string().trim().min(1).max(2000).regex(/^[^<>\u0000]+$/),
        publishDate:z.string().datetime({precision:3}),
      }).strict()).length(3),
    }).strict().safeParse(input);
    if (!parsed.success) throw new BadRequestException('Check the three campaign drafts');
    const data=parsed.data;
    if (data.expectedOrg!==org.id) throw new ConflictException('Organization changed');
    const campaignId=data.studioAttempt.toLowerCase();
    const dates=data.items.map(item=>new Date(item.publishDate));
    if (new Set(data.items.map(item=>item.content)).size!==3 ||
        dates.some((date,i)=>!Number.isFinite(date.getTime()) ||
          date.toISOString()!==data.items[i].publishDate || (i>0 && date<=dates[i-1]))) {
      throw new BadRequestException('Use distinct drafts in chronological UTC order');
    }

    // Reserve the same request key as the single-draft transfer. Serializing
    // at the tenant lock makes competing saves mutually exclusive, even if
    // the client lost a response. Each post has its own group and revision.
    return this.db.$transaction(async tx=>{
      const [target]=await tx.$queryRaw<{provider:string}[]>`
        SELECT c.provider FROM postral.owner_channel c JOIN "Integration" i ON i.id=c.channel
        WHERE c.org=${org.id} AND c.actor=${user.id} AND c.channel=${data.channelId}
          AND c.space=${data.spaceId}::uuid AND c.brand=${data.brandId}::uuid AND c.available
        FOR SHARE OF i,c`;
      if (!target) throw new ForbiddenException();
      await tx.$queryRaw`SELECT id FROM "Organization" WHERE id=${org.id} FOR NO KEY UPDATE`;
      const [eligible]=await tx.$queryRaw<{ok:boolean}[]>`
        SELECT postral.owner_at(a.org,a.actor,a.space) AND postral.capacity(a.org,'scheduled')>0 AS ok
        FROM postral.draft_attempt a JOIN postral.campaign_proposal c USING(org,request_id)
        WHERE a.org=${org.id} AND a.actor=${user.id} AND a.space=${data.spaceId}::uuid
          AND a.request_id=${campaignId}::uuid AND a.completed_at IS NOT NULL AND a.failed_at IS NULL`;
      if (!eligible?.ok) throw new ForbiddenException();
      const prior=await tx.$queryRaw<{id:string;position:number;content:string;date:string;matches:boolean}[]>`
        SELECT r.post AS id,r.campaign_index AS position,p.content,
          to_char(p."publishDate",'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS date,
          (r.campaign_id=${campaignId}::uuid AND r.actor=${user.id}
            AND r.space=${data.spaceId}::uuid AND r.brand=${data.brandId}::uuid
            AND r.channel=${data.channelId} AND p."integrationId"=r.channel AND p."deletedAt" IS NULL
            AND p."group"=r.request::text) AS matches
        FROM postral.draft_request r LEFT JOIN "Post" p ON (p."organizationId",p.id)=(r.org,r.post)
        WHERE r.org=${org.id} AND (r.request=${campaignId}::uuid OR r.campaign_id=${campaignId}::uuid)
        ORDER BY r.campaign_index`;
      if (prior.length) {
        if (prior.length!==3 || prior.some((row,i)=>!row.matches || row.position!==i+1 ||
            row.content!==data.items[i].content || row.date!==data.items[i].publishDate)) {
          throw new ConflictException('Review existing workspace drafts');
        }
        return {campaignId,ids:prior.map(row=>row.id)};
      }
      if (dates[0].getTime()<=Date.now()) throw new BadRequestException('Select future times');
      const ids:string[]=[];
      for (const [i,item] of data.items.entries()) {
        const group=i===0 ? campaignId : randomUUID();
        const post=await tx.post.create({data:{
          organizationId:org.id,integrationId:data.channelId,group,creationMethod:'WEB',
          state:'DRAFT',content:item.content,publishDate:dates[i],image:'[]',
          settings:JSON.stringify({__type:target.provider}),
        },select:{id:true}});
        await tx.$executeRaw`INSERT INTO postral.draft_request
          (org,request,actor,space,brand,channel,post,campaign_id,campaign_index)
          VALUES(${org.id},${group}::uuid,${user.id},${data.spaceId}::uuid,${data.brandId}::uuid,
            ${data.channelId},${post.id},${campaignId}::uuid,${i+1}::int)`;
        await tx.$executeRaw`INSERT INTO postral.audit(org,actor,action,target)
          VALUES(${org.id},${user.id},'draft-created',${post.id})`;
        ids.push(post.id);
      }
      await tx.$executeRaw`INSERT INTO postral.audit(org,actor,action,target)
        VALUES(${org.id},${user.id},'campaign-created',${campaignId})`;
      return {campaignId,ids};
    });
  }

  @Post('/edits')
  @Header('Cache-Control', 'no-store')
  async edit(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal,
             @Headers('x-postral-action') action: string, @Body() input: unknown) {
    this.enabled();
    if (action !== 'edit') throw new ForbiddenException();
    const parsed = draftIdentity.extend({
      group: z.string().uuid(),
      content: z.string().trim().min(1).max(2000).regex(/^[^<>\u0000]+$/),
    }).strict().safeParse(input);
    if (!parsed.success) throw new BadRequestException('Check the draft and plain text');
    const data = parsed.data;
    if (data.expectedOrg !== org.id) throw new ConflictException('Organization changed');
    try {
      return await this.db.$transaction(async tx => {
        const [lock] = await tx.$queryRaw<{locked:boolean}[]>`
          SELECT postral.lock_owner_draft(${org.id},${user.id},${data.spaceId}::uuid,
            ${data.postId},${data.channelId}) AS locked`;
        if (!lock?.locked) throw new ConflictException('Reload the current draft');
        // Refresh eligibility on a new snapshot after waiting for the Post.
        const [current] = await tx.$queryRaw<{content:string}[]>`
          SELECT p.content FROM postral.text_draft d
          JOIN "Post" p ON (p."organizationId",p.id)=(d.org,d.post)
          JOIN postral.draft_request k ON (k.org,k.post,k.actor,k.space,k.brand,k.channel)=
            (d.org,d.post,${user.id},d.space,d.brand,d.channel)
          JOIN postral.channel_brand cb ON (cb.org,cb.space,cb.brand,cb.channel)=(d.org,d.space,d.brand,d.channel)
          JOIN "Integration" i ON (i."organizationId",i.id)=(d.org,d.channel)
          WHERE d.org=${org.id} AND d.post=${data.postId} AND d.channel=${data.channelId}
            AND d.space=${data.spaceId}::uuid AND d.brand=${data.brandId}::uuid
            AND p."group"=${data.group} AND p."group"=k.request::text AND p."lastMessageId" IS NULL AND d.revision=${data.revision}
            AND NOT EXISTS (SELECT FROM "TagsPosts" t WHERE t."postId"=d.post)
          FOR SHARE OF cb,i,k`;
        if (!current) throw new ConflictException('Reload the current draft');
        if (current.content===data.content) throw new BadRequestException('Change the text before saving');
        const [updated] = await tx.$queryRaw<{id:string;revision:string;group:string}[]>`
          UPDATE "Post" SET content=${data.content},
            "updatedAt"=greatest("updatedAt"+interval '1 millisecond',clock_timestamp() AT TIME ZONE 'UTC')
          WHERE id=${data.postId} AND "organizationId"=${org.id} AND state='DRAFT' AND "deletedAt" IS NULL
            AND "group"=${data.group} AND "integrationId"=${data.channelId}
            AND "updatedAt"=(${data.revision}::timestamptz AT TIME ZONE 'UTC')
          RETURNING id,"group",to_char("updatedAt",'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS revision`;
        if (!updated) throw new ConflictException('Reload the current draft');
        await tx.$executeRaw`INSERT INTO postral.audit(org,actor,action,target)
          VALUES(${org.id},${user.id},'draft-edited',${data.postId})`;
        return updated;
      });
    } catch (error) {
      if ((error as {meta?:{code?:string}}).meta?.code==='42501') throw new ForbiddenException();
      throw error;
    }
  }

  @Get('/reviews')
  @Header('Cache-Control', 'no-store')
  async reviews(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal) {
    this.enabled();
    const [row] = await this.db.$queryRaw<{result: object}[]>`
      SELECT jsonb_build_object('orgId',${org.id}::text,'items',coalesce((
        SELECT jsonb_agg(jsonb_build_object(
          'id',d.post,'revision',d.revision,'channelId',d.channel,'channel',d.channel_name,
          'provider',d.provider,'spaceId',d.space,'space',d.space_name,'brandId',d.brand,
          'brand',d.brand_name,'content',d.content,'publishDate',d.publish_date,'decision',r.decision)
          || CASE WHEN link.campaign_id IS NOT NULL THEN jsonb_build_object(
            'campaignId',link.campaign_id,'campaignIndex',link.campaign_index) ELSE '{}'::jsonb END
          || CASE WHEN d.edit_group IS NOT NULL THEN jsonb_build_object('group',d.edit_group) ELSE '{}'::jsonb END
          ORDER BY d.revision_time DESC,d.post)
        FROM (SELECT v.*,(
            SELECT p."group" FROM "Post" p JOIN postral.draft_request k ON (k.org,k.post)=(v.org,v.post)
            WHERE (p."organizationId",p.id)=(v.org,v.post) AND k.actor=${user.id}
              AND (k.space,k.brand,k.channel)=(v.space,v.brand,v.channel)
              AND p."lastMessageId" IS NULL AND p."group"=k.request::text
              AND NOT EXISTS (SELECT FROM "TagsPosts" t WHERE t."postId"=v.post)
          ) AS edit_group FROM postral.text_draft v
          JOIN postral.member m ON (m.org,m.space)=(v.org,v.space)
          WHERE v.org=${org.id} AND m.actor=${user.id} AND m.level='owner'
          ORDER BY v.revision_time DESC,v.post LIMIT 30) d
        LEFT JOIN postral.draft_request link ON (link.org,link.post,link.space,link.brand,link.channel)=
          (d.org,d.post,d.space,d.brand,d.channel)
        LEFT JOIN postral.review r ON (r.org,r.space,r.brand,r.channel,r.post,r.revision)=
          (d.org,d.space,d.brand,d.channel,d.post,d.revision_time)
      ),'[]'::jsonb)) AS result
      WHERE postral.member_role(${org.id},${user.id})='SUPERADMIN'`;
    if (!row) throw new ForbiddenException();
    return row.result;
  }

  @Post('/reviews')
  @Header('Cache-Control', 'no-store')
  async review(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal,
               @Headers('x-postral-action') action: string, @Body() input: unknown) {
    this.enabled();
    if (action !== 'review') throw new ForbiddenException();
    const parsed = reviewRequest.safeParse(input);
    if (!parsed.success) throw new BadRequestException('Invalid review request');
    const data = parsed.data;
    if (data.expectedOrg !== org.id) throw new ConflictException('Organization changed');
    try {
      const [result] = await this.db.$queryRaw<{decision:boolean}[]>`
        SELECT postral.review_text(${org.id},${user.id},${data.spaceId}::uuid,${data.brandId}::uuid,
          ${data.postId},${data.channelId},${data.revision},${data.approve}) AS decision`;
      return result;
    } catch (error) {
      const code = (error as {meta?: {code?: string}}).meta?.code;
      if (code === '42501') throw new ForbiddenException();
      if (code && ['23505','23514','P0001'].includes(code)) {
        throw new ConflictException('Reload and review the current revision');
      }
      throw error;
    }
  }

  @Post('/schedule')
  @Header('Cache-Control', 'no-store')
  async schedule(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal,
                 @Headers('x-postral-action') action: string, @Body() input: unknown) {
    this.enabled();
    if (action !== 'schedule') throw new ForbiddenException();
    const parsed = scheduleRequest.safeParse(input);
    if (!parsed.success) throw new BadRequestException('Invalid schedule request');
    const data = parsed.data;
    if (data.expectedOrg !== org.id) throw new ConflictException('Organization changed');
    try {
      const [row] = await this.db.$queryRaw<{result: object}[]>`
        SELECT postral.schedule_text(${org.id},${user.id},${data.spaceId}::uuid,${data.brandId}::uuid,
          ${data.postId},${data.channelId},${data.revision},${data.publishDate}) AS result`;
      return row.result;
    } catch (error) {
      const code = (error as {meta?: {code?: string}}).meta?.code;
      if (code === '42501') throw new ForbiddenException();
      const detail = (error as {meta?: {message?: string}}).meta?.message;
      if (code === '23514' && detail?.includes('scheduled post limit reached')) {
        throw new HttpException('Scheduled post limit reached', 429);
      }
      if (code && ['23505','23514','P0001'].includes(code)) {
        throw new ConflictException('Check the current approval, date, channel and plan');
      }
      throw error;
    }
  }


  @Post('/unschedule')
  @Header('Cache-Control', 'private, no-store')
  async unschedule(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal,
                   @Headers('x-postral-action') action: string, @Body() input: unknown) {
    this.enabled();
    if (action !== 'unschedule') throw new ForbiddenException();
    const parsed = scheduleRequest.extend({
      expectedStatus: z.enum(['held','consented']),
    }).strict().safeParse(input);
    if (!parsed.success) throw new BadRequestException('Invalid withdrawal request');
    const {expectedOrg,spaceId,brandId,postId,channelId,revision,publishDate,expectedStatus}=parsed.data;
    if (expectedOrg !== org.id) throw new ConflictException('Organization changed');
    return this.db.$transaction(async tx=>{
      // Consent and worker claims take the same Post lock. Inspect the delivery
      // in a fresh statement so a consent committed while we waited is visible.
      const [scheduled]=await tx.$queryRaw<object[]>`
        SELECT p.id FROM "Post" p
        JOIN postral.dispatch d ON (p."organizationId",p.id,p."integrationId",p."updatedAt")=
          (d.org,d.post,d.channel,d.revision)
        JOIN postral.channel_brand cb ON (cb.org,cb.space,cb.brand,cb.channel)=
          (d.org,d.space,d.brand,d.channel)
        WHERE d.org=${org.id} AND d.post=${postId} AND d.channel=${channelId}
          AND d.space=${spaceId}::uuid AND d.brand=${brandId}::uuid AND d.status='held'
          AND to_char(d.revision,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')=${revision}
          AND to_char(d.publish_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')=${publishDate}
          AND p."publishDate"=d.publish_at AT TIME ZONE 'UTC' AND p.state='QUEUE'
          AND p."deletedAt" IS NULL AND p."publishedAt" IS NULL
          AND p."releaseId" IS NULL AND p."releaseURL" IS NULL
        FOR UPDATE OF p FOR SHARE OF d,cb`;
      const [owner]=await tx.$queryRaw<{ok:boolean}[]>`
        SELECT postral.owner_at(${org.id},${user.id},${spaceId}::uuid) AS ok`;
      if (!owner?.ok) throw new ForbiddenException();
      if (!scheduled) throw new ConflictException('Refresh the current schedule');
      // The database archives a withdrawal and advances the draft revision,
      // invalidating approval. Withdrawal remains possible after plan expiry.
      const changed=await tx.$executeRaw`
        UPDATE "Post" p SET state='DRAFT',"updatedAt"=clock_timestamp() AT TIME ZONE 'UTC'
        WHERE p.id=${postId} AND p."organizationId"=${org.id} AND p.state='QUEUE'
          AND CASE WHEN ${expectedStatus}='held' THEN
            NOT EXISTS (SELECT FROM postral.delivery a WHERE a.post=p.id)
          ELSE EXISTS (
            SELECT FROM postral.delivery a WHERE a.post=p.id AND a.org=p."organizationId"
              AND a.revision=p."updatedAt" AND a.publish_at=p."publishDate" AT TIME ZONE 'UTC'
              AND a.instance=postral.instance_id() AND a.status='consented'
          ) END`;
      if (changed!==1) throw new ConflictException('Refresh the current schedule');
      await tx.$executeRaw`INSERT INTO postral.audit(org,actor,action,target)
        VALUES(${org.id},${user.id},'unscheduled',${postId})`;
      return {withdrawn:true};
    });
  }

  @Post('/consent')
  @Header('Cache-Control', 'no-store')
  async consent(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal,
                @Headers('x-postral-action') action: string, @Body() input: unknown) {
    this.enabled();
    if (!mastodonEnabled()) throw new NotFoundException();
    if (action !== 'consent') throw new ForbiddenException();
    const parsed = scheduleRequest.extend({
      accountId:z.string().regex(/^[1-9][0-9]{0,19}$/),
      content:z.string().min(1).max(1000),
    }).strict().safeParse(input);
    if (!parsed.success) throw new BadRequestException('Missing publication identity');
    const {expectedOrg,postId,revision}=parsed.data;
    if (expectedOrg!==org.id) throw new ConflictException('Organization changed');
    try {
      const {spaceId,brandId,channelId,accountId,content,publishDate}=parsed.data;
      return await this.db.$transaction(async tx=>{
        // consent_text locks the post, review, dispatch and current credentials.
        // Validate the resulting job against the exact confirmation shown to
        // the owner before a worker can see it. A mismatch rolls back its audit.
        const [row]=await tx.$queryRaw<{job:string}[]>`
          SELECT postral.consent_text(${org.id},${user.id},${postId},${revision}) AS job`;
        if (!row?.job) throw new ConflictException('Refresh the current schedule');
        const [matched]=await tx.$queryRaw<{ok:boolean}[]>`
          SELECT true AS ok FROM postral.delivery a
          JOIN postral.dispatch d USING(org,post,revision)
          JOIN "Post" p ON (p."organizationId",p.id)=(a.org,a.post)
          WHERE a.job=${row.job}::uuid AND a.org=${org.id} AND a.post=${postId}
            AND (d.space,d.brand,d.channel)=(${spaceId}::uuid,${brandId}::uuid,${channelId})
            AND a.publish_at=${publishDate}::timestamptz AND a.account=${accountId}
            AND p.content=${content}`;
        if (!matched?.ok) throw new ConflictException('Refresh the current schedule');
        return {accepted:true};
      });
    } catch(error) {
      const code=(error as {meta?:{code?:string}}).meta?.code;
      if(code==='42501') throw new ForbiddenException();
      if(code && ['23505','23514','P0001','22007'].includes(code)) {
        throw new ConflictException('Check approval, date, content and Mastodon permissions');
      }
      throw error;
    }
  }

  @Get('/calendar')
  @Header('Cache-Control', 'no-store')
  async calendar(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal) {
    this.enabled();
    const [row] = await this.db.$queryRaw<{result: object}[]>`
      SELECT jsonb_build_object('orgId',${org.id}::text,'items',coalesce((
        SELECT jsonb_agg(jsonb_build_object(
          'id',d.post,'revision',to_char(d.revision,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
          'publishDate',to_char(p."publishDate",'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
          'channelId',d.channel,'channel',c.channel_name,'provider',c.provider,
          'spaceId',d.space,'space',c.space_name,'brandId',d.brand,'brand',c.brand_name,
          'content',p.content,'state',p.state,'dispatch',d.status) ||
          CASE WHEN ${mastodonEnabled()} AND c.provider='mastodon' AND c.available
                AND d.publish_at>clock_timestamp() AND EXISTS (
                  SELECT FROM postral.checked_text(d.org,${user.id},d.post,
                    to_char(d.revision,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) eligible
                  WHERE eligible.instant>clock_timestamp())
            THEN jsonb_build_object('canPublish',true,'accountId',(
              SELECT i."internalId" FROM "Integration" i
              WHERE i.id=d.channel AND i."organizationId"=d.org))
            ELSE '{}'::jsonb END
          ORDER BY d.publish_at,d.post)
        FROM postral.dispatch d JOIN postral.owner_channel c
          ON (c.org,c.space,c.brand,c.channel)=(d.org,d.space,d.brand,d.channel)
        JOIN "Post" p ON (p."organizationId",p."integrationId",p.id,p."updatedAt")=
          (d.org,d.channel,d.post,d.revision)
        WHERE d.org=${org.id} AND c.actor=${user.id} AND d.status='held'
          AND NOT EXISTS (SELECT FROM postral.delivery a WHERE a.post=d.post)
          AND p.state='QUEUE' AND p."deletedAt" IS NULL AND p."publishedAt" IS NULL
          AND p."releaseId" IS NULL AND p."releaseURL" IS NULL
          AND p."publishDate"=d.publish_at AT TIME ZONE 'UTC'
      ),'[]'::jsonb)) || coalesce((
        SELECT jsonb_build_object('deliveries',jsonb_agg(jsonb_build_object(
          'id',d.post,'channel',c.channel_name,'content',p.content,'status',CASE WHEN a.status='consented'
            AND a.instance IS DISTINCT FROM postral.instance_id() THEN 'restore_review' ELSE a.status END,
          'publishDate',to_char(d.publish_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
          'releaseURL',CASE WHEN a.status='confirmed' THEN 'https://mastodon.social/statuses/'||a.remote_id END,
          'metrics',CASE WHEN a.status='confirmed' AND s.job IS NOT NULL THEN jsonb_build_object(
            'observedAt',s.observed_at,'counts',s.counts) END)
          || CASE WHEN a.status='consented' AND a.instance=postral.instance_id()
            THEN jsonb_build_object('revision',to_char(d.revision,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
              'spaceId',d.space,'brandId',d.brand,'channelId',d.channel)
            ELSE '{}'::jsonb END ORDER BY a.consented_at DESC))
        FROM postral.delivery a JOIN postral.dispatch d USING(org,post,revision)
        JOIN postral.owner_channel c ON (c.org,c.space,c.brand,c.channel)=(d.org,d.space,d.brand,d.channel)
        JOIN "Post" p ON (p."organizationId",p.id,p."integrationId")=(d.org,d.post,d.channel)
        LEFT JOIN postral.visible_snapshot s ON s.job=a.job
        WHERE d.org=${org.id} AND c.actor=${user.id} AND p."deletedAt" IS NULL
        HAVING count(*)>0
      ),'{}'::jsonb) AS result
      WHERE postral.member_role(${org.id},${user.id})='SUPERADMIN'`;
    if (!row) throw new ForbiddenException();
    return row.result;
  }

  @Post('/workspace-export')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async workspaceExport(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal,
                        @Headers('x-postral-action') action: string, @Body() input: unknown) {
    this.enabled();
    if (action !== 'workspace-export') throw new ForbiddenException();
    const parsed = z.object({
      expectedOrg:z.string().min(1).max(128),spaceId:z.string().uuid(),
    }).strict().safeParse(input);
    if (!parsed.success) throw new BadRequestException('Select a workspace');
    if (parsed.data.expectedOrg !== org.id) throw new ConflictException('Organization changed');

    // One statement fixes the metadata snapshot. Never serialize entire Prisma
    // records. Binary downloads separately recheck ownership and the manifest hash.
    const [row] = await this.db.$queryRaw<{result:object}[]>`
      WITH scope AS MATERIALIZED (
        SELECT org,id AS space,name FROM postral.space
        WHERE org=${org.id} AND id=${parsed.data.spaceId}::uuid
          AND postral.owner_at(org,${user.id},id)
      ), logged AS (
        INSERT INTO postral.audit(org,actor,action,target)
          SELECT org,${user.id},'export-manifest',space::text FROM scope RETURNING id
      ), channels AS (
        SELECT c.channel AS id,c.brand,i.name,i."providerIdentifier" AS provider
        FROM scope s JOIN postral.channel_brand c USING(org,space)
        JOIN "Integration" i ON (i.id,i."organizationId")=(c.channel,c.org)
        WHERE i."deletedAt" IS NULL
      ), scheduled AS (
        SELECT d.post,d.revision,d.brand,d.channel,d.publish_at,d.created_at,
          a.job,CASE WHEN a.status='consented' AND a.instance IS DISTINCT FROM postral.instance_id()
            THEN 'restore_review' ELSE a.status END AS status,a.finished_at,a.remote_id
        FROM scope s JOIN postral.dispatch d USING(org,space)
        LEFT JOIN postral.delivery a ON (a.org,a.post,a.revision)=(d.org,d.post,d.revision)
      ), content AS (
        SELECT p.id,p.content,p.state,p."createdAt",p."updatedAt",p."publishDate",p."publishedAt",
          p."integrationId" AS channel,c.brand
        FROM scope s JOIN "Post" p ON p."organizationId"=s.org
        JOIN channels c ON c.id=p."integrationId"
        WHERE p."deletedAt" IS NULL AND (
          EXISTS(SELECT FROM postral.draft_request r WHERE (r.org,r.space,r.brand,r.channel,r.post)=
            (s.org,s.space,c.brand,c.id,p.id))
          OR EXISTS(SELECT FROM scheduled d WHERE (d.post,d.brand,d.channel)=(p.id,c.brand,c.id)))
      ), invites AS (
        SELECT i.id,i.label,i.expires,i.accepted,i.revoked
        FROM scope s JOIN postral.workspace_invite i USING(org,space)
      )
      SELECT jsonb_build_object(
        'schema',1,'orgId',s.org,'spaceId',s.space,'workspace',s.name,'exportedAt',statement_timestamp(),
        'brands',coalesce((SELECT jsonb_agg(jsonb_build_object('id',b.id,'name',b.name) ORDER BY b.id)
          FROM postral.brand b WHERE (b.org,b.space)=(s.org,s.space)),'[]'::jsonb),
        'channels',coalesce((SELECT jsonb_agg(c ORDER BY c.id) FROM channels c),'[]'::jsonb),
        'posts',coalesce((SELECT jsonb_agg(p ORDER BY p.id) FROM content p),'[]'::jsonb),
        'media',coalesce((SELECT jsonb_agg(jsonb_build_object(
          'id',w.media,'name',w.display_name,'size',m."fileSize",'digest',encode(w.digest,'hex'),
          'width',w.width,'height',w.height,'mime','image/webp','createdAt',m."createdAt") ORDER BY w.media)
          FROM postral.workspace_media w JOIN "Media" m ON (m.id,m."organizationId")=(w.media,w.org)
          WHERE (w.org,w.space)=(s.org,s.space) AND m."deletedAt" IS NULL),'[]'::jsonb),
        'reviews',coalesce((SELECT jsonb_agg(jsonb_build_object('post',r.post,'revision',r.revision,
          'decision',r.decision,'at',r.at,'brand',r.brand,'channel',r.channel) ORDER BY r.at,r.post)
          FROM postral.review r WHERE (r.org,r.space)=(s.org,s.space)),'[]'::jsonb),
        'deliveries',coalesce((SELECT jsonb_agg(jsonb_build_object('post',d.post,'revision',d.revision,
          'brand',d.brand,'channel',d.channel,'scheduledAt',d.publish_at,'createdAt',d.created_at,
          'status',coalesce(d.status,'held'),'finishedAt',d.finished_at,'remoteId',d.remote_id,
          'observedAt',x.observed_at,'counts',x.counts) ORDER BY d.publish_at,d.post)
          FROM scheduled d
          LEFT JOIN postral.visible_snapshot x ON d.job=x.job
        ),'[]'::jsonb),
        'archivedAttempts',coalesce((SELECT jsonb_agg(jsonb_build_object('post',h.post,'revision',h.revision,
          'brand',h.brand,'channel',h.channel,'scheduledAt',h.publish_at,'status',h.status,
          'finishedAt',h.finished_at) ORDER BY h.publish_at,h.job)
          FROM postral.delivery_archive h WHERE (h.org,h.space)=(s.org,s.space)),'[]'::jsonb),
        'invitations',coalesce((SELECT jsonb_agg(i ORDER BY i.id) FROM invites i),'[]'::jsonb),
        'contributions',coalesce((SELECT jsonb_agg(jsonb_build_object('id',c.id,'invite',c.invite,
          'media',c.media,'digest',encode(c.digest,'hex'),'text',c.body,'decision',c.decision,
          'assignedAt',c.assigned_at,'submittedAt',c.submitted_at,'decidedAt',c.decided_at) ORDER BY c.id)
          FROM postral.contribution c WHERE (c.org,c.space)=(s.org,s.space)),'[]'::jsonb),
        'studioUsage',coalesce((SELECT jsonb_agg(jsonb_build_object('reservedAt',u.reserved_at,
          'completedAt',u.completed_at,'failedAt',u.failed_at) ORDER BY u.reserved_at,u.request_id)
          FROM postral.draft_attempt u WHERE (u.org,u.space)=(s.org,s.space)),'[]'::jsonb)
      ) AS result FROM scope s CROSS JOIN logged`;
    if (!row) throw new ForbiddenException();
    return row.result;
  }

  @Post('/client-report')
  @Header('Cache-Control', 'private, no-store')
  async clientReport(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal,
                     @Headers('x-postral-action') action: string, @Body() input: unknown) {
    this.enabled();
    if (action !== 'client-report') throw new ForbiddenException();
    const parsed = z.object({
      expectedOrg:z.string().min(1).max(128), spaceId:z.string().uuid(),
      days:z.union([z.literal(7),z.literal(30)]),
      sortBy:z.enum(['Favorites','Boosts','Replies','Quotes']).optional(),
    }).strict().safeParse(input);
    if (!parsed.success) throw new BadRequestException('Select a workspace and reporting period');
    if (parsed.data.expectedOrg !== org.id) throw new ConflictException('Organization changed');
    const {spaceId,days,sortBy} = parsed.data;
    const metric=sortBy??null;
    // Resolve scope before either limit. The period selects confirmed posts,
    // not the interval over which provider counters accumulated.
    const [row] = await this.db.$queryRaw<{result:object}[]>`
      WITH scope AS MATERIALIZED (
        SELECT m.org,m.space,m.actor,statement_timestamp() AS until,
          statement_timestamp()-${days}::int*interval '24 hours' AS since
        FROM postral.member m
        WHERE m.org=${org.id} AND m.actor=${user.id} AND m.space=${spaceId}::uuid
          AND m.level='owner' AND postral.member_role(m.org,m.actor)='SUPERADMIN'
      ), drafts AS (
        SELECT v.post AS id,v.brand_name AS brand,v.channel_name AS channel,v.content,v.revision_time
        FROM scope s JOIN postral.text_draft v USING(org,space)
        JOIN postral.draft_request k ON (k.org,k.space,k.brand,k.channel,k.post)=
          (v.org,v.space,v.brand,v.channel,v.post)
        ORDER BY v.revision_time DESC,v.post LIMIT 31
      ), receipts AS (
        SELECT a.post AS id,c.brand_name AS brand,c.channel_name AS channel,
          a.finished_at AS "publishedAt",x.observed_at AS "observedAt",
          x.counts, (x.counts->>${metric}::text)::numeric AS score,
          CASE WHEN ${metric}::text IS NOT NULL AND
            a.body_hash=sha256(convert_to(p.content,'UTF8')) THEN left(p.content,160) END AS excerpt
        FROM scope s JOIN postral.dispatch d USING(org,space)
        JOIN postral.delivery a ON (a.org,a.post,a.revision)=(d.org,d.post,d.revision)
        JOIN postral.owner_channel c ON (c.org,c.space,c.brand,c.channel,c.actor)=
          (d.org,d.space,d.brand,d.channel,s.actor)
        JOIN "Post" p ON (p."organizationId",p.id,p."integrationId",p."releaseId")=
          (a.org,a.post,d.channel,a.remote_id)
        JOIN "Integration" i ON (i."organizationId",i.id,i."internalId")=(a.org,d.channel,a.account)
          AND i."providerIdentifier"='mastodon' AND i."deletedAt" IS NULL
        LEFT JOIN postral.visible_snapshot x ON x.job=a.job
        WHERE a.status='confirmed' AND a.finished_at>=s.since AND a.finished_at<s.until
          AND p.state='PUBLISHED' AND p."publishedAt" IS NOT NULL AND p."deletedAt" IS NULL
      ), frequency AS (
        -- Bucket the entire authorized cohort before paging. Every bucket
        -- is exactly 24 hours, including across daylight saving changes.
        SELECT floor(extract(epoch FROM (r."publishedAt"-s.since))/86400)::int AS idx,
               count(*) AS posts
        FROM receipts r CROSS JOIN scope s GROUP BY 1
      ), totals AS (
        SELECT key, trunc(sum(value::numeric))::text AS amount, count(*) AS observed
        FROM receipts CROSS JOIN LATERAL jsonb_each(counts)
        GROUP BY key
      )
      SELECT jsonb_build_object(
        'orgId',org,'spaceId',space,'days',${days}::int,'from',since,'to',until,
        'frequency',(SELECT jsonb_agg(jsonb_build_object(
          'from',since+i*interval '24 hours','to',since+(i+1)*interval '24 hours',
          'posts',coalesce(f.posts,0)) ORDER BY i)
          FROM generate_series(0,${days}::int-1) AS bucket(i)
          LEFT JOIN frequency f ON f.idx=i),
        'totalPosts',(SELECT count(*) FROM receipts),
        'totals',coalesce((SELECT jsonb_object_agg(key,jsonb_build_object('sum',amount,'observed',observed))
          FROM totals),'{}'::jsonb),
        'draftsTruncated',(SELECT count(*)>30 FROM drafts),
        'postsTruncated',(SELECT count(*)>100 FROM receipts),
        'drafts',coalesce((SELECT jsonb_agg(to_jsonb(t)-'revision_time' ORDER BY revision_time DESC,id)
          FROM (SELECT * FROM drafts ORDER BY revision_time DESC,id LIMIT 30) t),'[]'::jsonb),
        'posts',coalesce((SELECT jsonb_agg(
          CASE WHEN ${metric}::text IS NULL THEN to_jsonb(t)-'score'-'excerpt' ELSE to_jsonb(t)-'score' END
          ORDER BY score DESC NULLS LAST,"publishedAt" DESC,id)
          FROM (SELECT * FROM receipts ORDER BY score DESC NULLS LAST,"publishedAt" DESC,id LIMIT 100) t),'[]'::jsonb)
      ) || CASE WHEN ${metric}::text IS NULL THEN '{}'::jsonb
          ELSE jsonb_build_object('sortBy',${metric}::text) END AS result FROM scope`;
    if (!row) throw new ForbiddenException();
    return row.result;
  }

  @Get('/history')
  @Header('Cache-Control', 'no-store')
  async history(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal) {
    this.enabled();
    // Never reconstruct archived messages from a later revision of the Post.
    // A re-bound channel must not leak its new client name into old records.
    const [row] = await this.db.$queryRaw<{result: object}[]>`
      WITH owned AS (
        SELECT s.org,s.id AS space,s.name FROM postral.space s
        JOIN postral.member m ON (m.org,m.space)=(s.org,s.id)
        WHERE s.org=${org.id} AND m.actor=${user.id} AND m.level='owner'
      ), events AS (
        SELECT d.org,d.space,d.brand,d.channel,d.publish_at,a.job::text AS ref,
          CASE WHEN a.status='consented' AND a.instance IS DISTINCT FROM postral.instance_id()
            THEN 'restore_review' WHEN a.status='consented' THEN 'armed' ELSE a.status END AS status,
          a.sending_at,CASE WHEN a.status='confirmed' THEN a.finished_at END AS confirmed_at,
          a.consented_at AS recorded
        FROM postral.delivery a JOIN postral.dispatch d USING(org,post,revision)
        WHERE a.org=${org.id}
        UNION ALL
        SELECT org,space,brand,channel,publish_at,job::text,status,sending_at,NULL,consented_at
        FROM postral.delivery_archive WHERE org=${org.id}
        UNION ALL
        SELECT d.org,d.space,d.brand,d.channel,d.publish_at,d.post,'held',NULL,NULL,d.created_at
        FROM postral.dispatch d JOIN "Post" p ON (p."organizationId",p.id,p."integrationId",p."updatedAt")=
          (d.org,d.post,d.channel,d.revision)
        WHERE d.org=${org.id} AND p.state='QUEUE' AND p."deletedAt" IS NULL
          AND p."publishedAt" IS NULL AND p."releaseId" IS NULL AND p."releaseURL" IS NULL
          AND p."publishDate"=d.publish_at AT TIME ZONE 'UTC'
          AND NOT EXISTS(SELECT FROM postral.delivery a WHERE a.post=d.post)
      )
      SELECT jsonb_build_object('orgId',${org.id}::text,'items',coalesce((
        SELECT jsonb_agg(jsonb_build_object(
          'id',e.ref,'space',e.name,'brand',b.name,'channel',coalesce(c.channel_name,'mastodon.social'),
          'provider',coalesce(c.provider,'mastodon'),'publishDate',e.publish_at,
          'status',e.status,'attemptedAt',e.sending_at,'confirmedAt',e.confirmed_at)
          || CASE WHEN i.id IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('support',i.phase) END
          ORDER BY e.recorded DESC,e.ref DESC)
        FROM (SELECT events.*,owned.name FROM events JOIN owned USING(org,space)
          ORDER BY recorded DESC,ref DESC LIMIT 30) e
        JOIN postral.brand b ON (b.org,b.space,b.id)=(e.org,e.space,e.brand)
        LEFT JOIN postral.owner_channel c ON (c.org,c.space,c.brand,c.channel,c.actor)=
          (e.org,e.space,e.brand,e.channel,${user.id})
          AND e.status NOT IN ('blocked','rejected','withdrawn')
        LEFT JOIN postral.publication_incident i ON i.org=e.org AND i.job::text=e.ref
          AND e.status<>'held'
        WHERE e.status<>'held' OR c.channel IS NOT NULL
      ),'[]'::jsonb),'reviews',coalesce((
        SELECT jsonb_agg(jsonb_build_object(
          'post',r.post,'channel',r.channel_name,'brand',r.brand_name,
          'revision',to_char(r.revision,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
          'decision',r.decision,'at',r.at) ORDER BY r.at DESC,r.post DESC)
        FROM (
          SELECT a.post,c.channel_name,c.brand_name,a.revision,a.decision,a.at
          FROM postral.review a JOIN postral.owner_channel c
            ON (c.org,c.space,c.brand,c.channel,c.actor)=(a.org,a.space,a.brand,a.channel,${user.id})
          JOIN "Post" p ON (p."organizationId",p.id,p."integrationId")=(a.org,a.post,a.channel)
          WHERE a.org=${org.id} AND p."deletedAt" IS NULL
          ORDER BY a.at DESC,a.post DESC LIMIT 30
        ) r
      ),'[]'::jsonb)) AS result
      WHERE postral.member_role(${org.id},${user.id})='SUPERADMIN'`;
    if (!row) throw new ForbiddenException();
    return row.result;
  }

  @Post('/diagnosis')
  @Header('Cache-Control', 'no-store')
  async diagnosis(@GetUserFromRequest() user: Principal,
                  @Headers('x-postral-action') action: string, @Body() input: unknown) {
    this.enabled();
    if (action !== 'diagnosis') throw new ForbiddenException();
    const parsed = z.object({reference:z.string().uuid()}).strict().safeParse(input);
    if (!parsed.success) throw new BadRequestException('Check the reference');
    const {reference}=parsed.data;
    // Lookup and audit are one transaction. An inaccessible reference is
    // indistinguishable from a missing or successful publication.
    const [row] = await this.db.$queryRaw<{result:object}[]>`
      WITH failure AS (
        SELECT org,job,CASE WHEN status='consented' THEN 'restore_review' ELSE status END AS status,
          publish_at,coalesce(finished_at,statement_timestamp()) AS finished_at FROM postral.delivery
          WHERE job=${reference}::uuid AND (status IN ('uncertain','restore_review')
            OR (status='consented' AND instance IS DISTINCT FROM postral.instance_id()))
        UNION ALL
        SELECT org,job,status,publish_at,finished_at FROM postral.delivery_archive
          WHERE job=${reference}::uuid AND status IN ('blocked','rejected')
      ), logged AS (
        INSERT INTO postral.audit(org,actor,action,target)
        SELECT f.org,u.id,'inspect-publication',f.job::text FROM "User" u CROSS JOIN failure f
        WHERE u.id=${user.id} AND u.activated AND u."deletedAt" IS NULL AND u."isSuperAdmin"
        RETURNING target
      )
      SELECT jsonb_build_object('reference',f.job,'status',f.status,
        'publishDate',f.publish_at,'recordedAt',f.finished_at,'retryAllowed',false) AS result
      FROM failure f JOIN logged l ON l.target=f.job::text`;
    if (!row) throw new NotFoundException();
    return row.result;
  }

  @Post('/incident-agreement')
  @Header('Cache-Control', 'private, no-store')
  async incidentAgreement(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal,
                          @Headers('x-postral-action') action: string, @Body() input: unknown) {
    this.enabled();
    if (action !== 'incident-agreement') throw new ForbiddenException();
    const parsed=z.object({
      reference:z.string().uuid(),status:z.enum(['blocked','rejected']),
      agreement:z.literal('hold-and-check-provider'),retryAuthorized:z.literal(false),
    }).strict().safeParse(input);
    if (!parsed.success) throw new BadRequestException('Check the agreement');
    const {reference,status}=parsed.data;
    return this.db.$transaction(async tx=>{
      // Serialize repeated replies and closure on the same case. No free text or provider payload.
      const [record]=await tx.$queryRaw<{id:string,phase:string}[]>`
        SELECT i.id,i.phase FROM postral.publication_incident i
        JOIN postral.delivery_archive d ON (d.org,d.job,d.status)=(i.org,i.job,i.observed)
        WHERE i.org=${org.id} AND i.job=${reference}::uuid AND i.observed=${status}
          AND postral.owner_at(i.org,${user.id},d.space) FOR UPDATE OF i`;
      if (!record) throw new NotFoundException();
      if (record.phase!=='reviewing') throw new ConflictException('Refresh the incident');
      await tx.$executeRaw`INSERT INTO postral.audit(org,actor,action,target)
        SELECT ${org.id},${user.id},'owner-hold-agreed',${record.id}::text
        WHERE NOT EXISTS (SELECT FROM postral.audit WHERE org=${org.id} AND actor=${user.id}
          AND action='owner-hold-agreed' AND target=${record.id}::text)`;
      return {...parsed.data,support:'reviewing'};
    });
  }

  @Post('/incident')
  @Header('Cache-Control', 'private, no-store')
  async incident(@GetUserFromRequest() user: Principal,
                 @Headers('x-postral-action') action: string, @Body() input: unknown) {
    this.enabled();
    if (action !== 'incident') throw new ForbiddenException();
    const parsed=z.object({
      reference:z.string().uuid(),status:z.enum(['blocked','rejected','uncertain','restore_review']),
      transition:z.object({id:z.string().uuid(),to:z.enum(['reviewing','closed']),
        requireAgreement:z.literal(true).optional()}).strict().optional(),
    }).strict().safeParse(input);
    if (!parsed.success) throw new BadRequestException('Check the failure reference');
    const {reference,status}=parsed.data;
    return this.db.$transaction(async tx=>{
      // Lock the role through commit. Clients supply neither tenant nor actor.
      const [operator]=await tx.$queryRaw<object[]>`
        SELECT id FROM "User" WHERE id=${user.id} AND activated AND "isSuperAdmin"
          AND "deletedAt" IS NULL FOR SHARE`;
      if (!operator) throw new NotFoundException();
      const matches=await tx.$queryRaw<{org:string}[]>`
        SELECT f.org FROM (
          SELECT org,job,CASE WHEN status='consented' THEN 'restore_review' ELSE status END AS state
          FROM postral.delivery WHERE job=${reference}::uuid AND (status IN ('uncertain','restore_review')
            OR (status='consented' AND instance IS DISTINCT FROM postral.instance_id()))
          UNION ALL
          SELECT org,job,status FROM postral.delivery_archive WHERE job=${reference}::uuid
            AND status IN ('blocked','rejected')
        ) f WHERE f.state=${status} AND EXISTS (
          SELECT FROM postral.audit a WHERE a.action='inspect-publication' AND a.actor=${user.id}
            AND a.org=f.org AND a.target=f.job::text)`;
      if (matches.length!==1) throw new NotFoundException();
      const tenant=matches[0].org;
      const {transition}=parsed.data;
      if (transition) {
        // A missing receipt or a restored claim requires provider reconciliation.
        // Support cannot mark those cases closed, even after escalation.
        if (transition.to==='closed' && status!=='blocked' && status!=='rejected')
          throw new ConflictException('Reconciliation required');
        if (transition.requireAgreement && transition.to!=='closed') throw new BadRequestException();
        const [updated]=await tx.$queryRaw<{id:string,openedAt:Date,phase:string}[]>`
          UPDATE postral.publication_incident SET phase=${transition.to}
          WHERE job=${reference}::uuid AND id=${transition.id}::uuid AND org=${tenant}
            AND observed=${status} AND phase=${transition.to==='reviewing'?'open':'reviewing'}
            AND (NOT ${!!transition.requireAgreement}::boolean OR EXISTS (
              SELECT FROM postral.audit a WHERE a.org=${tenant} AND a.target=${transition.id}::uuid::text
                AND a.action='owner-hold-agreed' AND a.actor<>${user.id}))
          RETURNING id,opened_at AS "openedAt",phase`;
        if (!updated) throw new ConflictException('Refresh the incident');
        await tx.$executeRaw`INSERT INTO postral.audit(org,actor,action,target)
          VALUES(${tenant},${user.id},${'incident-'+updated.phase},${updated.id}::text)`;
        return updated;
      }
      const inserted=await tx.$executeRaw`INSERT INTO postral.publication_incident(job,org,actor,observed)
        VALUES(${reference}::uuid,${tenant},${user.id},${status}) ON CONFLICT(job) DO NOTHING`;
      const [record]=await tx.$queryRaw<{id:string,openedAt:Date,phase:string}[]>`
        SELECT id,opened_at AS "openedAt",phase FROM postral.publication_incident
        WHERE job=${reference}::uuid AND org=${tenant} AND observed=${status}`;
      if (!record) throw new ConflictException('Inspect the current status');
      await tx.$executeRaw`INSERT INTO postral.audit(org,actor,action,target)
        VALUES(${tenant},${user.id},${inserted?'incident-opened':'incident-read'},${record.id}::text)`;
      if (record.phase==='reviewing') {
        const [reply]=await tx.$queryRaw<object[]>`SELECT 1 FROM postral.audit
          WHERE org=${tenant} AND target=${record.id}::text AND actor<>${user.id}
            AND action='owner-hold-agreed' LIMIT 1`;
        if (reply) return {...record,agreed:true};
      }
      return record;
    });
  }

  @Get('/operations')
  @Header('Cache-Control', 'no-store')
  async operations(@GetUserFromRequest() user: Principal) {
    this.enabled();
    // Re-read the platform role. Organization owners and impersonated
    // identities do not inherit an operator grant from the session object.
    const [report] = await this.db.$queryRaw<{result: object}[]>`
      WITH operator AS (
        SELECT id FROM "User" WHERE id=${user.id} AND "isSuperAdmin" AND activated AND "deletedAt" IS NULL
      ), logged AS (
        INSERT INTO postral.audit(org,actor,action) SELECT 'platform',id,'inspect-operations' FROM operator RETURNING id
      ), contracts AS (
        SELECT CASE WHEN c.state='cancelled' THEN c.state
                    WHEN c.ends<=now() THEN 'expired'
                    WHEN c.starts>now() THEN 'upcoming'
                    ELSE c.state END AS state,c.ends
        FROM postral.contract c JOIN "Organization" o ON o.id=c.org AND o."deletedAt" IS NULL
      ), pending AS (
        SELECT coalesce(d.publish_at,p."publishDate" AT TIME ZONE 'UTC') AS due,
          CASE WHEN d.status='consented' AND d.instance IS DISTINCT FROM postral.instance_id()
               THEN 'restore_review' ELSE d.status END AS status
        FROM "Post" p LEFT JOIN postral.delivery d ON (d.org,d.post)=(p."organizationId",p.id)
        JOIN "Organization" o ON o.id=p."organizationId" AND o."deletedAt" IS NULL
        WHERE p.state='QUEUE' AND p."deletedAt" IS NULL AND p."parentPostId" IS NULL
      )
      SELECT jsonb_build_object(
        'usage',jsonb_build_object(
          'storage',(SELECT jsonb_build_object('files',count(*),'bytes',coalesce(sum(octet_length(payload)),0))
                     FROM postral.workspace_media),
          'studio',(SELECT jsonb_build_object('attempts',count(*),
                     'completed',count(completed_at),'failed',count(failed_at))
                     FROM postral.draft_attempt WHERE reserved_at>now()-interval '24 hours' AND reserved_at<=now()),
          'channels',(SELECT jsonb_build_object('enabled',count(*),
                      'refresh',count(*) FILTER (WHERE "refreshNeeded"))
                      FROM "Integration" WHERE "deletedAt" IS NULL AND NOT disabled)),
        'organizations',(SELECT count(*) FROM "Organization" WHERE "deletedAt" IS NULL),
        'trials',(SELECT count(*) FROM contracts WHERE state='trial'),
        'expiring',(SELECT count(*) FROM contracts WHERE state IN ('trial','active','ending','grace')
          AND ends<=now()+interval '72 hours'),
        'grace',(SELECT count(*) FROM contracts WHERE state='grace'),
        'subscriptions',(SELECT jsonb_build_object(
          'active',count(*) FILTER (WHERE state='active'),
          'upcoming',count(*) FILTER (WHERE state='upcoming'),
          'ending',count(*) FILTER (WHERE state='ending'),
          'cancelled',count(*) FILTER (WHERE state='cancelled'),
          'expired',count(*) FILTER (WHERE state='expired')) FROM contracts),
        'queue',(SELECT jsonb_build_object(
          'waiting',count(*) FILTER (WHERE status IS NULL),
          'authorized',count(*) FILTER (WHERE status='consented'),
          'sending',count(*) FILTER (WHERE status='sending'),
          'uncertain',count(*) FILTER (WHERE status='uncertain'),
          'restored',count(*) FILTER (WHERE status='restore_review')) FROM pending),
        'failed',(SELECT count(*) FROM "Post" WHERE state='ERROR' AND "deletedAt" IS NULL),
        'overdue',(SELECT count(*) FROM pending WHERE due<now()-interval '15 minutes'),
        'recentFailures',coalesce((SELECT jsonb_agg(jsonb_build_object('date',failure_day,'total',n) ORDER BY failure_day DESC)
           FROM (SELECT ("updatedAt")::date AS failure_day,count(*) n FROM "Post" WHERE state='ERROR'
             AND "deletedAt" IS NULL AND "updatedAt">now()-interval '7 days' GROUP BY 1) f),'[]'::jsonb)
      ) result FROM logged`;
    if (!report) throw new ForbiddenException();
    return report.result;
  }
}
