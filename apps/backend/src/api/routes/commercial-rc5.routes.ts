import {
  BadRequestException, Body, ConflictException, Controller, ForbiddenException,
  Get, Header, Headers, NotFoundException, Param, Post, Query, UseGuards,
} from '@nestjs/common';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { Organization, User } from '@prisma/client';
import { GetOrgFromRequest } from '@postral/nestjs-libraries/user/org.from.request';
import { GetUserFromRequest } from '@postral/nestjs-libraries/user/user.from.request';
import { PrismaService } from '@postral/nestjs-libraries/database/prisma/prisma.service';
import { directSession } from './commercial-session';

type Principal = Pick<User, 'id'>;
type Tenant = Pick<Organization, 'id'>;
const uuid = z.string().uuid();
const orgField = z.string().min(1).max(128);
const safeText = (min: number, max: number) =>
  z.string().trim().min(min).max(max).regex(/^[^<>\x00-\x1f\x7f]+$/);
const safeBody = (min: number, max: number) =>
  z.string().trim().min(min).max(max).regex(/^[^<>\x00]+$/);

@UseGuards(directSession)
@Controller('/commercial')
export class CommercialRc5Routes {
  constructor(private readonly db: PrismaService) {}

  private enabled() {
    if (process.env.POSTRAL_CLOUD_PREVIEW !== '1') throw new NotFoundException();
  }

  private mapPgError(error: unknown): never {
    const code = (error as { meta?: { code?: string } })?.meta?.code;
    if (code === '42501') throw new ForbiddenException();
    if (code && ['P0001', '23505', '23514'].includes(code)) {
      throw new ConflictException('Request rejected by workspace policy or limit');
    }
    throw error;
  }

  @Post('/spaces')
  @Header('Cache-Control', 'private, no-store')
  async createSpace(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal,
                    @Headers('x-postral-action') action: string, @Body() input: unknown) {
    this.enabled();
    if (action !== 'create-space') throw new ForbiddenException();
    const parsed = z.object({ expectedOrg: orgField, name: safeText(1, 80) }).strict().safeParse(input);
    if (!parsed.success) throw new BadRequestException('Invalid workspace name');
    if (parsed.data.expectedOrg !== org.id) throw new ConflictException('Organization changed');
    try {
      const [row] = await this.db.$queryRaw<{ spaceId: string }[]>`
        SELECT postral.create_space(${org.id},${user.id},${parsed.data.name})::text AS "spaceId"`;
      return row;
    } catch (e) { this.mapPgError(e); }
  }

  @Post('/brands')
  @Header('Cache-Control', 'private, no-store')
  async createBrand(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal,
                    @Headers('x-postral-action') action: string, @Body() input: unknown) {
    this.enabled();
    if (action !== 'create-brand') throw new ForbiddenException();
    const parsed = z.object({
      expectedOrg: orgField, spaceId: uuid, name: safeText(1, 80),
    }).strict().safeParse(input);
    if (!parsed.success) throw new BadRequestException('Invalid brand request');
    if (parsed.data.expectedOrg !== org.id) throw new ConflictException('Organization changed');
    try {
      const [row] = await this.db.$queryRaw<{ brandId: string }[]>`
        SELECT postral.create_brand(${org.id},${user.id},${parsed.data.spaceId}::uuid,${parsed.data.name})::text AS "brandId"`;
      return row;
    } catch (e) { this.mapPgError(e); }
  }

