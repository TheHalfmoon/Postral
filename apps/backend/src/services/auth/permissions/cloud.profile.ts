import { ForbiddenException } from '@nestjs/common';
import type { PrismaService } from '@postral/nestjs-libraries/database/prisma/prisma.service';
import { pricing } from '@postral/nestjs-libraries/database/prisma/subscriptions/pricing';

type Grant = {
  plan: string | null;
  state: string | null;
  channels: number;
  used: number;
  members: number;
  scheduled: number;
  monthly: number;
  role: string | null;
  eligible: boolean;
};

// The UI and the guarded channel path must agree even with no payment keys.
// Only the contract's own catalog version determines its entitlements.
export async function cloudProfile(db: PrismaService, orgId: string, actor?: string) {
  const [grant] = await db.$queryRaw<Grant[]>`
    SELECT c.plan, c.state, postral.capacity(o.id,'channels') AS channels,
      postral.capacity(o.id,'members') AS members,
      postral.capacity(o.id,'scheduled') AS scheduled,
      (cfg.body#>>ARRAY['plans',c.plan,'monthlyCents'])::int AS monthly,
      postral.member_role(o.id,${actor ?? null}::text) AS role,
      (SELECT count(*)::int FROM "Integration" i WHERE i."organizationId"=o.id
         AND NOT i.disabled AND i."deletedAt" IS NULL) AS used,
      (c.org IS NULL AND o."paymentId" IS NULL AND NOT EXISTS
        (SELECT FROM "Subscription" s WHERE s."organizationId"=o.id)) AS eligible
    FROM "Organization" o LEFT JOIN postral.contract c ON c.org=o.id
      LEFT JOIN postral.catalog cfg ON cfg.version=c.version
    WHERE o.id=${orgId} AND o."deletedAt" IS NULL`;
  if (!grant || (actor !== undefined && !grant.role)) throw new ForbiddenException();
  const active = grant.channels > 0;
  const tier = active ? grant.plan!.toUpperCase() : 'FREE';
  const options = {
    ...pricing.FREE,
    current: tier,
    channel: grant.channels,
    month_price: active ? grant.monthly / 100 : 0,
    team_members: grant.members > 1,
  };
  return {
    tier, options, used: grant.used, scheduled: grant.scheduled, role: grant.role,
    isTrailing: active && grant.state === 'trial',
    allowTrial: grant.eligible && grant.role === 'SUPERADMIN',
  };
}
