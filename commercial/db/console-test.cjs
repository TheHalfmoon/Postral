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

function controllerClass() {
  const fileName = path.resolve(__dirname, '../../apps/backend/src/api/routes/commercial.routes.ts');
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
  const decorator = () => () => {};
  const modules = new Map([
    ['@nestjs/common', {
      ...require('@nestjs/common/exceptions/bad-request.exception'),
      ...require('@nestjs/common/exceptions/conflict.exception'),
      ...require('@nestjs/common/exceptions/forbidden.exception'),
      ...require('@nestjs/common/exceptions/not-found.exception'),
      Body: decorator, Controller: decorator, Get: decorator,
      Header: decorator, Headers: decorator, Post: decorator,
    }],
    ['@postral/nestjs-libraries/user/org.from.request', { GetOrgFromRequest: decorator }],
    ['@postral/nestjs-libraries/user/user.from.request', { GetUserFromRequest: decorator }],
    ['@postral/helpers/commercial/catalog.json', catalog],
  ]);
  const exported = {};
  vm.compileFunction(outputText, ['exports', 'require'], { filename: fileName })(exported, (name) => {
    assert(modules.has(name), 'Unexpected controller import ' + name);
    return modules.get(name);
  });
  return exported.CommercialRoutes;
}

async function rejected(status, operation) {
  await assert.rejects(operation, (error) => {
    assert.equal(error.getStatus?.(), status, error.stack);
    return true;
  });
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
  assert.deepEqual(replay, created);
  assert.match(created.spaceId, /^[a-f0-9-]{36}$/);
  const overview = await routes.overview(org, owner);
  assert.equal(overview.orgId, org.id);
  assert.equal(overview.role, 'SUPERADMIN');
  assert.equal(overview.contract.plan, catalog.trialPlan);
  assert.equal(overview.contract.state, 'trial');
  assert.equal(overview.contract.version, catalog.version);
  assert.equal(overview.contract.ends, overview.contract.trialEnd);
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
  const scoped = await routes.overview(org, member);
  assert.equal(scoped.role, 'USER');
  assert.deepEqual(scoped.spaces, []);
  assert.deepEqual(scoped.history, []);
  assert.equal((await routes.overview(other, owner)).contract, null);
  await db.userOrganization.updateMany({
    where: { organizationId: org.id, userId: member.id }, data: { disabled: true },
  });
  await rejected(403, () => routes.overview(org, member));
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
  assert.deepEqual(await inspections(), [{ org: 'platform', actor: operator.id, target: null }]);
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