  @Get('/brands/:brandId/profile')
  @Header('Cache-Control', 'private, no-store')
  async getBrandProfile(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal,
                        @Param('brandId') brandId: string, @Query('spaceId') spaceId?: string) {
    this.enabled();
    if (!uuid.safeParse(brandId).success || !uuid.safeParse(spaceId).success) {
      throw new BadRequestException('Invalid workspace or brand identifier');
    }
    const [row] = await this.db.$queryRaw<object[]>`
      SELECT b.id AS "brandId", b.name,
        coalesce(p.identity_summary,'') AS "identitySummary",
        coalesce(p.brand_voice,'') AS "brandVoice",
        coalesce(p.ai_instructions,'') AS "aiInstructions",
        coalesce(p.default_locale,'en') AS "defaultLocale",
        coalesce(p.default_timezone,'UTC') AS "defaultTimezone",
        coalesce(p.regional_format,'en-US') AS "regionalFormat",
        coalesce(p.brand_color,'#123435') AS "brandColor"
      FROM postral.brand b
      LEFT JOIN postral.brand_profile p ON (p.org,p.space,p.brand)=(b.org,b.space,b.id)
      WHERE b.org=${org.id} AND b.space=${spaceId}::uuid AND b.id=${brandId}::uuid
        AND postral.owner_at(b.org,${user.id},b.space)`;
    if (!row) throw new ForbiddenException();
    return row;
  }

  @Post('/brands/:brandId/profile')
  @Header('Cache-Control', 'private, no-store')
  async saveBrandProfile(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal,
                         @Param('brandId') brandId: string,
                         @Headers('x-postral-action') action: string, @Body() input: unknown) {
    this.enabled();
    if (action !== 'brand-profile') throw new ForbiddenException();
    if (!uuid.safeParse(brandId).success) throw new BadRequestException();
    const parsed = z.object({
      expectedOrg: orgField, spaceId: uuid,
      identitySummary: z.string().trim().max(500).regex(/^[^<>\x00-\x1f\x7f]*$/),
      brandVoice: z.string().trim().max(160).regex(/^[^<>\x00-\x1f\x7f]*$/),
      aiInstructions: z.string().trim().max(1000).regex(/^[^<>\x00]*$/),
      defaultLocale: z.enum(['en', 'ar']),
      defaultTimezone: safeText(1, 64),
      regionalFormat: z.enum(['en-US', 'en-GB', 'ar-SA', 'ar-EG']),
      brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    }).strict().safeParse(input);
    if (!parsed.success) throw new BadRequestException('Invalid brand profile');
    const d = parsed.data;
    if (d.expectedOrg !== org.id) throw new ConflictException('Organization changed');
    const [allowed] = await this.db.$queryRaw<{ ok: boolean }[]>`
      SELECT postral.owner_at(${org.id},${user.id},${d.spaceId}::uuid)
        AND EXISTS(SELECT FROM postral.brand WHERE org=${org.id} AND space=${d.spaceId}::uuid AND id=${brandId}::uuid) AS ok`;
    if (!allowed?.ok) throw new ForbiddenException();
    await this.db.$executeRaw`
      INSERT INTO postral.brand_profile(org,space,brand,identity_summary,brand_voice,ai_instructions,default_locale,default_timezone,regional_format,brand_color,updated_at)
      VALUES(${org.id},${d.spaceId}::uuid,${brandId}::uuid,${d.identitySummary},${d.brandVoice},${d.aiInstructions},${d.defaultLocale},${d.defaultTimezone},${d.regionalFormat},${d.brandColor},clock_timestamp())
      ON CONFLICT(org,space,brand) DO UPDATE SET
        identity_summary=excluded.identity_summary, brand_voice=excluded.brand_voice,
        ai_instructions=excluded.ai_instructions, default_locale=excluded.default_locale,
        default_timezone=excluded.default_timezone, regional_format=excluded.regional_format,
        brand_color=excluded.brand_color, updated_at=clock_timestamp()`;
    await this.db.$executeRaw`
      INSERT INTO postral.audit(org,actor,action,target) VALUES(${org.id},${user.id},'brand-profile-updated',${brandId})`;
    return { saved: true, brandId };
  }

