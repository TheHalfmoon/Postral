'use strict';

// Run with the host's Node and Sharp binaries. The cluster and generated
// connection details are confined to database.cjs and its temporary child.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { compileFunction } = require('node:vm');
const ts = require('typescript');
const { database } = require('./database.cjs');

// Load the actual decorators and route methods without starting app workers.
function load(file) {
  const fileName = resolve(__dirname, '../..', file);
  const { outputText, diagnostics } = ts.transpileModule(readFileSync(fileName, 'utf8'), {
    fileName, reportDiagnostics: true,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
      experimentalDecorators: true, esModuleInterop: true,
    },
  });
  assert.deepEqual(diagnostics, []);
  const out = {};
  compileFunction(outputText, ['exports', 'require'], { filename: fileName })(out, name => {
    if (name === '@postral/helpers/commercial/catalog.json') {
      return require('../../libraries/helpers/src/commercial/catalog.json');
    }
    if (name === '@postral/nestjs-libraries/user/org.from.request' ||
        name === '@postral/nestjs-libraries/user/user.from.request') {
      return load(name.replace('@postral/nestjs-libraries/', 'libraries/nestjs-libraries/src/') + '.ts');
    }
    assert.ok(['@nestjs/common', '@nestjs/platform-express', 'node:crypto', 'multer', 'sharp', 'zod'].includes(name));
    return require(name);
  });
  return out;
}

async function run() {
  const { CommercialRoutes } = load('apps/backend/src/api/routes/commercial.routes.ts');
  const { CommercialMediaRoutes } = load('apps/backend/src/api/routes/commercial-media.routes.ts');
  const pg = await database();
  try {
    process.env.POSTRAL_CLOUD_PREVIEW = '1';
    const { db } = pg;
    const routes = new CommercialRoutes(db);
    const images = new CommercialMediaRoutes(db);
    const org = { id: 'console-org' };
    const other = { id: 'console-other' };
    const owner = { id: 'console-owner' };
    const member = { id: 'console-member' };
    await db.organization.createMany({ data: [{ ...org, name: 'Primary' }, { ...other, name: 'Other' }] });
    await db.user.createMany({ data: [owner, member].map(({ id }) => ({
      id, email: id + '@example.invalid', providerName: 'LOCAL', timezone: 0, activated: true,
    })) });
    await db.userOrganization.createMany({ data: [
      { organizationId: org.id, userId: owner.id, role: 'SUPERADMIN' },
      { organizationId: other.id, userId: owner.id, role: 'SUPERADMIN' },
      { organizationId: org.id, userId: member.id, role: 'USER' },
    ] });
    const { spaceId } = await routes.trial(org, owner, 'trial', 'Storage lab', org.id);
    const verify = await require('../db/media-test.cjs')(db, images, org, owner, member, spaceId);
    await pg.restart();
    await verify();
    await require('../db/schedule-test.cjs')(db, routes, org, owner, member, spaceId);
  } finally {
    await pg.stop();
  }
}

run().catch(error => {
  const locations = error.stack?.split('\n')
    .filter(line => /(?:storage|media-test|schedule-test|database)\.cjs:\d+:\d+/.test(line))
    .map(line => line.match(/[\w-]+\.cjs:\d+:\d+/)?.[0]);
  console.error(error.name, error.code || error.errorCode || error.getStatus?.(), error.meta?.code, locations);
  process.exitCode = 1;
});
