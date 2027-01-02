'use strict';

// Invoked from console-test.cjs against real PostgreSQL, Prisma and Sharp.
// Exercises compiled CommercialRc5Routes and CommercialMediaRoutes (positive,
// negative 403/404/409, authorization, byte purge, pairing revocation, and
// persisted RC5 rows surviving restore.sh's 134-table pg_dump/pg_restore).
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const sharp = require('sharp');

function loadRoute(file, sessionModule) {
  const fileName = path.resolve(__dirname, '../../apps/backend/src/api/routes/' + file);
  const { outputText, diagnostics } = ts.transpileModule(fs.readFileSync(fileName, 'utf8'), {
    fileName,
    reportDiagnostics: true,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      experimentalDecorators: true,
      esModuleInterop: true,
    },
  });
  assert.deepEqual(diagnostics, []);
  const decorator = () => () => {};
  const nestCommon = require('@nestjs/common');
  const modules = new Map([
    ['./commercial-session', sessionModule],
    ['zod', require('zod')],
    ['node:crypto', require('node:crypto')],
    ['sharp', sharp],
    ['multer', { memoryStorage: () => ({}) }],
    ['@nestjs/platform-express', { FileInterceptor: decorator }],
    ['@nestjs/common', {
      ...nestCommon,
      BadRequestException: nestCommon.BadRequestException,
      ConflictException: nestCommon.ConflictException,
      ForbiddenException: nestCommon.ForbiddenException,
      HttpException: nestCommon.HttpException,
      NotFoundException: nestCommon.NotFoundException,
      StreamableFile: nestCommon.StreamableFile,
      Body: decorator, Controller: decorator, Delete: decorator, Get: decorator,
      Header: decorator, Headers: decorator, Param: decorator, Post: decorator,
      Query: decorator, UploadedFile: decorator, UseGuards: decorator, UseInterceptors: decorator,
    }],
    ['@postral/nestjs-libraries/user/org.from.request', { GetOrgFromRequest: decorator }],
    ['@postral/nestjs-libraries/user/user.from.request', { GetUserFromRequest: decorator }],
    ['@postral/nestjs-libraries/database/prisma/prisma.service', { PrismaService: class {} }],
  ]);
  const exported = {};
  vm.compileFunction(outputText, ['exports', 'require'], { filename: fileName })(
    exported,
    (name) => {
      assert(modules.has(name), 'Unexpected RC5 controller import: ' + name);
      return modules.get(name);
    },
  );
  return exported;
}