  @Get('/assets')
  @Header('Cache-Control', 'private, no-store')
  async listAssets(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal,
                   @Query('spaceId') spaceId?: string, @Query('brandId') brandId?: string) {
    this.enabled();
    if (!uuid.safeParse(spaceId).success || !uuid.safeParse(brandId).success) {
      throw new BadRequestException();
    }
    const [row] = await this.db.$queryRaw<{ result: object }[]>`
      SELECT jsonb_build_object(
        'templates', coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'title',title,'body',body,'category',category) ORDER BY title)
          FROM postral.content_template WHERE org=${org.id} AND space=${spaceId}::uuid AND brand=${brandId}::uuid), '[]'::jsonb),
        'hashtags', coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'name',name,'tags',tags) ORDER BY name)
          FROM postral.hashtag_group WHERE org=${org.id} AND space=${spaceId}::uuid AND brand=${brandId}::uuid), '[]'::jsonb),
        'categories', coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'name',name,'evergreen',evergreen,'recycleDays',recycle_days) ORDER BY name)
          FROM postral.content_category WHERE org=${org.id} AND space=${spaceId}::uuid AND brand=${brandId}::uuid), '[]'::jsonb)
      ) AS result WHERE postral.owner_at(${org.id},${user.id},${spaceId}::uuid)`;
    if (!row) throw new ForbiddenException();
    return row.result;
  }

  @Post('/templates')
  @Header('Cache-Control', 'private, no-store')
  async saveTemplate(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal,
                     @Headers('x-postral-action') action: string, @Body() input: unknown) {
    this.enabled();
    if (action !== 'template') throw new ForbiddenException();
    const parsed = z.object({
      expectedOrg: orgField, spaceId: uuid, brandId: uuid,
      title: safeText(1, 80), body: safeBody(1, 4000), category: safeText(1, 48).default('general'),
    }).strict().safeParse(input);
    if (!parsed.success) throw new BadRequestException();
    const d = parsed.data;
    if (d.expectedOrg !== org.id) throw new ConflictException();
    try {
      const [row] = await this.db.$queryRaw<{ id: string }[]>`
        INSERT INTO postral.content_template(org,space,brand,title,body,category)
        SELECT ${org.id},${d.spaceId}::uuid,${d.brandId}::uuid,${d.title},${d.body},${d.category}
        WHERE postral.owner_at(${org.id},${user.id},${d.spaceId}::uuid)
        RETURNING id::text AS id`;
      if (!row) throw new ForbiddenException();
      return row;
    } catch (e) { this.mapPgError(e); }
  }

  @Post('/hashtags')
  @Header('Cache-Control', 'private, no-store')
  async saveHashtags(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal,
                     @Headers('x-postral-action') action: string, @Body() input: unknown) {
    this.enabled();
    if (action !== 'hashtags') throw new ForbiddenException();
    const parsed = z.object({
      expectedOrg: orgField, spaceId: uuid, brandId: uuid,
      name: safeText(1, 64), tags: z.array(safeText(2, 48)).min(1).max(30),
    }).strict().safeParse(input);
    if (!parsed.success) throw new BadRequestException();
    const d = parsed.data;
    if (d.expectedOrg !== org.id) throw new ConflictException();
    try {
      const [row] = await this.db.$queryRaw<{ id: string }[]>`
        INSERT INTO postral.hashtag_group(org,space,brand,name,tags)
        SELECT ${org.id},${d.spaceId}::uuid,${d.brandId}::uuid,${d.name},${d.tags}::text[]
        WHERE postral.owner_at(${org.id},${user.id},${d.spaceId}::uuid)
        RETURNING id::text AS id`;
      if (!row) throw new ForbiddenException();
      return row;
    } catch (e) { this.mapPgError(e); }
  }

  @Post('/categories')
  @Header('Cache-Control', 'private, no-store')
  async saveCategory(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal,
                     @Headers('x-postral-action') action: string, @Body() input: unknown) {
    this.enabled();
    if (action !== 'category') throw new ForbiddenException();
    const parsed = z.object({
      expectedOrg: orgField, spaceId: uuid, brandId: uuid,
      name: safeText(1, 64), evergreen: z.boolean(),
      recycleDays: z.number().int().min(1).max(365).nullable(),
    }).strict().safeParse(input);
    if (!parsed.success) throw new BadRequestException();
    const d = parsed.data;
    if (d.expectedOrg !== org.id) throw new ConflictException();
    if (d.evergreen !== (d.recycleDays !== null)) throw new BadRequestException('Evergreen requires recycleDays');
    try {
      const [row] = await this.db.$queryRaw<{ id: string }[]>`
        INSERT INTO postral.content_category(org,space,brand,name,evergreen,recycle_days)
        SELECT ${org.id},${d.spaceId}::uuid,${d.brandId}::uuid,${d.name},${d.evergreen},${d.recycleDays}::int
        WHERE postral.owner_at(${org.id},${user.id},${d.spaceId}::uuid)
        RETURNING id::text AS id`;
      if (!row) throw new ForbiddenException();
      return row;
    } catch (e) { this.mapPgError(e); }
  }

