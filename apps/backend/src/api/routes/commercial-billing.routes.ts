import {
  Controller, ForbiddenException, Get, Header, NotFoundException, UseGuards,
} from '@nestjs/common';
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
      SELECT postral.subscription_summary(${org.id},${user.id}) AS summary`;
    if (!row?.summary) throw new ForbiddenException();
    return row.summary;
  }
}
