import {
  Body, Headers, Post, StreamableFile, BadRequestException, ConflictException,
  Controller, ForbiddenException, Get, Header, NotFoundException, UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import catalog from '@postral/helpers/commercial/catalog.json';
import type { Organization, User } from '@prisma/client';
import { GetOrgFromRequest } from '@postral/nestjs-libraries/user/org.from.request';
import { GetUserFromRequest } from '@postral/nestjs-libraries/user/user.from.request';
import { PrismaService } from '@postral/nestjs-libraries/database/prisma/prisma.service';
import { directSession } from './commercial-session';

@UseGuards(directSession)
@Controller('/commercial')
export class CommercialBillingRoutes {
  constructor(private readonly db: PrismaService) {}

  @Get('/subscription')
  @Header('Cache-Control', 'private, no-store')
  async subscription(@GetOrgFromRequest() org: Pick<Organization, 'id'>,
                     @GetUserFromRequest() user: Pick<User, 'id'>) {
    if (process.env.POSTRAL_CLOUD_PREVIEW !== '1') throw new NotFoundException();
    // The database checks the current owner role in the same statement as
    // the ledger read. The route never accepts a tenant or provider reference.
    const [row] = await this.db.$queryRaw<{ summary: object | null }[]>`
      SELECT postral.subscription_summary(${org.id},${user.id}) || jsonb_build_object(
        'documents',coalesce((SELECT jsonb_agg(doc ORDER BY issued DESC,id) FROM (
          SELECT d.id,d.issued,jsonb_build_object('id',d.id,'kind',d.kind,'issuedAt',d.issued,
             'currency',d.currency,'amountCents',d.amount,'digest',encode(d.digest,'hex')) AS doc
          FROM postral.billing_document d WHERE d.org=${org.id} ORDER BY issued DESC,id LIMIT 50
        ) recent),'[]'::jsonb)) AS summary`;
    if (!row?.summary) throw new ForbiddenException();
    return row.summary;
  }

  @Post('/plan-quote')
  @Header('Cache-Control', 'private, no-store')
  async planQuote(@GetOrgFromRequest() org: Pick<Organization,'id'>,
                  @GetUserFromRequest() user: Pick<User,'id'>,
                  @Headers('x-postral-action') action: string, @Body() input: unknown) {
    if (process.env.POSTRAL_CLOUD_PREVIEW !== '1') throw new NotFoundException();
    if (action !== 'plan-quote') throw new ForbiddenException();
    const parsed = z.object({
      expectedOrg: z.string().min(1).max(128),
      version: z.string().min(1).max(128),
      plan: z.enum(['creator','professional','business','agency']),
      cycle: z.enum(['monthly','annual']),
      offerCode: z.string().regex(/^[A-Z0-9-]{3,32}$/).optional(),
    }).strict().safeParse(input);
    if (!parsed.success) throw new BadRequestException();
    const { expectedOrg, version, plan, cycle } = parsed.data;
    if (expectedOrg !== org.id || version !== catalog.version) throw new ConflictException();
    const tier = catalog.plans[plan];
    const amountCents = cycle === 'monthly' ? tier.monthlyCents : tier.annualCents;
    if (!amountCents || !Number.isSafeInteger(amountCents) || amountCents < 0)
      throw new BadRequestException();

    // Recompute on every request. A quote never grants access, changes the
    // ledger or reserves capacity. Payment adapters cannot redeem this response.
    const [row] = await this.db.$queryRaw<{
      summary: null | {
        contract: {version: string} | null;
        quota: Record<string, {used: number}>;
        reconciliation: {status: string};
      };
      matches: boolean;
      seats: number;
    }[]>`
      SELECT postral.subscription_summary(${org.id},${user.id}) AS summary,
        EXISTS(SELECT FROM postral.catalog WHERE version=${version}
          AND body=${JSON.stringify(catalog)}::jsonb) AS matches,
        postral.seats(${org.id}) AS seats`;
    if (!row?.summary) throw new ForbiddenException();
    const {contract, quota, reconciliation} = row.summary;
    if (!row.matches || contract?.version !== version || reconciliation.status !== 'ok')
      throw new ConflictException();
    const {limits} = tier;
    const resources = {
      members: {used:row.seats, limit:limits.members},
      channels: {used:quota.channels.used, limit:limits.channels},
      scheduled: {used:quota.scheduled.used, limit:limits.scheduled},
      storageBytes: {used:quota.storageBytes.used, limit:limits.storageGiB * 1073741824},
      localDrafts: {used:quota.localDrafts.used, limit:limits.localDrafts},
    };
    if (Object.values(resources).some(({used,limit}) =>
      !Number.isSafeInteger(used) || used < 0 || !Number.isSafeInteger(limit) || limit < 0))
      throw new ConflictException();
    // A preview can price the first period only. Never supply a merchant
    // discount or mutate subscription entitlements from an unsigned quote.
    let discountCents = 0;
    if (parsed.data.offerCode) {
      let config: unknown;
      try {
        config = JSON.parse(process.env.POSTRAL_PREVIEW_OFFER || 'null');
      } catch {
        throw new BadRequestException();
      }
      const offer = z.object({
        version: z.literal(version), plan: z.literal(plan), cycle: z.literal(cycle),
        code: z.literal(parsed.data.offerCode), percent: z.number().int().min(1).max(99),
        starts: z.string().datetime(), ends: z.string().datetime(),
      }).strict().safeParse(config);
      const now = Date.now();
      if (!offer.success || !(Date.parse(offer.data.starts) <= now && now < Date.parse(offer.data.ends)))
        throw new BadRequestException();
      const product = amountCents * offer.data.percent;
      if (!Number.isSafeInteger(product)) throw new ConflictException();
      discountCents = Math.floor(product / 100);
      if (!discountCents) throw new BadRequestException();
    }
    return { orgId:org.id, version, plan, cycle, amountCents, currency:catalog.currency,
      discountCents, firstPeriodCents: amountCents - discountCents,
      resources, checkoutEnabled:false };
  }

  @Post('/billing-document')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options','nosniff')
  @Header('Content-Security-Policy',"default-src 'none'; sandbox")
  async document(@GetOrgFromRequest() org: Pick<Organization,'id'>,
                 @GetUserFromRequest() user: Pick<User,'id'>,
                 @Headers('x-postral-action') action:string, @Body() input:unknown) {
    if (process.env.POSTRAL_CLOUD_PREVIEW !== '1') throw new NotFoundException();
    if (action !== 'billing-document') throw new ForbiddenException();
    const parsed=z.object({expectedOrg:z.string().min(1),documentId:z.string().uuid()}).strict().safeParse(input);
    if (!parsed.success) throw new BadRequestException();
    if (parsed.data.expectedOrg!==org.id) throw new ConflictException();
    const [row]=await this.db.$queryRaw<{id:string|null;kind:string;original:Uint8Array}[]>`
      SELECT d.id,d.kind,d.original FROM (SELECT ${org.id}::text AS org) s
      LEFT JOIN postral.billing_document d ON d.org=s.org AND d.id=${parsed.data.documentId}::uuid
      WHERE postral.member_role(s.org,${user.id})='SUPERADMIN'`;
    if (!row) throw new ForbiddenException();
    if (!row.id) throw new NotFoundException();
    return new StreamableFile(Buffer.from(row.original),{
      type:'application/pdf',disposition:`attachment; filename="postral-${row.kind}-${row.id}.pdf"`,
    });
  }
}