  @Get('/revisions/:postId')
  @Header('Cache-Control', 'private, no-store')
  async listRevisions(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal,
                      @Param('postId') postId: string, @Query('spaceId') spaceId?: string) {
    this.enabled();
    if (!postId.trim() || !uuid.safeParse(spaceId).success) throw new BadRequestException();
    const [allowed] = await this.db.$queryRaw<{ ok: boolean }[]>`
      SELECT postral.owner_at(${org.id},${user.id},${spaceId}::uuid) AS ok`;
    if (!allowed?.ok) throw new ForbiddenException();
    const items = await this.db.$queryRaw<object[]>`
      SELECT revision_no AS "revisionNo", content, autosave, created_at AS "createdAt"
      FROM postral.draft_revision
      WHERE org=${org.id} AND space=${spaceId}::uuid AND post=${postId}
      ORDER BY revision_no DESC LIMIT 50`;
    return { postId, items };
  }

  @Post('/revisions')
  @Header('Cache-Control', 'private, no-store')
  async saveRevision(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal,
                     @Headers('x-postral-action') action: string, @Body() input: unknown) {
    this.enabled();
    if (action !== 'save-revision') throw new ForbiddenException();
    const parsed = z.object({
      expectedOrg: orgField, spaceId: uuid, brandId: uuid,
      postId: z.string().min(1).max(128), content: safeBody(1, 20000),
      autosave: z.boolean().default(false),
    }).strict().safeParse(input);
    if (!parsed.success) throw new BadRequestException();
    const d = parsed.data;
    if (d.expectedOrg !== org.id) throw new ConflictException();
    try {
      const [row] = await this.db.$queryRaw<{ revisionNo: number }[]>`
        SELECT postral.save_draft_revision(${org.id},${user.id},${d.spaceId}::uuid,${d.brandId}::uuid,
          ${d.postId},${d.content},'{}'::jsonb,ARRAY[]::text[],${d.autosave}) AS "revisionNo"`;
      return row;
    } catch (e) { this.mapPgError(e); }
  }

  @Post('/revisions/restore')
  @Header('Cache-Control', 'private, no-store')
  async restoreRevision(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal,
                        @Headers('x-postral-action') action: string, @Body() input: unknown) {
    this.enabled();
    if (action !== 'restore-revision') throw new ForbiddenException();
    const parsed = z.object({
      expectedOrg: orgField, spaceId: uuid, brandId: uuid,
      postId: z.string().min(1).max(128), revisionNo: z.number().int().min(1),
    }).strict().safeParse(input);
    if (!parsed.success) throw new BadRequestException();
    const d = parsed.data;
    if (d.expectedOrg !== org.id) throw new ConflictException();
    try {
      const [row] = await this.db.$queryRaw<{ revisionNo: number }[]>`
        SELECT postral.restore_draft_revision(${org.id},${user.id},${d.spaceId}::uuid,${d.brandId}::uuid,
          ${d.postId},${d.revisionNo}) AS "revisionNo"`;
      return row;
    } catch (e) { this.mapPgError(e); }
  }