module.exports = async function rc5ControllerChecks(db, org, owner, outsider, spaceId, rejected) {
  process.env.POSTRAL_CLOUD_PREVIEW = '1';
  const sessionFile = path.resolve(__dirname, '../../apps/backend/src/api/routes/commercial-session.ts');
  const { outputText: sessionJs } = ts.transpileModule(fs.readFileSync(sessionFile, 'utf8'), {
    fileName: sessionFile,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  });
  const sessionModule = {};
  vm.compileFunction(sessionJs, ['exports', 'require'], { filename: sessionFile })(sessionModule, require);

  const { CommercialRc5Routes } = loadRoute('commercial-rc5.routes.ts', sessionModule);
  const { CommercialMediaRoutes } = loadRoute('commercial-media.routes.ts', sessionModule);
  const rc5 = new CommercialRc5Routes(db);
  const media = new CommercialMediaRoutes(db);

  const op = { id: 'rc5-ctrl-op' };

  await db.$executeRaw`
    INSERT INTO public."User"(id,email,"providerName",timezone,"updatedAt","isSuperAdmin",activated)
    VALUES(${op.id},'rc5-ctrl-op@example.invalid','LOCAL',0,now(),true,true)
    ON CONFLICT (id) DO UPDATE SET "isSuperAdmin"=true, activated=true, "deletedAt"=NULL`;

  // 1. DELTA-GRANT & CP-18-05 (operator-only grant on org 'a' + 403/409 negatives + revenue summary, persisted for restore.sh)
  const grantTarget = 'a';
  const grantEnds = new Date(Date.now() + 60 * 86400_000).toISOString();
  await rejected(403, () => rc5.grantSubscription(owner, 'grant-subscription', {
    targetOrg: grantTarget, plan: 'business', endsAt: grantEnds, reason: 'Unauthorized attempt',
  }));
  await rejected(403, () => rc5.grantSubscription(op, 'wrong-action', {
    targetOrg: grantTarget, plan: 'business', endsAt: grantEnds, reason: 'Wrong action header',
  }));
  await rejected(409, () => rc5.grantSubscription(op, 'grant-subscription', {
    targetOrg: 'no-such-contract-org', plan: 'business', endsAt: grantEnds, reason: 'Missing contract org',
  }));
  await rejected(403, () => rc5.operatorRevenue(owner));
  const granted = await rc5.grantSubscription(op, 'grant-subscription', {
    targetOrg: grantTarget, plan: 'business', endsAt: grantEnds, reason: 'RC5 controller qualification grant',
  });
  assert.match(granted.grantId, /^[0-9a-f-]{36}$/);
  const rev = await rc5.operatorRevenue(op);
  assert(rev.grantedActive >= 1, 'Expected grantedActive >= 1');

  // 2. DELTA-CANCEL (SUPERADMIN owner check, wrong org 409, persisted for restore.sh)
  await rejected(403, () => rc5.cancellationFeedback(org, outsider, 'cancellation-feedback', {
    expectedOrg: org.id, reason: 'price', detail: 'Outsider attempt', retentionOfferShown: false, retentionOfferAccepted: false,
  }));
  await rejected(403, () => rc5.cancellationFeedback(org, owner, 'wrong-action', {
    expectedOrg: org.id, reason: 'price', detail: 'Wrong header', retentionOfferShown: false, retentionOfferAccepted: false,
  }));
  await rejected(409, () => rc5.cancellationFeedback(org, owner, 'cancellation-feedback', {
    expectedOrg: 'other-org', reason: 'price', detail: 'Stale org', retentionOfferShown: false, retentionOfferAccepted: false,
  }));
  const fb = await rc5.cancellationFeedback(org, owner, 'cancellation-feedback', {
    expectedOrg: org.id, reason: 'missing_feature', detail: 'Controller qualification record',
    retentionOfferShown: true, retentionOfferAccepted: false,
  });
  assert.match(fb.id, /^[0-9a-f-]{36}$/);

  // 3. CP-05-X06 & CP-05-X07 (pairing, single local scheduler authority 409, revocation & re-pair, persisted for restore.sh)
  await rejected(403, () => rc5.createPairing(org, outsider, 'client-pairing', {
    expectedOrg: org.id, deviceLabel: 'Outsider Device', platform: 'desktop', schedulerAuthority: 'local',
  }));
  const p1 = await rc5.createPairing(org, owner, 'client-pairing', {
    expectedOrg: org.id, deviceLabel: 'Primary Studio', platform: 'desktop', schedulerAuthority: 'local',
  });
  assert(p1.token.startsWith('prl_') && p1.schedulerAuthority === 'local');
  const expectedDigest = createHash('sha256').update(p1.token).digest();
  const [storedP1] = await db.$queryRaw`
    SELECT token_digest AS digest, revoked_at FROM postral.client_pairing WHERE id=${p1.id}::uuid`;
  assert(Buffer.from(storedP1.digest).equals(expectedDigest));
  assert.equal(storedP1.revoked_at, null);

  // Competing local scheduler authority must fail with 409 Conflict (unique_violation)
  await rejected(409, () => rc5.createPairing(org, owner, 'client-pairing', {
    expectedOrg: org.id, deviceLabel: 'Second Local Host', platform: 'desktop', schedulerAuthority: 'local',
  }));

  // Outsider cannot revoke; owner revokes once; repeat revoke returns 404; replacement local pairing succeeds
  await rejected(404, () => rc5.revokePairing(org, outsider, 'revoke-pairing', {
    expectedOrg: org.id, pairingId: p1.id,
  }));
  const revoked = await rc5.revokePairing(org, owner, 'revoke-pairing', {
    expectedOrg: org.id, pairingId: p1.id,
  });
  assert.deepEqual(revoked, { revoked: true });
  await rejected(404, () => rc5.revokePairing(org, owner, 'revoke-pairing', {
    expectedOrg: org.id, pairingId: p1.id,
  }));
  const p2 = await rc5.createPairing(org, owner, 'client-pairing', {
    expectedOrg: org.id, deviceLabel: 'Replacement Host', platform: 'desktop', schedulerAuthority: 'local',
  });
  assert(p2.id !== p1.id && p2.schedulerAuthority === 'local');

  // 4. DELTA-ERASE + Media folders + real Sharp cropping (positive + 403/409/404 negative checks)
  const pngBuf = await sharp({
    create: { width: 32, height: 24, channels: 3, background: '#113536' },
  }).png().toBuffer();
  const uploaded = await media.upload(org, owner, 'media', { expectedOrg: org.id, spaceId }, {
    buffer: pngBuf, size: pngBuf.length, mimetype: 'image/png', originalname: 'rc5-banner.png',
  });
  assert.match(uploaded.id, /^[0-9a-f-]{36}$/);

  const folder = await media.createFolder(org, owner, 'media-folder', {
    expectedOrg: org.id, spaceId, name: 'RC5 Assets',
  });
  assert.match(folder.id, /^[0-9a-f-]{36}$/);

  const cropped = await media.crop(org, owner, uploaded.id, 'media-crop', {
    expectedOrg: org.id, spaceId, preset: 'square_1x1',
  });
  assert.equal(cropped.width, 1080);
  assert.equal(cropped.height, 1080);
  assert.match(cropped.digest, /^[0-9a-f]{64}$/);

  await rejected(403, () => media.remove(org, owner, uploaded.id, 'wrong-action', spaceId));
  await rejected(403, () => media.remove(org, outsider, uploaded.id, 'media-delete', spaceId));

  // Bind media to an active contribution -> DELETE must fail with 409 Conflict
  const [wm] = await db.$queryRaw`
    SELECT digest FROM postral.workspace_media WHERE org=${org.id} AND space=${spaceId}::uuid AND media=${uploaded.id}`;
  const [inv] = await db.$queryRaw`
    INSERT INTO postral.workspace_invite(org,space,issuer,recipient,label,revoked)
    VALUES(${org.id},${spaceId}::uuid,${owner.id},${outsider.id},'RC5 Media Lock',clock_timestamp())
    RETURNING id::text AS id`;
  await db.$executeRaw`
    INSERT INTO postral.contribution(org,space,invite,media,digest)
    VALUES(${org.id},${spaceId}::uuid,${inv.id}::uuid,${uploaded.id},${wm.digest})`;
  await rejected(409, () => media.remove(org, owner, uploaded.id, 'media-delete', spaceId));

  // Release contribution lock and purge media completely (DELTA-ERASE)
  await db.$executeRaw`DELETE FROM postral.contribution WHERE invite=${inv.id}::uuid`;
  await db.$executeRaw`DELETE FROM postral.workspace_invite WHERE id=${inv.id}::uuid`;
  const purged = await media.remove(org, owner, uploaded.id, 'media-delete', spaceId);
  assert.deepEqual(purged, { id: uploaded.id, purged: true });
  await rejected(404, () => media.bytes(org, owner, uploaded.id));

  const [rem] = await db.$queryRaw`
    SELECT
      (SELECT count(*)::int FROM public."Media" WHERE id=${uploaded.id}) AS m,
      (SELECT count(*)::int FROM postral.workspace_media WHERE media=${uploaded.id}) AS wm,
      (SELECT count(*)::int FROM postral.media_derivative WHERE media=${uploaded.id}) AS md`;
  assert.deepEqual(rem, { m: 0, wm: 0, md: 0 });
  console.log('PASS RC5 controllers (CommercialRc5Routes + CommercialMediaRoutes): DELTA-GRANT, DELTA-CANCEL, CP-05-X06/X07 pairing+revocation, DELTA-ERASE+409+sharp crop');
};
