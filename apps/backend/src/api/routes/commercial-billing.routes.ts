import {
  Body, Headers, Post, StreamableFile, BadRequestException, ConflictException,
  Controller, ForbiddenException, Get, Header, NotFoundException, UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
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
