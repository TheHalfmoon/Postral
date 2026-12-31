'use strict';

// Run with the host's Node and Sharp binaries. The cluster and generated
// connection details are confined to database.cjs and its temporary child.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { compileFunction } = require('node:vm');
const ts = require('typescript');
const { database } = require('./database.cjs');
const { GUARDS_METADATA } = require('@nestjs/common/constants');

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
    if (name === '@postral/helpers/subdomain/subdomain.management') return {getCookieUrlFromDomain:()=> 'localhost'};
    if (name === './commercial-session') return sessionModule;
    if (name === '@postral/helpers/commercial/delivery') return load('libraries/helpers/src/commercial/delivery.ts');
    if (name === '../../../packages/provider-delivery/mastodon') return load('packages/provider-delivery/mastodon.ts');
    if (name === '@postral/helpers/commercial/catalog.json') {
      return require('../../libraries/helpers/src/commercial/catalog.json');
    }
    if (name === '@postral/nestjs-libraries/user/org.from.request' ||
        name === '@postral/nestjs-libraries/user/user.from.request') {
      return load(name.replace('@postral/nestjs-libraries/', 'libraries/nestjs-libraries/src/') + '.ts');
    }
    assert.ok(['bcrypt', '@nestjs/common', '@nestjs/platform-express', 'node:crypto', 'multer', 'sharp', 'zod'].includes(name));
    return require(name);
  });
  return out;
}

const sessionModule = load('apps/backend/src/api/routes/commercial-session.ts');

async function run() {
  const { CommercialRoutes } = load('apps/backend/src/api/routes/commercial.routes.ts');
  const { CommercialMediaRoutes } = load('apps/backend/src/api/routes/commercial-media.routes.ts');
  const { CommercialBillingRoutes } = load('apps/backend/src/api/routes/commercial-billing.routes.ts');
  const { StudioRoutes } = load('apps/backend/src/api/routes/studio.routes.ts');
  for (const controller of [CommercialRoutes, CommercialMediaRoutes, CommercialBillingRoutes, StudioRoutes]) {
    const guards = Reflect.getMetadata(GUARDS_METADATA, controller) || [];
    assert(guards.includes(sessionModule.directSession), controller.name + ' requires a direct session');
    const allowed = request => sessionModule.directSession.canActivate({
      switchToHttp: () => ({ getRequest: () => request }),
    });
    assert(allowed({headers:{}, cookies:{}}));
    assert(!allowed({headers:{impersonate:'selected'}, cookies:{impersonate:''}}));
    assert(!allowed({cookies:{impersonate:'selected'}, headers:{impersonate:''}}));
  }
  console.log('PASS direct-session guard on Cloud operations, media, billing and Studio');
  if (process.argv[2] === '--sessions-only') return;
  const { CloudDelivery, deliverNext, refreshSnapshot } = load('apps/orchestrator/src/cloud-delivery.ts');
  const { mastodonEnabled } = load('libraries/helpers/src/commercial/delivery.ts');
  const pg = await database();
  try {
    process.env.POSTRAL_CLOUD_PREVIEW = '1';
    for (const key of ['POSTRAL_MASTODON_DELIVERY','MASTODON_URL','EXCLUDE_QUEUE']) delete process.env[key];
    assert.equal(mastodonEnabled(),false);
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
    await require('../db/contribution-test.cjs')(db,routes,org,other,owner,member,spaceId);
    await pg.restart();
    await verify();
    await require('../db/schedule-test.cjs')(db, routes, org, owner, member, spaceId);
    // The only injected transport consumes Request objects in memory.
    // Force any accidental fallback to a network request to fail the run.
    let unexpected = 0;
    global.fetch = async () => { unexpected++; throw Error('No provider network'); };
    const mock = require('../db/worker-test.cjs');
    await require('../db/delivery-test.cjs')(db, routes, org, owner, member, spaceId,
      mock({CloudDelivery,db,routes,org,owner,member,deliverNext,refreshSnapshot,mastodonEnabled,pg,
        verifyMedia:restored=>verify(new CommercialMediaRoutes(restored)),
        controller:restored=>new CommercialRoutes(restored)}));
    await require('../db/receipt-test.cjs')(db,org);
    await require('../db/closure-test.cjs')(db,routes,images,pg);
    await require('../db/clients-test.cjs')(db,routes,images,owner);
    assert.equal(unexpected,0);
  } finally {
    await pg.stop();
  }
}

run().catch(error => {
  const locations = error.stack?.split('\n')
    .filter(line => /(?:storage|media-test|contribution-test|receipt-test|closure-test|clients-test|legacy-media|schedule-test|delivery-test|trace-test|worker-test|database)\.cjs:\d+:\d+/.test(line))
    .map(line => line.match(/[\w-]+\.cjs:\d+:\d+/)?.[0]);
  console.error(error.name, error.code || error.errorCode || error.getStatus?.(), error.meta?.code, locations);
  process.exitCode = 1;
});
