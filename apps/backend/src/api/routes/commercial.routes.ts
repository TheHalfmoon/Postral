import {
  BadRequestException, Body, ConflictException, Controller, ForbiddenException,
  Get, Header, Headers, NotFoundException, Post,
} from '@nestjs/common';
import { z } from 'zod';
import type { Organization, User } from '@prisma/client';
import { GetOrgFromRequest } from '@postral/nestjs-libraries/user/org.from.request';
import { GetUserFromRequest } from '@postral/nestjs-libraries/user/user.from.request';
import { PrismaService } from '@postral/nestjs-libraries/database/prisma/prisma.service';
import catalog from '@postral/helpers/commercial/catalog.json';

type Principal = Pick<User, 'id'>;
type Tenant = Pick<Organization, 'id'>;

@Controller('/commercial')
export class CommercialRoutes {
  constructor(private readonly db: PrismaService) {}

  private enabled() {
    if (process.env.POSTRAL_CLOUD_PREVIEW !== '1') throw new NotFoundException();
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
          ORDER BY d.revision_time DESC,d.post)
        FROM (SELECT v.* FROM postral.text_draft v
          JOIN postral.member m ON (m.org,m.space)=(v.org,v.space)
          WHERE v.org=${org.id} AND m.actor=${user.id} AND m.level='owner'
          ORDER BY v.revision_time DESC,v.post LIMIT 30) d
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
    const parsed = z.object({
      expectedOrg: z.string().min(1).max(128),
      spaceId: z.string().uuid(), brandId: z.string().uuid(),
      postId: z.string().min(1).max(128), channelId: z.string().min(1).max(128),
      revision: z.string().min(1).max(64), approve: z.boolean(),
    }).strict().safeParse(input);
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
      )
      SELECT jsonb_build_object(
        'organizations',(SELECT count(*) FROM "Organization" WHERE "deletedAt" IS NULL),
        'trials',(SELECT count(*) FROM postral.contract WHERE state='trial' AND ends>now()),
        'expiring',(SELECT count(*) FROM postral.contract WHERE ends BETWEEN now() AND now()+interval '3 days'),
        'grace',(SELECT count(*) FROM postral.contract WHERE state='grace' AND ends>now()),
        'failed',(SELECT count(*) FROM "Post" WHERE state='ERROR' AND "deletedAt" IS NULL),
        'overdue',(SELECT count(*) FROM "Post" WHERE state='QUEUE' AND "deletedAt" IS NULL AND "publishDate"<now()-interval '15 minutes'),
        'recentFailures',coalesce((SELECT jsonb_agg(jsonb_build_object('date',failure_day,'total',n) ORDER BY failure_day DESC)
           FROM (SELECT ("updatedAt")::date AS failure_day,count(*) n FROM "Post" WHERE state='ERROR'
             AND "deletedAt" IS NULL AND "updatedAt">now()-interval '7 days' GROUP BY 1) f),'[]'::jsonb)
      ) result FROM logged`;
    if (!report) throw new ForbiddenException();
    return report.result;
  }
}