  @Post('/imports/csv')
  @Header('Cache-Control', 'private, no-store')
  async importCsvDrafts(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal,
                        @Headers('x-postral-action') action: string, @Body() input: unknown) {
    this.enabled();
    if (action !== 'csv-import') throw new ForbiddenException();
    const parsed = z.object({
      expectedOrg: orgField, spaceId: uuid, brandId: uuid, channelId: z.string().min(1).max(128),
      rows: z.array(z.object({
        content: safeBody(1, 2000),
        publishDate: z.string().datetime().optional(),
      }).strict()).min(1).max(50),
    }).strict().safeParse(input);
    if (!parsed.success) throw new BadRequestException('Invalid CSV draft rows');
    const d = parsed.data;
    if (d.expectedOrg !== org.id) throw new ConflictException();
    return this.db.$transaction(async tx => {
      const [target] = await tx.$queryRaw<{ provider: string }[]>`
        SELECT i."providerIdentifier" AS provider
        FROM postral.channel_brand cb JOIN public."Integration" i ON i.id=cb.channel
        WHERE cb.org=${org.id} AND cb.space=${d.spaceId}::uuid AND cb.brand=${d.brandId}::uuid
          AND cb.channel=${d.channelId} AND postral.owner_at(cb.org,${user.id},cb.space)
          AND NOT i.disabled AND i."deletedAt" IS NULL`;
      if (!target) throw new ForbiddenException();
      const createdIds: string[] = [];
      for (const row of d.rows) {
        const id = randomUUID();
        const group = randomUUID();
        const when = row.publishDate ? new Date(row.publishDate) : new Date(Date.now() + 86400_000);
        const normalized = row.content.normalize('NFC');
        await tx.post.create({
          data: {
            id, organizationId: org.id, integrationId: d.channelId, state: 'DRAFT',
            publishDate: when, content: normalized, group,
            settings: JSON.stringify({ __type: target.provider }),
          },
        });
        createdIds.push(id);
      }
      await tx.$executeRaw`
        INSERT INTO postral.audit(org,actor,action,target)
        VALUES(${org.id},${user.id},'csv-drafts-imported',${String(createdIds.length)})`;
      return { imported: createdIds.length, draftIds: createdIds };
    });
  }

  @Post('/approval-chain')
  @Header('Cache-Control', 'private, no-store')
  async setApprovalChain(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal,
                         @Headers('x-postral-action') action: string, @Body() input: unknown) {
    this.enabled();
    if (action !== 'approval-chain') throw new ForbiddenException();
    const parsed = z.object({
      expectedOrg: orgField, spaceId: uuid,
      requireReviewer: z.boolean(), requireAttachmentLock: z.boolean().default(true),
    }).strict().safeParse(input);
    if (!parsed.success) throw new BadRequestException();
    const d = parsed.data;
    if (d.expectedOrg !== org.id) throw new ConflictException();
    const [allowed] = await this.db.$queryRaw<{ ok: boolean }[]>`
      SELECT postral.owner_at(${org.id},${user.id},${d.spaceId}::uuid) AS ok`;
    if (!allowed?.ok) throw new ForbiddenException();
    await this.db.$executeRaw`
      INSERT INTO postral.approval_chain(org,space,require_reviewer,require_owner,require_attachment_lock,updated_at)
      VALUES(${org.id},${d.spaceId}::uuid,${d.requireReviewer},true,${d.requireAttachmentLock},clock_timestamp())
      ON CONFLICT(org,space) DO UPDATE SET
        require_reviewer=excluded.require_reviewer, require_attachment_lock=excluded.require_attachment_lock,
        updated_at=clock_timestamp()`;
    return { saved: true, spaceId: d.spaceId, requireReviewer: d.requireReviewer };
  }

  @Post('/approval-step')
  @Header('Cache-Control', 'private, no-store')
  async decideStep(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal,
                   @Headers('x-postral-action') action: string, @Body() input: unknown) {
    this.enabled();
    if (action !== 'approval-step') throw new ForbiddenException();
    const parsed = z.object({
      expectedOrg: orgField, spaceId: uuid, brandId: uuid,
      postId: z.string().min(1).max(128), revision: z.string().datetime({ precision: 3 }),
      stepOrder: z.union([z.literal(1), z.literal(2)]), approve: z.boolean(),
      note: z.string().trim().max(500).regex(/^[^<>\x00]*$/).default(''),
    }).strict().safeParse(input);
    if (!parsed.success) throw new BadRequestException();
    const d = parsed.data;
    if (d.expectedOrg !== org.id) throw new ConflictException();
    try {
      const [row] = await this.db.$queryRaw<{ approved: boolean }[]>`
        SELECT postral.decide_step(${org.id},${user.id},${d.spaceId}::uuid,${d.brandId}::uuid,
          ${d.postId},${d.revision}::timestamp(3),${d.stepOrder},${d.approve},${d.note},NULL::bytea) AS approved`;
      return row;
    } catch (e) { this.mapPgError(e); }
  }

