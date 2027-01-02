'use strict';

// Invoked from test.sh in the checked disposable PostgreSQL cluster only.
// Test the controller's actual methods and tagged queries. Authentication,
// decorator argument binding and the browser require separate HTTP tests.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { PrismaClient } = require('@prisma/client');
const catalog = require('../../libraries/helpers/src/commercial/catalog.json');

const lab = process.cwd();
assert.match(lab, /^\/dev\/shm\/cloud-contract\.[a-zA-Z0-9]{8}$/);
assert.equal(process.env.PGHOST, lab);
assert.equal(process.env.PGPORT, '59652');
assert.equal(process.env.DATABASE_URL, undefined);
assert(fs.statSync('.s.PGSQL.59652').isSocket());

function compileRoute(file) {
  const fileName = path.resolve(__dirname, '../../apps/backend/src/api/routes/' + file);
  const { outputText, diagnostics } = ts.transpileModule(fs.readFileSync(fileName, 'utf8'), {
    fileName, reportDiagnostics: true,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      experimentalDecorators: true,
      esModuleInterop: true,
    },
  });
  assert.deepEqual(diagnostics, []);
  return vm.compileFunction(outputText, ['exports', 'require', 'fetch'], { filename: fileName });
}

const sessionModule = {};
compileRoute('commercial-session.ts')(sessionModule);

function controllerClass(name='commercial', transport) {
  const decorator = () => () => {};
  const modules = new Map([
    ['./commercial-session', sessionModule],
    ['@postral/helpers/subdomain/subdomain.management', {getCookieUrlFromDomain:()=> 'localhost'}],
    ['bcrypt', require('bcrypt')],
    ['zod', require('zod')],
    ['node:crypto', require('node:crypto')],
    ['@postral/helpers/commercial/delivery', { mastodonEnabled: () => false }],
    ['@nestjs/common', {
      ...require('@nestjs/common/exceptions/http.exception'),
      ...require('@nestjs/common/exceptions/service-unavailable.exception'),
      ...require('@nestjs/common/exceptions/bad-request.exception'),
      ...require('@nestjs/common/exceptions/conflict.exception'),
      ...require('@nestjs/common/exceptions/forbidden.exception'),
      ...require('@nestjs/common/exceptions/not-found.exception'),
      StreamableFile: require('@nestjs/common').StreamableFile,
      Body: decorator, Controller: decorator, Get: decorator,
      Header: decorator, Headers: decorator, Post: decorator, Res: decorator, UseGuards: decorator,
    }],
    ['@postral/nestjs-libraries/user/org.from.request', { GetOrgFromRequest: decorator }],
    ['@postral/nestjs-libraries/user/user.from.request', { GetUserFromRequest: decorator }],
    ['@postral/helpers/commercial/catalog.json', catalog],
  ]);
  const exported = {};
  compileRoute(name + '.routes.ts')(exported, (name) => {
    assert(modules.has(name), 'Unexpected controller import ' + name);
    return modules.get(name);
  }, transport);
  if (name === 'commercial-billing') return exported.CommercialBillingRoutes;
  return name === 'commercial' ? exported.CommercialRoutes : exported.StudioRoutes;
}

async function rejected(status, operation) {
  await assert.rejects(operation, (error) => {
    assert.equal(error.getStatus?.(), status, error.stack);
    return true;
  });
}

