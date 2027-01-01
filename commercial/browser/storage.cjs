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
    // The injected transports use memory or a fixed loopback HTTP listener.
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

// Invoked only by the isolated Chromium supervisor. The browser has no
// transport override. Only this short-lived reader sees the fixture sender.
async function collect(prefix) {
  assert.equal(process.ppid,1);
  assert.equal(process.geteuid(),process.getuid());
  assert.notEqual(process.getuid(),0);
  assert.deepEqual(Object.keys(require('node:os').networkInterfaces()),['lo']);
  assert.match(prefix,/^800[0-3]$/);
  assert.equal(process.env.DATABASE_URL,'postgresql://cw02@127.0.0.1:5432/postral');
  assert.equal(process.env.POSTRAL_CLOUD_PREVIEW,'1');
  assert.equal(process.env.EXCLUDE_QUEUE,undefined);
  process.env.POSTRAL_MASTODON_DELIVERY='mastodon.social';
  const {refreshSnapshot}=load('apps/orchestrator/src/cloud-delivery.ts');
  const {PrismaClient}=require('@prisma/client');
  const db=new PrismaClient();
  const expected=new Map([[prefix+'11',0],[prefix+'21',17],[prefix+'214',null]]);
  const reads=[];
  const send=async request=>{
    const id=new URL(request.url).pathname.split('/').pop();
    reads.push([request.method,request.url,request.redirect,request.headers.has('authorization')]);
    const favorites=expected.get(id);
    assert.notEqual(favorites,undefined);
    if (favorites===null) return new Response(null,{status:404});
    return Response.json({id,account:{id:id.slice(0,5)},visibility:'public',
      favourites_count:favorites,reblogs_count:2,replies_count:null});
  };
  try {
    const results=[];
    for(let i=0;i<4;i++) results.push(await refreshSnapshot(db,send));
    assert.deepEqual(results.sort(),[false,false,true,true]);
    assert.deepEqual(reads.sort(),[...expected.keys()].map(id=>
      ['GET','https://mastodon.social/api/v1/statuses/'+id,'manual',false]).sort());
  } finally {await db.$disconnect();}
}

(process.argv[2]==='--isolated-snapshots' ? collect(process.argv[3]) : run()).catch(error => {
  const locations = error.stack?.split('\n')
    .filter(line => /(?:storage|media-test|contribution-test|receipt-test|closure-test|clients-test|legacy-media|schedule-test|delivery-test|trace-test|worker-test|provider-loopback|database)\.cjs:\d+:\d+/.test(line))
    .map(line => line.match(/[\w-]+\.cjs:\d+:\d+/)?.[0]);
  console.error(error.name, error.code || error.errorCode || error.getStatus?.(), error.meta?.code, locations);
  process.exitCode = 1;
});