  @Post('/spaces/transfer-owner')
  @Header('Cache-Control', 'private, no-store')
  async transferOwner(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal,
                      @Headers('x-postral-action') action: string, @Body() input: unknown) {
    this.enabled();
    if (action !== 'transfer-owner') throw new ForbiddenException();
    const parsed = z.object({ expectedOrg: orgField, spaceId: uuid, nextOwnerId: z.string().min(1).max(128) }).strict().safeParse(input);
    if (!parsed.success) throw new BadRequestException();
    if (parsed.data.expectedOrg !== org.id) throw new ConflictException();
    try {
      const [row] = await this.db.$queryRaw<{ transferred: boolean }[]>`
        SELECT postral.transfer_space_owner(${org.id},${user.id},${parsed.data.spaceId}::uuid,${parsed.data.nextOwnerId}) AS transferred`;
      return row;
    } catch (e) { this.mapPgError(e); }
  }

  @Post('/cancellation-feedback')
  @Header('Cache-Control', 'private, no-store')
  async cancellationFeedback(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal,
                             @Headers('x-postral-action') action: string, @Body() input: unknown) {
    this.enabled();
    if (action !== 'cancellation-feedback') throw new ForbiddenException();
    const parsed = z.object({
      expectedOrg: orgField,
      reason: z.enum(['price', 'missing_feature', 'temporary_pause', 'switched_tool', 'other']),
      detail: z.string().trim().max(500).regex(/^[^<>\x00]*$/).default(''),
      retentionOfferShown: z.boolean().default(false),
      retentionOfferAccepted: z.boolean().default(false),
    }).strict().safeParse(input);
    if (!parsed.success) throw new BadRequestException();
    const d = parsed.data;
    if (d.expectedOrg !== org.id) throw new ConflictException();
    const [row] = await this.db.$queryRaw<{ id: string }[]>`
      INSERT INTO postral.cancellation_feedback(org,actor,reason,detail,retention_offer_shown,retention_offer_accepted)
      SELECT ${org.id},${user.id},${d.reason},${d.detail},${d.retentionOfferShown},${d.retentionOfferAccepted}
      WHERE postral.member_role(${org.id},${user.id})='SUPERADMIN'
      RETURNING id::text AS id`;
    if (!row) throw new ForbiddenException();
    return row;
  }

  @Get('/utm')
  @Header('Cache-Control', 'private, no-store')
  async listUtm(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal,
                @Query('spaceId') spaceId?: string, @Query('brandId') brandId?: string) {
    this.enabled();
    if (!uuid.safeParse(spaceId).success || !uuid.safeParse(brandId).success) throw new BadRequestException();
    const [allowed] = await this.db.$queryRaw<{ ok: boolean }[]>`
      SELECT postral.owner_at(${org.id},${user.id},${spaceId}::uuid) AS ok`;
    if (!allowed?.ok) throw new ForbiddenException();
    const items = await this.db.$queryRaw<object[]>`
      SELECT c.id::text, c.slug, c.utm_source AS "utmSource", c.utm_medium AS "utmMedium",
        c.utm_campaign AS "utmCampaign", c.utm_content AS "utmContent", c.landing_path AS "landingPath",
        count(e.id) FILTER (WHERE e.kind='click')::int AS clicks,
        count(e.id) FILTER (WHERE e.kind='visit')::int AS visits,
        count(e.id) FILTER (WHERE e.kind='conversion')::int AS conversions,
        coalesce(sum(e.value_cents) FILTER (WHERE e.kind='conversion'),0)::int AS "conversionCents"
      FROM postral.utm_campaign c
      LEFT JOIN postral.attribution_event e ON e.campaign=c.id
      WHERE c.org=${org.id} AND c.space=${spaceId}::uuid AND c.brand=${brandId}::uuid
      GROUP BY c.id ORDER BY c.created_at DESC LIMIT 50`;
    return { orgId: org.id, items };
  }