async function studioChecks(db,org,owner,member,spaceId) {
  let calls = 0;
  let mode = 'valid';
  const handler = controllerClass('studio', async (url, init) => {
    calls++;
    assert.equal(url, 'http://127.0.0.1:11434/api/chat');
    assert.equal(init.redirect, 'error');
    const payload = JSON.parse(init.body);
    assert.equal(payload.model, 'fixture:v1');
    assert.equal(payload.stream, false);
    assert.deepEqual(JSON.parse(payload.messages[1].content), {text:'نص',voice:'',platform:'test'});
    assert.doesNotMatch(init.body,/console-|expectedOrg|requestId/);
    if (mode === 'timeout') throw Error('discard this error');
    if (mode === 'oversize') return new Response('x'.repeat(65537));
    if (mode === 'partial') return Response.json({done:false,message:{role:'assistant',content:'incomplete'}});
    return Response.json({done:true,message:{role:'assistant',content:'مراجعة'}});
  });
  const api = new handler(db);
  const uuid = require('node:crypto').randomUUID;
  const base = {expectedOrg:org.id,spaceId,requestId:uuid(),task:'rewrite',
                text:'نص',voice:'',platform:'test',consent:true,language:'ar'};
  const invoke = (changes={},actor=owner) => () => api.draft(org,actor,'draft',{...base,...changes});
  assert.deepEqual(await api.configuration(org,owner),{available:false,model:null});
  await rejected(503,invoke());
  process.env.POSTRAL_STUDIO_MODEL='remote:cloud';
  process.env.POSTRAL_STUDIO_OFFLINE='1';
  await rejected(503,invoke());
  process.env.POSTRAL_STUDIO_MODEL='fixture:v1';
  assert.deepEqual(await api.configuration(org,owner),{available:true,model:'fixture:v1'});
  for (const bad of [{consent:false},{text:' '},{task:'publish'},{endpoint:'elsewhere'}])
    await rejected(400,invoke(bad));
  await rejected(409,invoke({expectedOrg:'other'}));
  await rejected(403,invoke({},member));
  await rejected(403,invoke({spaceId:uuid()}));
  assert.equal(calls,0);
  assert.deepEqual(await invoke()(),{draft:'مراجعة',remaining:4});
  await rejected(409,invoke());
  for (mode of ['timeout','oversize','partial']) await rejected(503,invoke({requestId:uuid()}));
  mode='valid';
  const settled=await Promise.allSettled([invoke({requestId:uuid()})(),invoke({requestId:uuid()})()]);
  assert.equal(settled.filter(r=>r.status==='fulfilled' && r.value.remaining===0).length,1);
  assert.equal(settled.filter(r=>r.status==='rejected' && r.reason.getStatus()===429).length,1);
  assert.equal(calls,5);
  const [row]=await db.$queryRaw`SELECT count(completed_at)::int AS ok,count(failed_at)::int AS failed
    FROM postral.draft_attempt WHERE org=${org.id}`;
  assert.deepEqual(row,{ok:2,failed:3});
  assert.equal(await db.post.count({where:{organizationId:org.id}}),0);
  console.log('PASS Studio controller + Prisma · synthetic model only, consent, owner, duplicate, failure metering, final slot race and zero posts');
}

