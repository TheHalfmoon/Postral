// Called only by pg-roundtrip.sh, once before and once after PostgreSQL restart.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { runInNewContext } = require('node:vm');
const ts = require('typescript');
const { Prisma, PrismaClient, APPROVED_SUBMIT_FOR_ORDER } = require('@prisma/client');
const dayjs = require('dayjs');
dayjs.extend(require('dayjs/plugin/utc'));

const lab = process.cwd();
assert.match(lab, /^\/tmp\/postral-roundtrip\.[a-zA-Z0-9]{8}$/);
assert.equal(process.env.PGHOST, lab);
assert(fs.statSync('.s.PGSQL.59462').isSocket());
const phase = process.argv[2];
assert(['create', 'restart'].includes(phase));
const root = require('node:path').resolve(__dirname, '..');
const referenceTree = '6f77abbb596cc4581063bd4926987b94f358d8b0';
const base = 'libraries/nestjs-libraries/src/database/prisma/';
const paths = {
  schema: base + 'schema.prisma', prisma: base + 'prisma.service.ts',
  repository: base + 'posts/posts.repository.ts', service: base + 'posts/posts.service.ts',
  controller: 'apps/backend/src/api/routes/posts.controller.ts',
  codec: 'libraries/helpers/src/utils/posts.list.minify.ts',
};
const sha = text => createHash('sha256').update(text).digest('hex');
const files = {}, sources = {};
for (const [name, file] of Object.entries(paths)) {
  const reference = execFileSync('git', ['cat-file', 'blob', referenceTree + ':' + file],
    { cwd: root, encoding: 'utf8' });
  const current = fs.readFileSync(root + '/' + file, 'utf8').replace(/\r\n/g, '\n');
  assert.equal(sha(reference.replace(/(['"])@gitroom\//g, '$1@postral/')), sha(current),
    'Review changed source before running ' + file);
  files[name] = { reference, current };
  sources[file] = { reference: sha(reference), current: sha(current) };
}
assert.equal(sha(fs.readFileSync('schema.prisma')), sha(files.schema.reference));

// Keep executable bodies, including defaults. Exclude framework metadata, module
// initializers and unused services. Each side gets its own transpilation.
function typescript(source, bindings = {}) {
  const js = ts.transpileModule(source, { compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
  }}).outputText;
  const exports = {};
  runInNewContext(js, { exports, ...bindings }, { timeout: 3000 });
  return exports;
}
function select(side, key, name, methods, bindings) {
  const file = ts.createSourceFile(paths[key], files[key][side], ts.ScriptTarget.Latest, true);
  assert.equal(file.parseDiagnostics.length, 0);
  const cls = file.statements.find(s => ts.isClassDeclaration(s) && s.name.text === name);
  const body = methods ? methods.map(method => {
    const m = cls.members.find(m => ts.isMethodDeclaration(m) && m.name.text === method);
    assert(m.modifiers.some(x => x.kind === ts.SyntaxKind.AsyncKeyword));
    const params = m.parameters.map(p => p.name.getText() + (p.initializer ? ' = ' + p.initializer.getText() : ''));
    return 'async ' + method + '(' + params.join(',') + ') ' + m.body.getText();
  }) : cls.members.map(m => m.getText());
  return typescript('export class ' + name + ' {\n' + body.join('\n') + '\n}', bindings)[name];
}
const input = {
  text: 'Draft • مسودة 🗓️', date: '2030-02-01T08:15:00.000Z',
  window: { startDate: '2030-02-01T00:00:00.000Z', endDate: '2030-02-01T23:59:59.999Z' },
  adjacent: { startDate: '2030-02-02T00:00:00.000Z', endDate: '2030-02-02T23:59:59.999Z' },
};
const json = x => JSON.parse(JSON.stringify(x));
async function run(side) {
  const user = encodeURIComponent(os.userInfo().username);
  const db = new PrismaClient({ datasourceUrl:
    'postgresql://' + user + '@localhost:59462/' + side + '?host=' + encodeURIComponent(lab) });
  try {
    const [server] = await db.$queryRawUnsafe(
      "SELECT current_database() AS db, current_setting('server_version_num') AS version, " +
      "current_setting('data_directory') AS dir, inet_server_addr() IS NULL AS local");
    assert.equal(server.dir, lab + '/db');
    assert.equal(server.db, side);
    assert(server.local);
    const events = { workflowLists: 0, workflowStarts: 0, createdMetrics: 0 };
    const workflow = {
      list() { events.workflowLists++; return []; },
      get start() { events.workflowStarts++; throw Error('unexpected workflow'); },
    };
    const shared = { dayjs, uuidv4: require('uuid').v4 };
    const codec = typescript(files.codec[side]);
    const PrismaRepository = select(side, 'prisma', 'PrismaRepository');
    const PostsRepository = select(side, 'repository', 'PostsRepository', null,
      { ...shared, APPROVED_SUBMIT_FOR_ORDER });
    const repository = new PostsRepository(...Array.from({ length: 6 }, () => new PrismaRepository(db)));
    const Service = select(side, 'service', 'PostsService',
      ['createPost', 'detachStaleAnchors', 'startWorkflow', 'getPostsMinified'], {
        ...shared, minifyPosts: codec.minifyPosts,
        NotFoundException: require('@nestjs/common/exceptions/not-found.exception').NotFoundException,
        Sentry: { metrics: { count(name) { assert.equal(name, 'post_created'); events.createdMetrics++; } } },
      });
    const service = Object.assign(new Service(), {
      _postRepository: repository, _integrationManager: { getSocialIntegration: () => undefined },
      _temporalService: { client: { getRawClient: () => ({ workflow }) } },
    });
    const Controller = select(side, 'controller', 'PostsController', ['getPosts']);
    const controller = Object.assign(new Controller(), { _postsService: service });
    const save = async (org, content, id) => {
      const result = await service.createPost(org, {
        type: 'draft', date: input.date, tags: [], shortLink: false, posts: [{
          integration: { id: 'channel-A' }, settings: { __type: 'threads' },
          value: [{ content, id, image: [] }],
        }],
      }, 'WEB');
      assert.equal(result.length, 1);
      assert.equal(result[0].integration, 'channel-A');
      return result[0].postId;
    };
    const calendar = async (org, query) => {
      const payload = json(await controller.getPosts({ id: org }, query));
      assert(Array.isArray(payload.p));
      return json(codec.expandPosts(payload).posts);
    };
    const stateFile = side + '.json';
    let id, group;
    if (phase === 'create') {
      assert.equal(await db.post.count(), 0);
      for (const org of ['A', 'B']) {
        await db.organization.create({ data: { id: org, name: 'Fixture ' + org, users: {
          create: { role: 'SUPERADMIN', user: { create: {
            id: 'owner-' + org, providerName: 'LOCAL', email: org + '@example.invalid', timezone: 0,
            sendSuccessEmails: false, sendFailureEmails: false, sendStreakEmails: false, sendInfoEmails: false,
          }}},
        }}});
      }
      await db.integration.create({ data: {
        id: 'channel-A', name: 'Disconnected', internalId: 'fixture', organizationId: 'A',
        type: 'social', providerIdentifier: 'threads', token: '', disabled: true, refreshNeeded: true,
      }});
      id = await save('A', input.text);
      assert.match(id, /^c[a-z0-9]{24}$/);
      group = (await db.post.findUniqueOrThrow({ where: { id } })).group;
      assert(group);
    } else {
      ({ id, group } = JSON.parse(fs.readFileSync(stateFile)));
    }
    const snapshot = async (content = input.text) => {
      assert.equal(await db.post.count(), 1);
      const stored = await db.post.findUniqueOrThrow({ where: { id } });
      assert.equal(stored.organizationId, 'A');
      assert.equal(stored.state, 'DRAFT');
      assert.equal(stored.publishDate.toISOString(), input.date);
      assert.equal(stored.content, content);
      assert.equal(stored.integrationId, 'channel-A');
      const rows = await calendar('A', input.window);
      assert.equal(rows.length, 1);
      const row = rows[0];
      assert.equal(row.id, id);
      assert.equal(row.group, stored.group);
      assert.equal(row.content, content);
      assert.equal(row.publishDate, input.date);
      assert.equal(row.state, 'DRAFT');
      assert.equal(row.integration.id, stored.integrationId);
      const adjacent = await calendar('A', input.adjacent);
      const otherOwner = await calendar('B', input.window);
      assert.deepEqual([adjacent.length, otherOwner.length], [0, 0]);
      return { organization: stored.organizationId, inRange: rows.length,
        adjacent: adjacent.length, otherOwner: otherOwner.length,
        row: { ...row, id: '<generated>', group: '<group>' } };
    };
    const observed = await snapshot();
    assert.equal((await db.post.findUniqueOrThrow({ where: { id } })).group, group);
    const version = { node: process.version, postgres: server.version, prisma: Prisma.prismaVersion,
      typescript: ts.version };
    if (phase === 'create') {
      assert.deepEqual(await snapshot(), observed);
      assert.deepEqual(events, { workflowLists: 1, workflowStarts: 0, createdMetrics: 1 });
      fs.writeFileSync(stateFile, JSON.stringify({ id, group, sources, observed, events, version }));
      return;
    }
    const before = JSON.parse(fs.readFileSync(stateFile));
    assert.deepEqual(before.sources, sources);
    assert.deepEqual(before.version, version);
    assert.deepEqual(before.observed, observed);
    await assert.rejects(save('B', 'foreign edit', id), error => error.getStatus() === 404);
    assert.deepEqual(await snapshot(), observed);
    // Two editors retained the same initial ID. The service accepts no expected revision.
    assert.equal(await save('A', 'newer edit', id), id);
    await snapshot('newer edit');
    assert.equal(await save('A', 'stale edit', id), id);
    const final = await snapshot('stale edit');
    assert.deepEqual(events, { workflowLists: 2, workflowStarts: 0, createdMetrics: 2 });
    return { version, observed, stableIdAndGroupAfterRefreshAndRestart: true,
      foreignEditStatus: 404, staleEdit: 'accepted', finalContent: final.row.content,
      create: before.events, afterRestart: events };
  } finally {
    await db.$disconnect();
  }
}
(async () => {
  const reference = await run('reference');
  const current = await run('current');
  if (phase === 'restart') {
    assert.deepEqual(current, reference);
    console.log(JSON.stringify({
      status: 'PARTIAL', comparison: 'MATCH', referenceTree,
      scope: 'Draft service, repository and calendar handler on separate PostgreSQL databases. See docs/pg-roundtrip.md.',
      input, reference, current, sources,
    }, null, 2));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