  @Post('/utm')
  @Header('Cache-Control', 'private, no-store')
  async createUtm(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal,
                  @Headers('x-postral-action') action: string, @Body() input: unknown) {
    this.enabled();
    if (action !== 'utm') throw new ForbiddenException();
    const parsed = z.object({
      expectedOrg: orgField, spaceId: uuid, brandId: uuid,
      slug: z.string().regex(/^[a-z0-9][a-z0-9_-]{1,63}$/),
      utmSource: safeText(1, 64), utmMedium: safeText(1, 64), utmCampaign: safeText(1, 64),
      utmContent: z.string().trim().max(64).regex(/^[^<>\x00-\x1f\x7f]*$/).default(''),
      landingPath: z.string().regex(/^\/[A-Za-z0-9._/?=&%-]{0,200}$/),
    }).strict().safeParse(input);
    if (!parsed.success) throw new BadRequestException();
    const d = parsed.data;
    if (d.expectedOrg !== org.id) throw new ConflictException();
    try {
      const [row] = await this.db.$queryRaw<{ id: string }[]>`
        INSERT INTO postral.utm_campaign(org,space,brand,slug,utm_source,utm_medium,utm_campaign,utm_content,landing_path)
        SELECT ${org.id},${d.spaceId}::uuid,${d.brandId}::uuid,${d.slug},${d.utmSource},${d.utmMedium},${d.utmCampaign},${d.utmContent},${d.landingPath}
        WHERE postral.owner_at(${org.id},${user.id},${d.spaceId}::uuid)
        RETURNING id::text AS id`;
      if (!row) throw new ForbiddenException();
      return row;
    } catch (e) { this.mapPgError(e); }
  }

  @Get('/support/tickets')
  @Header('Cache-Control', 'private, no-store')
  async listTickets(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal) {
    this.enabled();
    const [access] = await this.db.$queryRaw<{ ok: boolean }[]>`
      SELECT postral.member_role(${org.id},${user.id}) IS NOT NULL AS ok`;
    if (!access?.ok) throw new ForbiddenException();
    const items = await this.db.$queryRaw<object[]>`
      SELECT id::text, category, subject, redacted_ref AS "redactedRef", status,
        opened_at AS "openedAt", first_response_at AS "firstResponseAt",
        resolved_at AS "resolvedAt", customer_confirmed_at AS "customerConfirmedAt"
      FROM postral.support_ticket WHERE org=${org.id} ORDER BY opened_at DESC LIMIT 50`;
    return { orgId: org.id, items };
  }

  @Post('/support/tickets')
  @Header('Cache-Control', 'private, no-store')
  async openTicket(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal,
                   @Headers('x-postral-action') action: string, @Body() input: unknown) {
    this.enabled();
    if (action !== 'support-ticket') throw new ForbiddenException();
    const parsed = z.object({
      expectedOrg: orgField,
      category: z.enum(['billing', 'publishing', 'account', 'privacy', 'technical']),
      subject: safeText(3, 120),
      redactedRef: z.string().trim().max(80).regex(/^[^<>\x00-\x1f\x7f]*$/).default(''),
    }).strict().safeParse(input);
    if (!parsed.success) throw new BadRequestException();
    const d = parsed.data;
    if (d.expectedOrg !== org.id) throw new ConflictException();
    const [row] = await this.db.$queryRaw<{ id: string }[]>`
      INSERT INTO postral.support_ticket(org,requester,category,subject,redacted_ref)
      SELECT ${org.id},${user.id},${d.category},${d.subject},${d.redactedRef}
      WHERE postral.member_role(${org.id},${user.id}) IS NOT NULL
      RETURNING id::text AS id`;
    if (!row) throw new ForbiddenException();
    await this.db.$executeRaw`
      INSERT INTO postral.audit(org,actor,action,target) VALUES(${org.id},${user.id},'support-ticket-opened',${row.id})`;
    return row;
  }