async function run(db) {
  const [server] = await db.$queryRaw`
    SELECT current_database() AS db, current_setting('data_directory') AS dir,
           inet_server_addr() IS NULL AS local`;
  assert.deepEqual(server, { db: 'postgres', dir: lab + '/db', local: true });

  const CommercialRoutes = controllerClass();
  const routes = new CommercialRoutes(db);
  const org = { id: 'console-org' };
  const other = { id: 'console-other' };
  const owner = { id: 'console-owner' };
  const member = { id: 'console-member' };
  const operator = { id: 'console-operator' };
  const title = 'منصة · Studio';
  const start = () => routes.trial(org, owner, 'trial', '  ' + title + '  ', org.id);
  const inspections = () => db.$queryRaw`
    SELECT org, actor, target FROM postral.audit WHERE action='inspect-operations' ORDER BY id`;

  await db.organization.createMany({
    data: [{ ...org, name: 'Primary' }, { ...other, name: 'Other' }],
  });
  await db.user.createMany({
    data: [owner, member, operator].map(({ id }) => ({
      id, email: id + '@example.invalid', providerName: 'LOCAL', timezone: 0,
      activated: true, isSuperAdmin: id === operator.id,
    })),
  });
  await db.userOrganization.createMany({
    data: [
      { organizationId: org.id, userId: owner.id, role: 'SUPERADMIN' },
      { organizationId: org.id, userId: member.id, role: 'USER' },
      { organizationId: other.id, userId: owner.id, role: 'SUPERADMIN' },
    ],
  });

  delete process.env.POSTRAL_CLOUD_PREVIEW;
  await rejected(404, () => routes.overview(org, owner));
  await rejected(404, start);
  await rejected(404, () => routes.operations(operator));
  process.env.POSTRAL_CLOUD_PREVIEW = '0';
  await rejected(404, start);
  process.env.POSTRAL_CLOUD_PREVIEW = '1';
  const profile = require('./profile-test.cjs')(db,org,owner);
  await profile(false);
  const original = await routes.preferences(org,member);
  const fromOwner = await routes.preferences(other,owner);
  const save = data => routes.savePreferences(org,member,'preferences',data);
  const change = {...original,expectedOrg:org.id,name:'New editor',bio:'وصف',success:false};
  await rejected(403,()=>routes.preferences(other,member));
  await rejected(403,()=>routes.savePreferences(org,member,'other',change));
  await rejected(409,()=>save({...change,revision:fromOwner.revision}));
  await rejected(409,()=>save({...change,expectedOrg:other.id}));
  for (const invalid of [{name:'  '},{bio:'<b>'},{bio:'x'.repeat(501)},{success:1},{email:'no@example.invalid'}]) {
    await rejected(400,()=>save({...change,...invalid}));
  }
  const attempts=await Promise.allSettled([save(change),save({...change,name:'Different editor'})]);
  const [winner]=attempts.filter(x=>x.status==='fulfilled');
  const [conflict]=attempts.filter(x=>x.status==='rejected');
  assert.equal(conflict.reason.getStatus(),409);
  assert.notEqual(winner.value.revision,original.revision);
  assert.equal(winner.value.success,false);
  assert.equal(winner.value.bio,change.bio);
  assert.deepEqual(await routes.preferences(org,member),winner.value);
  assert.deepEqual(await routes.preferences(org,owner),fromOwner);
  const audits=()=>db.$queryRaw`SELECT target FROM postral.audit WHERE org='platform'
    AND actor=${member.id} AND action='preferences-updated'`;
  assert.deepEqual(await audits(),[{target:null}]);
  await rejected(403, () => routes.overview(other, member));
  await rejected(403, () => routes.trial(org, member, 'trial', title, org.id));
  await rejected(403, () => routes.trial(org, owner, 'wrong', title, org.id));
  await rejected(409, () => routes.trial(org, owner, 'trial', title));
  // The same owner belongs to both orgs. A stale tab may enroll neither.
  await rejected(409, () => routes.trial(org, owner, 'trial', title, other.id));
  for (const name of [' ', 'a'.repeat(81), null]) {
    await rejected(400, () => routes.trial(org, owner, 'trial', name, org.id));
  }
  assert.equal((await routes.overview(org, owner)).contract, null);
  assert.equal((await routes.overview(other, owner)).contract, null);
  await db.organization.update({ where: other, data: { paymentId: 'synthetic-legacy' } });
  await rejected(409, () => routes.trial(other, owner, 'trial', title, other.id));
  console.log('PASS Cloud controller + Prisma · preview gate, member permissions, stale organization and legacy billing refusal');

  const [created, replay] = await Promise.all([start(), start()]);
  await profile(true);
  assert.deepEqual(replay, created);
  assert.match(created.spaceId, /^[a-f0-9-]{36}$/);
  const overview = await routes.overview(org, owner);
  await studioChecks(db,org,owner,member,created.spaceId);
  await require('./team-test.cjs')(db,routes,org,other,owner,member,created.spaceId,rejected);
  const Billing = controllerClass('commercial-billing');
  const billing = new Billing(db);
  await rejected(403, () => billing.subscription(org, member));
  const subscriptionDetail = await billing.subscription(org,owner);
  assert.equal(subscriptionDetail.orgId, org.id);
  assert.equal(subscriptionDetail.contract.state,'trial');
  assert.equal(subscriptionDetail.quota.channels.limit, catalog.plans[catalog.trialPlan].limits.channels);
  assert.deepEqual(subscriptionDetail.reconciliation,{status:'ok',issues:[]});
  assert.equal(subscriptionDetail.history.length,1);
  const requestQuote = {expectedOrg:org.id,version:catalog.version,plan:'professional',cycle:'monthly'};
  const quote = (actor=owner,input=requestQuote)=>billing.planQuote(org,actor,'plan-quote',input);
  await rejected(403,()=>quote(member));
  await rejected(403,()=>billing.planQuote(org,owner,'unrelated',requestQuote));
  await rejected(400,()=>quote(owner,{...requestQuote,amountCents:1}));
  await rejected(409,()=>quote(owner,{...requestQuote,version:'stale-catalog'}));
  const promo={...requestQuote,offerCode:'PREVIEW-33'};
  const offer={version:promo.version,cycle:promo.cycle,plan:promo.plan,percent:33,code:promo.offerCode,
    starts:'2020-01-01T00:00:00Z',ends:'2099-01-01T00:00:00Z'};
  const previous=process.env.POSTRAL_PREVIEW_OFFER;
  try{
    delete process.env.POSTRAL_PREVIEW_OFFER;
    await rejected(400,()=>quote(owner,promo));
    for(const bad of [{version:'stale'},{plan:'agency'},{percent:100},{percent:0.5},{code:'UNKNOWN'},
      {starts:'2098-01-01T00:00:00Z'},{ends:'2021-01-01T00:00:00Z'},{extra:true}]){
      process.env.POSTRAL_PREVIEW_OFFER=JSON.stringify({...offer,...bad});
      await rejected(400,()=>quote(owner,promo));
    }
    process.env.POSTRAL_PREVIEW_OFFER=JSON.stringify(offer);
    await rejected(403,()=>quote(member,promo));
    await rejected(400,()=>quote(owner,{...promo,discountCents:1}));
    const result=await quote(owner,promo);
    assert.equal(result.discountCents,Math.floor(catalog.plans.professional.monthlyCents*33/100));
    assert.equal(result.firstPeriodCents,result.amountCents-result.discountCents);
    assert.equal(result.checkoutEnabled,false);
  } finally {
    if(previous===undefined)delete process.env.POSTRAL_PREVIEW_OFFER;
    else process.env.POSTRAL_PREVIEW_OFFER=previous;
  }
  for(const plan of ['creator','professional','business','agency']){
    const proposal=await quote(owner,{...requestQuote,plan});
    const tier=catalog.plans[plan];
    assert.equal(proposal.amountCents,tier.monthlyCents);
    assert.equal(proposal.resources.storageBytes.limit,tier.limits.storageGiB*1073741824);
    assert.equal(proposal.resources.channels.used,subscriptionDetail.quota.channels.used);
    assert.equal(proposal.checkoutEnabled,false);
  }
  assert.deepEqual(await billing.subscription(org,owner),subscriptionDetail);
  console.log('PASS plan quotes, four monthly plans, owner isolation, price tampering and unchanged subscription');
  console.log('PASS billing controller + Prisma · owner trial summary, quota and member denial');
  await require('./review-test.cjs')(db,routes,org,owner,member,created.spaceId);
  await require('./schedule-test.cjs')(db,routes,org,owner,member,created.spaceId);
  await require('./delivery-test.cjs')(db,routes,org,owner,member,created.spaceId);
  assert.equal(overview.orgId, org.id);
  assert.equal(overview.role, 'SUPERADMIN');
  assert.equal(overview.contract.plan, catalog.trialPlan);
  assert.equal(overview.contract.state, 'trial');
  assert.equal(overview.contract.version, catalog.version);
  assert.equal(overview.contract.ends, overview.contract.trialEnd);
  await db.$transaction(async (session) => {
    const view = new CommercialRoutes(session);
    await session.$executeRaw`UPDATE postral.contract SET ends=starts WHERE org='console-org'`;
    assert.equal((await view.overview(org,owner)).contract.state,'expired');
    await session.$executeRaw`UPDATE postral.contract SET state='cancelled' WHERE org='console-org'`;
    assert.equal((await view.overview(org,owner)).contract.state,'cancelled');
    await session.$executeRaw`UPDATE postral.contract SET state='trial',ends=trial_end WHERE org='console-org'`;
  });
  const limits = catalog.plans[catalog.trialPlan].limits;
  assert.equal(overview.contract.channels, limits.channels);
  assert.equal(overview.contract.scheduled, limits.scheduled);
  assert.deepEqual(overview.spaces, [{ id: created.spaceId, role: 'owner', name: title, brands: 1 }]);
  assert.deepEqual(overview.history.map((item) => item.kind), ['trial']);
  assert.deepEqual(await db.$queryRaw`
    SELECT actor, target FROM postral.audit WHERE action='trial' AND org='console-org'`,
    [{ actor: owner.id, target: created.spaceId }]);
  await db.user.update({ where: owner, data: { activated: false } });
  await rejected(403, start);
  await rejected(403, () => routes.overview(org, owner));
  await db.user.update({ where: owner, data: { activated: true } });
  await db.userOrganization.updateMany({where:{organizationId:org.id,userId:owner.id},data:{disabled:true}});
  await rejected(403, start);
  await rejected(403, () => billing.subscription(org, owner));
  await rejected(403, () => quote());
  await db.userOrganization.updateMany({where:{organizationId:org.id,userId:owner.id},data:{disabled:false}});
  await rejected(403, () => routes.trial(org,{id:'outside-user'},'trial',title,org.id));
  assert.deepEqual(await start(),created);
  const scoped = await routes.overview(org, member);
  assert.equal(scoped.role, 'USER');
  assert.deepEqual(scoped.spaces, []);
  assert.deepEqual(scoped.history, []);
  assert.equal((await routes.overview(other, owner)).contract, null);
  await db.userOrganization.updateMany({
    where: { organizationId: org.id, userId: member.id }, data: { disabled: true },
  });
  await rejected(403, () => routes.overview(org, member));
  await rejected(403,()=>routes.preferences(org,member));
  await rejected(403,()=>save({...change,revision:winner.value.revision}));
  assert.deepEqual(await audits(),[{target:null}]);
  console.log('PASS profile and email preferences, two conflicting writes, independent owner and suspended member refusal');
  console.log('PASS Cloud controller + Prisma · concurrent trial replay, owner workspace and history, member revocation');

  const channel = { id: 'console-channel', internalId: 'local', organizationId: org.id,
    name: 'Synthetic', providerIdentifier: 'demo', type: 'social', token: 'fixture-only-token' };
  await db.integration.create({ data: channel });
  const post = { organizationId: org.id, integrationId: channel.id, publishDate: new Date(),
    content: 'fixture-only-content', group: 'fixture' };
  await db.post.createMany({ data: [
    { ...post, id: 'root-draft', state: 'DRAFT' },
    { ...post, id: 'failed', state: 'ERROR' },
    { ...post, id: 'deleted', state: 'ERROR', deletedAt: new Date() },
  ] });
  const summary = await routes.overview(org, owner);
  assert.equal(summary.channels, 1);
  assert.deepEqual(summary.posts, { DRAFT: 1, ERROR: 1 });
  assert.doesNotMatch(JSON.stringify(summary), /fixture-only/);

  await rejected(403, () => routes.operations({ ...owner, isSuperAdmin: true }));
  await rejected(403, () => routes.operations(member));
  assert.deepEqual(await inspections(), []);
  const rollback=new Error('end subscription check');
  await assert.rejects(db.$transaction(async tx=>{
    const probe=new CommercialRoutes(tx);
    await tx.$executeRaw`UPDATE postral.contract SET state='active',ends=now()+interval '24 hours'
      WHERE org=${org.id}`;
    const active=await probe.operations(operator);
    // Scope the counters to elapsed reservations, including failures and unfinished work.
    await tx.$executeRaw`INSERT INTO postral.draft_attempt(org,actor,space,request_id,reserved_at,completed_at,failed_at)
      SELECT ${org.id},${owner.id},gen_random_uuid(),gen_random_uuid(),now()-age,done,failed
      FROM (VALUES (interval '25 hours',now(),NULL::timestamptz),
        (interval '2 hours',now(),NULL),(interval '1 hour',NULL,now()),
        (interval '2 minutes',NULL,NULL),(interval '-1 hour',NULL,NULL)) v(age,done,failed)`;
    const measured=await probe.operations(operator);
    assert.deepEqual(measured.usage.studio,{
      attempts:active.usage.studio.attempts+3,completed:active.usage.studio.completed+1,
      failed:active.usage.studio.failed+1,
    });
    await tx.$executeRaw`UPDATE postral.contract SET state='cancelled' WHERE org=${org.id}`;
    const cancelled=await probe.operations(operator);
    assert.equal(active.expiring,cancelled.expiring+1);
    assert.equal(active.subscriptions.active,cancelled.subscriptions.active+1);
    assert.equal(cancelled.subscriptions.cancelled,active.subscriptions.cancelled+1);
    await tx.$executeRaw`UPDATE postral.contract SET state='grace',ends=starts WHERE org=${org.id}`;
    const expired=await probe.operations(operator);
    assert.equal(expired.subscriptions.expired,active.subscriptions.expired+1);
    assert.equal(expired.grace,active.grace);
    assert.equal(expired.expiring,cancelled.expiring);
    throw rollback;
  }),error=>error===rollback);
  console.log('PASS operator subscription totals exclude cancellation and expired grace from imminent expiry');
  const report = await routes.operations(operator);
  assert.equal(report.organizations, await db.organization.count({ where: { deletedAt: null } }));
  assert.equal(report.trials, 1);
  assert.equal(report.failed, 1);
  assert.equal(report.overdue, 0);
  assert.deepEqual(report.recentFailures.map((day) => day.total), [1]);
  assert.match(report.recentFailures[0].date, /^\d{4}-\d{2}-\d{2}$/);
  assert.doesNotMatch(JSON.stringify(report), /fixture-only|console-|example\.invalid/);
  await db.user.update({ where: operator, data: { activated: false } });
  await rejected(403, () => routes.operations(operator));
  await db.user.update({ where: operator, data: { isSuperAdmin: false, activated: true } });
  await rejected(403, () => routes.operations(operator));
  await db.$disconnect();
  await db.$connect();
  assert.deepEqual(await inspections(), [{ org: 'platform', actor: operator.id, target: null }]);
  console.log('PASS platform usage, Studio reservation window, revoked access and durable operator inspection');
  await require('./documents-test.cjs')(db,billing,org,owner,member,rejected);
  await require('./campaign-test.cjs')(db,routes,controllerClass,rejected);
  await require('./writing-test.cjs')(db,routes,controllerClass,rejected);
  await require('./rc5-controller-test.cjs')(db,org,owner,member,created.spaceId,rejected);
  console.log('PASS Cloud controller + Prisma · counts, redaction, operator grant, single audit record and revocation');
}

const db = new PrismaClient({
  datasourceUrl: 'postgresql://' + encodeURIComponent(os.userInfo().username)
    + '@localhost:59652/postgres?host=' + encodeURIComponent(lab),
});
run(db).catch((error) => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => db.$disconnect());
