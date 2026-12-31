'use strict';

// Real production controller, Prisma and Sharp. No object store or network image sources.
const assert = require('node:assert/strict');
const { randomUUID, createHash } = require('node:crypto');
const { Readable } = require('node:stream');
const { buffer } = require('node:stream/consumers');
const { INTERCEPTORS_METADATA } = require('@nestjs/common/constants');
const sharp = require('sharp');

async function denied(status, operation) {
  await assert.rejects(operation, error => {
    assert.equal(error.getStatus?.(), status, error.code || error.name);
    return true;
  });
}

module.exports = async function mediaChecks(db, api, org, owner, member, spaceId) {
  const other = { id: 'console-other' };
  const body = { expectedOrg: org.id, spaceId };
  const image = colour => sharp({
    create: { width: 16, height: 8, channels: 3, background: colour },
  });
  const photo = (bytes, mimetype = 'image/png') => ({
    buffer: bytes, size: bytes.length, mimetype, originalname: '../صورة.png',
  });
  const png = photo(await image('#113536').withMetadata().png().toBuffer());
  const jpeg = photo(await image('#ee8866').jpeg().toBuffer(), 'image/jpeg');
  const webp = photo(await image('#c5fa8a').webp().toBuffer(), 'image/webp');
  const upload = (file = png, actor = owner, fields = body, action = 'media') =>
    api.upload(org, actor, action, fields, file);
  const list = () => api.list(org, owner, spaceId);
  const media = () => db.media.count({ where: { organizationId: org.id } });

  // Exercise the route's actual multer limits and UTF-8 filename handling
  // using a standards-encoded multipart stream without opening a listener.
  async function multipart(file) {
    const [Interceptor] = Reflect.getMetadata(INTERCEPTORS_METADATA, api.upload);
    const form = new FormData();
    form.set('expectedOrg', org.id);
    form.set('spaceId', spaceId);
    form.set('file', new Blob([file.buffer], { type: file.mimetype }), 'صورة.png');
    const encoded = new Response(form);
    const raw = Buffer.from(await encoded.arrayBuffer());
    const req = Readable.from([raw]);
    req.headers = {
      'content-type': encoded.headers.get('content-type'),
      'content-length': String(raw.length),
    };
    return new Interceptor().intercept({
      switchToHttp: () => ({ getRequest: () => req, getResponse: () => ({}) }),
    }, { handle: () => upload(req.file, owner, req.body) });
  }

  process.env.POSTRAL_CLOUD_PREVIEW = '0';
  try {
    await denied(404, list);
    await denied(404, () => upload());
    await denied(404, () => api.bytes(org, owner, randomUUID()));
  } finally {
    process.env.POSTRAL_CLOUD_PREVIEW = '1';
  }
  await denied(403, () => upload(png, owner, body, 'draft'));
  await denied(403, () => upload(png, member));
  await denied(403, () => upload(png, owner, { ...body, spaceId: randomUUID() }));
  await denied(403, () => api.list(org, member));
  await denied(409, () => upload(png, owner, { ...body, expectedOrg: other.id }));
  await denied(400, () => upload(png, owner, { ...body, url: 'ignored' }));
  await denied(400, () => upload(photo(Buffer.from('not an image'))));
  await denied(400, () => upload(photo(png.buffer.subarray(0, 12))));
  await denied(400, () => upload(photo(png.buffer, 'image/jpeg')));
  // The header is readable, but IDAT cannot be decoded. Do not save
  // partial data or charge storage before the corrected upload succeeds.
  const broken=Buffer.from(png.buffer);
  broken[broken.indexOf('IDAT')+6]^=255;
  assert.equal((await sharp(broken).metadata()).format,'png');
  await assert.rejects(sharp(broken).webp().toBuffer());
  await denied(400,()=>multipart(photo(broken)));
  await denied(413, () => multipart(photo(Buffer.alloc(5 * 1024 * 1024 + 1))));
  assert.equal(await media(), 0);

  // Legitimate metadata may contain the letters acTL. Only a chunk
  // of that type marks an animated PNG.
  const label=Buffer.from('label\0acTL');
  const {crc32}=require('node:zlib');
  const chunk=Buffer.alloc(label.length+12);
  chunk.writeUInt32BE(label.length);
  chunk.write('tEXt',4);
  label.copy(chunk,8);
  chunk.writeUInt32BE(crc32(chunk.subarray(4,-4)),chunk.length-4);
  const tagged=photo(Buffer.concat([png.buffer.subarray(0,33),chunk,png.buffer.subarray(33)]));
  const results = await Promise.all([multipart(tagged), multipart(png)]);
  assert.deepEqual(results.map(item => item.duplicate).sort(), [false, true]);
  const { duplicate, ...item } = results[0];
  assert.deepEqual(results[1], { ...item, duplicate: !duplicate });
  assert.equal(item.spaceId, spaceId);
  assert.equal(item.name, 'صورة.webp');
  assert.equal(item.mime, 'image/webp');
  assert.equal(item.width, 16);
  assert.equal(item.height, 8);
  assert.equal(await media(), 1);
  assert.deepEqual(await list(), { orgId: org.id, items: [item] });
  const row = await db.media.findUniqueOrThrow({ where: { id: item.id } });
  assert.equal(row.organizationId, org.id);
  assert.equal(row.originalName, null);
  assert.equal(row.name, item.id + '.webp');
  assert.equal(row.path, '/commercial/media/' + item.id);
  assert.equal(row.fileSize, item.size);
  await require('./legacy-media.cjs')(db,org,item.id);
  const file = await api.bytes(org, owner, item.id);
  assert.equal(file.getHeaders().type, 'image/webp');
  const bytes = await buffer(file.getStream());
  assert.equal(bytes.length, item.size);
  const metadata = await sharp(bytes).metadata();
  assert.equal(metadata.format, 'webp');
  assert.equal(metadata.exif, undefined);
  assert.equal(metadata.icc, undefined);
  assert.deepEqual(await db.$queryRaw`SELECT actor,target FROM postral.audit
    WHERE org=${org.id} AND action='media-uploaded'`, [{ actor: owner.id, target: item.id }]);
  await denied(404, () => api.bytes(other, owner, item.id));
  await denied(404, () => api.bytes(org, member, item.id));
  await denied(403, () => api.list(other, owner, spaceId));
  assert.deepEqual(await api.list(other, owner), { orgId: other.id, items: [] });
  await assert.rejects(() => db.$executeRaw`UPDATE "Media" SET "deletedAt"=now() WHERE id=${item.id}`,
    error => error.meta?.code === '42501');

  // A second workspace gets its own record even when the pixels match.
  const second = randomUUID();
  await db.$executeRaw`INSERT INTO postral.space(org,id,name)
    VALUES(${org.id},${second}::uuid,'Second workspace')`;
  await db.$executeRaw`INSERT INTO postral.member(org,space,actor,level)
    VALUES(${org.id},${second}::uuid,${owner.id},'owner')`;
  const hidden = await upload(png, owner, { ...body, spaceId: second });
  assert.notEqual(hidden.id, item.id);
  assert.equal(hidden.duplicate, false);
  assert.equal((await api.list(org, owner)).items.length, 2);
  await db.$executeRaw`UPDATE postral.member SET level='reader'
    WHERE org=${org.id} AND space=${second}::uuid AND actor=${owner.id}`;
  assert.deepEqual(await api.list(org, owner), await list());
  await denied(403, () => api.list(org, owner, second));
  await denied(404, () => api.bytes(org, owner, hidden.id));
  await denied(403, () => upload(png, owner, { ...body, spaceId: second }));
  await db.media.delete({ where: { id: hidden.id } });
  await db.$executeRaw`DELETE FROM postral.space WHERE org=${org.id} AND id=${second}::uuid`;

  // Consume all but one image's capacity using a synthetic legacy size.
  // No large file is allocated. One concurrent upload must roll back entirely.
  const [{ gib }] = await db.$queryRaw`SELECT postral.capacity(${org.id},'storageGiB') AS gib`;
  const sizes = await Promise.all([jpeg, webp].map(async f =>
    (await sharp(f.buffer).webp({ quality: 86 }).toBuffer()).length));
  const reserved = gib * 1024 ** 3 - item.size - Math.max(...sizes);
  assert.ok(reserved > 0 && reserved <= 2147483647);
  const filler = await db.media.create({ data: {
    organizationId: org.id, name: 'quota fixture', path: 'fixture', fileSize: reserved,
  } });
  const attempts = await Promise.allSettled([upload(jpeg), upload(webp)]);
  assert.equal(attempts.filter(r => r.status === 'fulfilled').length, 1);
  assert.deepEqual(attempts.filter(r => r.status === 'rejected').map(r => r.reason.getStatus?.()), [429]);
  assert.equal(await media(), 3);
  assert.equal((await list()).items.length, 2);
  assert.equal((await upload()).duplicate, true);
  await db.media.delete({ where: { id: filler.id } });
  await db.$executeRaw`UPDATE postral.contract SET ends=starts WHERE org=${org.id}`;
  await denied(403, () => upload());
  await db.$executeRaw`UPDATE postral.contract SET ends=trial_end WHERE org=${org.id}`;
  console.log('PASS media: verified normalized bytes, metadata removal, scoped access, duplicate race and storage rollback');

  // Reuse the production byte reader after a real cluster restart.
  return async function verifyPersistence(reader=api) {
    const stored = await buffer((await reader.bytes(org, owner, item.id)).getStream());
    assert.equal(createHash('sha256').update(stored).digest('hex'), createHash('sha256').update(bytes).digest('hex'));
    assert.deepEqual((await reader.list(org,owner,spaceId)).items.find(entry => entry.id === item.id), item);
    await denied(404, () => reader.bytes(org,member,item.id));
    await denied(404, () => reader.bytes(other,owner,item.id));
    console.log(reader===api ? 'PASS media: workspace mapping and image bytes preserved through PostgreSQL restart'
      : 'PASS clean restore: media digest, mapping, owner access, denied member and second tenant');
  };
};