  @Post('/pairings')
  @Header('Cache-Control', 'private, no-store')
  async createPairing(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal,
                      @Headers('x-postral-action') action: string, @Body() input: unknown) {
    this.enabled();
    if (action !== 'client-pairing') throw new ForbiddenException();
    const parsed = z.object({
      expectedOrg: orgField, deviceLabel: safeText(1, 64),
      platform: z.enum(['desktop', 'mobile_web', 'ios', 'android', 'self_hosted']),
      schedulerAuthority: z.enum(['cloud', 'local']).default('cloud'),
    }).strict().safeParse(input);
    if (!parsed.success) throw new BadRequestException();
    const d = parsed.data;
    if (d.expectedOrg !== org.id) throw new ConflictException();
    const token = 'prl_' + randomBytes(24).toString('hex');
    const digest = createHash('sha256').update(token).digest();
    try {
      const [row] = await this.db.$queryRaw<{ id: string }[]>`
        INSERT INTO postral.client_pairing(org,actor,device_label,platform,token_digest,scheduler_authority)
        SELECT ${org.id},${user.id},${d.deviceLabel},${d.platform},${digest},${d.schedulerAuthority}
        WHERE postral.member_role(${org.id},${user.id})='SUPERADMIN'
        RETURNING id::text AS id`;
      if (!row) throw new ForbiddenException();
      await this.db.$executeRaw`
        INSERT INTO postral.audit(org,actor,action,target) VALUES(${org.id},${user.id},'client-paired',${row.id})`;
      return { id: row.id, token, schedulerAuthority: d.schedulerAuthority };
    } catch (e) { this.mapPgError(e); }
  }

  @Post('/pairings/revoke')
  @Header('Cache-Control', 'private, no-store')
  async revokePairing(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal,
                      @Headers('x-postral-action') action: string, @Body() input: unknown) {
    this.enabled();
    if (action !== 'revoke-pairing') throw new ForbiddenException();
    const parsed = z.object({ expectedOrg: orgField, pairingId: uuid }).strict().safeParse(input);
    if (!parsed.success) throw new BadRequestException();
    if (parsed.data.expectedOrg !== org.id) throw new ConflictException();
    const updated = await this.db.$executeRaw`
      UPDATE postral.client_pairing SET revoked_at=clock_timestamp()
      WHERE id=${parsed.data.pairingId}::uuid AND org=${org.id} AND revoked_at IS NULL
        AND postral.member_role(${org.id},${user.id})='SUPERADMIN'`;
    if (updated !== 1) throw new NotFoundException();
    await this.db.$executeRaw`
      INSERT INTO postral.audit(org,actor,action,target) VALUES(${org.id},${user.id},'client-pairing-revoked',${parsed.data.pairingId})`;
    return { revoked: true };
  }

  @Get('/operations/revenue')
  @Header('Cache-Control', 'private, no-store')
  async operatorRevenue(@GetUserFromRequest() user: Principal) {
    this.enabled();
    try {
      const [row] = await this.db.$queryRaw<{ summary: object }[]>`
        SELECT postral.operator_revenue_summary(${user.id}) AS summary`;
      return row.summary;
    } catch (e) { this.mapPgError(e); }
  }

  @Post('/operations/grant-subscription')
  @Header('Cache-Control', 'private, no-store')
  async grantSubscription(@GetUserFromRequest() user: Principal,
                          @Headers('x-postral-action') action: string, @Body() input: unknown) {
    this.enabled();
    if (action !== 'grant-subscription') throw new ForbiddenException();
    const parsed = z.object({
      targetOrg: orgField,
      plan: z.enum(['creator', 'professional', 'business', 'agency', 'enterprise']),
      endsAt: z.string().datetime(),
      reason: safeText(3, 200),
    }).strict().safeParse(input);
    if (!parsed.success) throw new BadRequestException();
    const d = parsed.data;
    try {
      const [row] = await this.db.$queryRaw<{ grantId: string }[]>`
        SELECT postral.grant_subscription(${d.targetOrg},${user.id},${d.plan},${d.endsAt}::timestamptz,${d.reason})::text AS "grantId"`;
      return row;
    } catch (e) { this.mapPgError(e); }
  }
}
