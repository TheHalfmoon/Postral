import {
  BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException,
  Get, Header, Headers, HttpException, NotFoundException, Param, Post, Query,
  StreamableFile, UploadedFile, UseGuards, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { createHash, randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { z } from 'zod';
import type { Organization, User } from '@prisma/client';
import { GetOrgFromRequest } from '@postral/nestjs-libraries/user/org.from.request';
import { GetUserFromRequest } from '@postral/nestjs-libraries/user/user.from.request';
import { PrismaService } from '@postral/nestjs-libraries/database/prisma/prisma.service';
import { directSession } from './commercial-session';

type Tenant = Pick<Organization, 'id'>;
type Principal = Pick<User, 'id'>;
type ImageInfo = {
  id: string; spaceId: string; name: string; mime: string;
  width: number; height: number; size: number; createdAt: string;
};
type Upload = Pick<Express.Multer.File, 'buffer' | 'mimetype' | 'size' | 'originalname'>;
const maxBytes = 5 * 1024 * 1024;
const maxPixels = 16_000_000;
const uuid = z.string().uuid();
const fields = z.object({ expectedOrg: z.string().min(1).max(128), spaceId: uuid }).strict();

function enabled() {
  if (process.env.POSTRAL_CLOUD_PREVIEW !== '1') throw new NotFoundException();
}

function displayName(input: string) {
  const leaf = input.split(/[\\/]/).pop() || '';
  const stem = leaf.replace(/\.[^.]*$/, '').normalize('NFC')
    .replace(/[^\p{L}\p{N} _-]+/gu, '').trim();
  return (Array.from(stem).slice(0, 80).join('') || 'image') + '.webp';
}

function rasterFormat(input: Buffer) {
  if (input.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'png';
  if (input[0] === 255 && input[1] === 216 && input[2] === 255) return 'jpeg';
  if (input.subarray(0, 4).equals(Buffer.from('RIFF')) &&
      input.subarray(8, 12).equals(Buffer.from('WEBP'))) return 'webp';
  return null;
}

// Inspect chunk types, not the compressed bytes or metadata of a still PNG.
function animatedPng(buffer: Buffer) {
  for (let offset = 8; offset + 12 <= buffer.length;) {
    const length = buffer.readUInt32BE(offset);
    if (length > buffer.length - offset - 12) throw new Error();
    const type = buffer.readUInt32BE(offset + 4);
    if (type === 0x6163544c) return true; // acTL
    if (type === 0x49454e44) return false; // IEND
    offset += length + 12;
  }
  throw new Error();
}

async function normalize(file: Upload) {
  if (!Buffer.isBuffer(file?.buffer) || !file.size || file.size !== file.buffer.length) {
    throw new BadRequestException('Choose an image');
  }
  if (file.size > maxBytes) throw new HttpException('Image exceeds 5 MiB', 413);
  const format = rasterFormat(file.buffer);
  if (!format || file.mimetype !== 'image/' + format) {
    throw new BadRequestException('Choose a PNG, JPEG or WebP image');
  }
  try {
    // Only raster buffers reach the decoder. Never resolve a supplied path or URL.
    const source = sharp(file.buffer, { limitInputPixels: maxPixels, failOn: 'warning' });
    const meta = await source.metadata();
    if (meta.format !== format || !meta.width || !meta.height ||
        meta.width * meta.height > maxPixels || (meta.pages ?? 1) !== 1 ||
        (format === 'png' && animatedPng(file.buffer))) {
      throw new Error();
    }
    // Apply EXIF orientation before discarding metadata and the original bytes.
    return await source.rotate()
      .resize({ width: 3072, height: 3072, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 86 }).timeout({ seconds: 8 }).toBuffer({ resolveWithObject: true });
  } catch {
    throw new BadRequestException('Choose a valid still image up to 16 megapixels');
  }
}

@UseGuards(directSession)
@Controller('/commercial/media')
export class CommercialMediaRoutes {
  constructor(private readonly db: PrismaService) {}

  @Post()
  @Header('Cache-Control', 'no-store')
  @UseInterceptors(FileInterceptor('file', {
    storage: memoryStorage(),
    defParamCharset: 'utf8',
    limits: { files: 1, fields: 2, parts: 3, fieldNameSize: 32, fieldSize: 512, fileSize: maxBytes },
  }))
  async upload(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal,
               @Headers('x-postral-action') action: string, @Body() body: unknown,
               @UploadedFile() file: Upload) {
    enabled();
    if (action !== 'media') throw new ForbiddenException();
    const parsed = fields.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Choose a workspace');
    const { expectedOrg, spaceId } = parsed.data;
    if (expectedOrg !== org.id) throw new ConflictException('Organization changed');

    // Avoid decoding for an unauthorized caller. Do not hold a database lock
    // while processing the image. Recheck access under the admission lock.
    const [scope] = await this.db.$queryRaw<{ allowed: boolean }[]>`
      SELECT postral.owner_at(${org.id},${user.id},${spaceId}::uuid)
        AND postral.capacity(${org.id},'storageGiB')>0 AS allowed`;
    if (!scope?.allowed) throw new ForbiddenException();
    const { data, info } = await normalize(file);
    if (data.length > maxBytes) throw new HttpException('Converted image exceeds 5 MiB', 413);
    const digest = createHash('sha256').update(data).digest();
    const name = displayName(file.originalname);
    try {
      return await this.db.$transaction(async tx => {
        await tx.$queryRaw`
          SELECT id FROM "Organization" WHERE id=${org.id} FOR NO KEY UPDATE`;
        const [owner] = await tx.$queryRaw<{ allowed: boolean }[]>`
          SELECT postral.owner_at(${org.id},${user.id},${spaceId}::uuid)
            AND postral.capacity(${org.id},'storageGiB')>0 AS allowed`;
        if (!owner?.allowed) throw new ForbiddenException();
        const [previous] = await tx.$queryRaw<ImageInfo[]>`
          SELECT v.id,v."spaceId",v.name,v.mime,v.size,v.width,v.height,v."createdAt"
          FROM postral.workspace_media w JOIN postral.media_listing v ON v.id=w.media
          WHERE w.org=${org.id} AND w.space=${spaceId}::uuid AND w.digest=${digest}`;
        if (previous) return { ...previous, duplicate: true };

        // Keep customer filenames out of the organization-wide library.
        const id = randomUUID();
        const { createdAt } = await tx.media.create({
          data: {
            id, organizationId: org.id, name: id + '.webp',
            path: '/commercial/media/' + id, fileSize: data.length,
          },
          select: { createdAt: true },
        });
        await tx.$executeRaw`
          INSERT INTO postral.workspace_media(org,space,media,actor,display_name,width,height,payload,digest)
          VALUES (${org.id},${spaceId}::uuid,${id},${user.id},${name},${info.width},${info.height},${data},${digest})`;
        return {
          id, spaceId, name, mime: 'image/webp', size: data.length, width: info.width,
          height: info.height, createdAt: createdAt.toISOString(), duplicate: false,
        };
      });
    } catch (error) {
      const code = (error as { meta?: { code?: string } }).meta?.code;
      if (code === '42501') throw new ForbiddenException();
      if (code === '23514') throw new HttpException('Storage limit reached', 429);
      throw error;
    }
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  async list(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal,
             @Query('spaceId') spaceId?: string) {
    enabled();
    if (spaceId !== undefined && !uuid.safeParse(spaceId).success) throw new BadRequestException();
    const filter = spaceId ?? null;
    const [row] = await this.db.$queryRaw<{ items: ImageInfo[] }[]>`
      SELECT coalesce(jsonb_agg(entries ORDER BY entries."createdAt" DESC,entries.id),'[]'::jsonb) AS items
      FROM (
        SELECT v.id,v."spaceId",v.name,v.mime,v.size,v.width,v.height,v."createdAt"
        FROM postral.media_listing v JOIN postral.member m ON (m.org,m.space)=(v.org,v."spaceId")
        WHERE v.org=${org.id} AND m.actor=${user.id} AND m.level='owner'
          AND (${filter}::uuid IS NULL OR v."spaceId"=${filter}::uuid)
        ORDER BY v."createdAt" DESC,v.id LIMIT 50
      ) entries
      HAVING postral.member_role(${org.id},${user.id})='SUPERADMIN'
        AND (${filter}::uuid IS NULL OR postral.owner_at(${org.id},${user.id},${filter}::uuid))`;
    if (!row) throw new ForbiddenException();
    return { orgId: org.id, items: row.items };
  }

  @Get('/:id')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Content-Security-Policy', "default-src 'none'; sandbox")
  async bytes(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal,
              @Param('id') id: string) {
    enabled();
    if (!uuid.safeParse(id).success) throw new NotFoundException();
    const [row] = await this.db.$queryRaw<{ payload: Uint8Array; digest: Uint8Array }[]>`
      SELECT w.payload,w.digest FROM postral.workspace_media w JOIN postral.media_listing v ON v.id=w.media
      WHERE w.org=${org.id} AND w.media=${id} AND postral.owner_at(w.org,${user.id},w.space)`;
    if (!row || !createHash('sha256').update(row.payload).digest().equals(row.digest)) {
      throw new NotFoundException();
    }
    return new StreamableFile(Buffer.from(row.payload), { type: 'image/webp' });
  }

  @Delete('/:id')
  @Header('Cache-Control', 'private, no-store')
  async remove(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal,
               @Param('id') id: string, @Headers('x-postral-action') action: string,
               @Query('spaceId') spaceId?: string) {
    enabled();
    if (action !== 'media-delete') throw new ForbiddenException();
    if (!uuid.safeParse(id).success || !uuid.safeParse(spaceId).success) {
      throw new BadRequestException();
    }
    try {
      const [row] = await this.db.$queryRaw<{ purged: boolean }[]>`
        SELECT postral.purge_media(${org.id},${user.id},${spaceId}::uuid,${id}) AS purged`;
      if (!row?.purged) throw new NotFoundException();
      return { id, purged: true };
    } catch (error) {
      const code = (error as { meta?: { code?: string } }).meta?.code;
      if (code === '42501') throw new ForbiddenException();
      if (code === '23514') throw new ConflictException('Media is bound to an active contribution');
      throw error;
    }
  }

  @Post('/folders')
  @Header('Cache-Control', 'private, no-store')
  async createFolder(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal,
                     @Headers('x-postral-action') action: string, @Body() input: unknown) {
    enabled();
    if (action !== 'media-folder') throw new ForbiddenException();
    const parsed = z.object({
      expectedOrg: z.string().min(1).max(128), spaceId: uuid,
      name: z.string().trim().min(1).max(64).regex(/^[^<>\x00-\x1f\x7f]+$/),
      parentId: uuid.optional(),
    }).strict().safeParse(input);
    if (!parsed.success) throw new BadRequestException();
    if (parsed.data.expectedOrg !== org.id) throw new ConflictException();
    const [row] = await this.db.$queryRaw<{ id: string }[]>`
      INSERT INTO postral.media_folder(org,space,parent_id,name)
      SELECT ${org.id},${parsed.data.spaceId}::uuid,${parsed.data.parentId ?? null}::uuid,${parsed.data.name}
      WHERE postral.owner_at(${org.id},${user.id},${parsed.data.spaceId}::uuid)
      RETURNING id::text AS id`;
    if (!row) throw new ForbiddenException();
    return row;
  }

  @Post('/:id/crop')
  @Header('Cache-Control', 'private, no-store')
  async crop(@GetOrgFromRequest() org: Tenant, @GetUserFromRequest() user: Principal,
             @Param('id') id: string, @Headers('x-postral-action') action: string,
             @Body() input: unknown) {
    enabled();
    if (action !== 'media-crop') throw new ForbiddenException();
    if (!uuid.safeParse(id).success) throw new BadRequestException();
    const presets: Record<string, { width: number; height: number }> = {
      square_1x1: { width: 1080, height: 1080 },
      portrait_4x5: { width: 1080, height: 1350 },
      landscape_16x9: { width: 1280, height: 720 },
      vertical_9x16: { width: 1080, height: 1920 },
    };
    const parsed = z.object({
      expectedOrg: z.string().min(1).max(128), spaceId: uuid,
      preset: z.enum(['square_1x1', 'portrait_4x5', 'landscape_16x9', 'vertical_9x16']),
    }).strict().safeParse(input);
    if (!parsed.success) throw new BadRequestException();
    if (parsed.data.expectedOrg !== org.id) throw new ConflictException();
    const [source] = await this.db.$queryRaw<{ payload: Uint8Array }[]>`
      SELECT w.payload FROM postral.workspace_media w
      WHERE w.org=${org.id} AND w.space=${parsed.data.spaceId}::uuid AND w.media=${id}
        AND postral.owner_at(w.org,${user.id},w.space)`;
    if (!source) throw new NotFoundException();
    const dim = presets[parsed.data.preset];
    const { data, info } = await sharp(Buffer.from(source.payload))
      .resize({ width: dim.width, height: dim.height, fit: 'cover', position: 'centre' })
      .webp({ quality: 86 }).timeout({ seconds: 8 }).toBuffer({ resolveWithObject: true });
    const digest = createHash('sha256').update(data).digest();
    await this.db.$executeRaw`
      INSERT INTO postral.media_derivative(org,space,media,preset,status,mime,width,height,digest,payload)
      VALUES(${org.id},${parsed.data.spaceId}::uuid,${id},${parsed.data.preset},'ready','image/webp',${info.width},${info.height},${digest},${data})
      ON CONFLICT(org,space,media,preset) DO UPDATE SET
        status='ready', width=excluded.width, height=excluded.height, digest=excluded.digest, payload=excluded.payload, created_at=clock_timestamp()`;
    return { mediaId: id, preset: parsed.data.preset, width: info.width, height: info.height, digest: digest.toString('hex') };
  }
}
