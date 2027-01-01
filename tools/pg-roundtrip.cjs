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
  dto: 'libraries/nestjs-libraries/src/dtos/posts/create.post.dto.ts',
  controller: 'apps/backend/src/api/routes/posts.controller.ts',
  codec: 'libraries/helpers/src/utils/posts.list.minify.ts',
};
const sha = text => createHash('sha256').update(text).digest('hex');
// These three reviewed files implement the opt-in version contract. The
// reviewed analytics and receipt changes leave draft methods intact.
// The service also blocks legacy Cloud starts. Exercise Community on both sides.
// Other executable sources must still match the pinned tree after renaming.
const reviewed = {
  repository: '092b0bd9f87e4a1be3c9baa36bc922d9b3d262b23991efa62aad3a8a41f84f26',
  service: '08a0230bd8daffeedd951b1c4c89c43932c08712547de7a1f393ed4699c14eed',
  dto: '5105a500f65deb96893f462e0c4f94b58a84398a46e7e3938688ab7cdbe721a5',
};
const files = {}, sources = {};
for (const [name, file] of Object.entries(paths)) {
  const reference = execFileSync('git', ['cat-file', 'blob', referenceTree + ':' + file],
    { cwd: root, encoding: 'utf8' });
  if (name === 'schema') {
    // Only the feed poll interval may differ. Both databases still exercise
    // their own draft tables and contracts from their exact source trees.
    const anchor = '  syncLast        Boolean\n';
    assert.equal(reference.split(anchor).length, 2);
    reviewed.schema = sha(reference.replace(anchor, anchor + '  intervalMinutes Int          @default(60)\n'));
  }
  const current = fs.readFileSync(root + '/' + file, 'utf8').replace(/\r\n/g, '\n');
  assert.equal(reviewed[name] || sha(reference.replace(/(['"])@gitroom\//g, '$1@postral/')), sha(current),
    'Review changed source before running ' + file);
  files[name] = { reference, current };
  sources[file] = { reference: sha(reference), current: sha(current) };
}
for (const side of ['reference', 'current']) {
  assert.equal(sha(fs.readFileSync(side + '.prisma')), sha(files.schema[side]));
}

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
    const intervals = await db.$queryRawUnsafe(
      "SELECT column_default FROM information_schema.columns WHERE table_schema='public' " +
      "AND table_name='AutoPost' AND column_name='intervalMinutes' AND is_nullable='NO'");
    assert.deepEqual(intervals, side === 'current' ? [{column_default: '60'}] : []);
    const events = { workflowLists: 0, workflowStarts: 0, createdMetrics: 0 };
    const workflow = {
      list() { events.workflowLists++; return []; },
      get start() { events.workflowStarts++; throw Error('unexpected workflow'); },
    };
    const shared = {
      Date, dayjs, uuidv4: require('uuid').v4,
      NotFoundException: require('@nestjs/common/exceptions/not-found.exception').NotFoundException,
      BadRequestException: require('@nestjs/common/exceptions/bad-request.exception').BadRequestException,
      ConflictException: require('@nestjs/common/exceptions/conflict.exception').ConflictException,
    };
    const codec = typescript(files.codec[side]);
    const PrismaRepository = select(side, 'prisma', 'PrismaRepository');
    const PostsRepository = select(side, 'repository', 'PostsRepository', null,
      { ...shared, APPROVED_SUBMIT_FOR_ORDER });
    const repository = new PostsRepository(...Array.from({ length: 6 }, () => new PrismaRepository(db)));
    const Service = select(side, 'service', 'PostsService',
      ['createPost', 'detachStaleAnchors', 'startWorkflow', 'getPostsMinified'], {
        ...shared, minifyPosts: codec.minifyPosts,
        process: { env: { POSTRAL_CLOUD_PREVIEW: '0' } },
        Sentry: { metrics: { count(name) { assert.equal(name, 'post_created'); events.createdMetrics++; } } },
      });
    const service = Object.assign(new Service(), {
      _postRepository: repository, _integrationManager: { getSocialIntegration: () => undefined },
      _temporalService: { client: { getRawClient: () => ({ workflow }) } },
    });
    const Controller = select(side, 'controller', 'PostsController', ['getPosts']);
    const controller = Object.assign(new Controller(), { _postsService: service });
    const draft = (content, id) => ({
        type: 'draft', date: input.date, tags: [], shortLink: false, posts: [{
          integration: { id: 'channel-A' }, settings: { __type: 'threads' },
          value: [{ content, id, image: [] }],
        }],
    });
    const save = async (org, content, id) => {
      const result = await service.createPost(org, draft(content, id), 'WEB');
      assert.equal(result.length, 1);
      assert.equal(result[0].integration, 'channel-A');
      assert.deepEqual(Object.keys(result[0]).sort(), ['integration', 'postId']);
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
    const legacy = { version, observed, stableIdAndGroupAfterRefreshAndRestart: true,
      foreignEditStatus: 404, staleEdit: 'accepted', finalContent: final.row.content,
      create: before.events, afterRestart: { ...events } };

    // Count entry into workflow maintenance itself. A draft must not look
    // for running workflows after commit, even if no workflow would start.
    const maintain = service.startWorkflow.bind(service);
    let maintenanceCalls = 0;
    service.startWorkflow = (...args) => {
      maintenanceCalls++;
      return maintain(...args);
    };
    const read = () => repository.getPost(id, false, 'A');
    const origin = await read();
    const guarded = (content, previous = origin) => {
      const body = draft(content, id);
      body.expectedVersion = previous.updatedAt.toISOString();
      body.posts[0].group = previous.group;
      return body;
    };
    const submit = (body, org = 'A', keepGroup = false) => service.createPost(org, body, 'WEB', keepGroup);
    const status = code => error => error.getStatus() === code;
    await assert.rejects(submit(guarded('wrong owner'), 'B'), status(404));
    const [ack] = await submit(guarded('first editor'));
    assert.equal(ack.postId, id);
    await snapshot('first editor');
    const first = await read();
    if (side === 'reference') {
      await submit(guarded('second editor'));
      await snapshot('second editor');
      assert.equal(events.workflowStarts, 0);
      assert.equal(maintenanceCalls, 2);
      return { legacy, declaredVersion: { foreignEditStatus: 404, staleEdit: 'accepted',
        finalContent: 'second editor', maintenanceCalls, workflowStarts: events.workflowStarts } };
    }
    assert.equal(ack.group, first.group);
    assert.notEqual(ack.group, origin.group);
    assert.equal(ack.version, first.updatedAt.toISOString());
    assert(first.updatedAt > origin.updatedAt);
    const foreign = guarded('wrong owner', first);
    await assert.rejects(repository.createOrUpdatePost(
      'draft', 'B', input.date, foreign.posts[0], [], 'WEB',
      undefined, false, undefined, foreign.expectedVersion
    ), status(404));
    assert.deepEqual(await read(), first);
    await assert.rejects(submit(guarded('second editor')), status(409));
    await snapshot('first editor');
    assert.equal(maintenanceCalls, 0);
    const declaredVersion = { foreignEditStatus: 404, staleEdit: 'rejected', staleEditStatus: 409,
      finalContent: 'first editor', maintenanceCalls, workflowStarts: events.workflowStarts };
    const checkFailure = async (code, change) => {
      const body = guarded('must roll back', first);
      change(body);
      await assert.rejects(submit(body), status(code));
      assert.deepEqual(await read(), first);
    };
    for (const version of [null, '', 'bad-date', '2020-01-01', 123]) {
      await checkFailure(400, body => { body.expectedVersion = version; });
    }
    await checkFailure(400, body => { body.type = 'schedule'; });
    await checkFailure(400, body => { body.shortLink = true; });
    await checkFailure(400, body => { body.posts.push(body.posts[0]); });
    await checkFailure(400, body => { body.posts[0].value.push({ content: 'reply' }); });
    await checkFailure(400, body => { delete body.posts[0].value[0].id; });
    await checkFailure(400, body => { delete body.posts[0].group; });
    await checkFailure(404, body => { body.posts[0].value[0].id = 'missing'; });
    await checkFailure(409, body => { body.posts[0].group = origin.group; });
    await checkFailure(409, body => { body.posts[0].integration.id = 'wrong-channel'; });
    assert.equal(await db.post.count(), 1);

    // Two guarded submissions keep the same group. Force a future timestamp
    // to exercise monotonicity even when the writer's clock is behind.
    const sharedVersion = await db.post.update({ where: { id },
      data: { updatedAt: new Date(Date.now() + 86400000) } });
    const contenders = ['alpha', 'beta'];
    const race = await Promise.allSettled(contenders.map(content =>
      submit(guarded(content, sharedVersion), 'A', true)));
    const winner = race.findIndex(item => item.status === 'fulfilled');
    assert(winner >= 0);
    assert.equal(race[1 - winner].reason.getStatus(), 409);
    const winning = await read();
    assert.equal(winning.content, contenders[winner]);
    assert.equal(winning.group, sharedVersion.group);
    assert.equal(winning.updatedAt.getTime(), sharedVersion.updatedAt.getTime() + 1);
    assert.equal(race[winner].value[0].version, winning.updatedAt.toISOString());

    // Tag selection is tenant-scoped. Force a late database rejection to
    // prove both the earlier draft update and the old tag deletion roll back.
    await db.tags.createMany({ data: [
      { id: 'tag-A', orgId: 'A', name: 'local', color: 'red' },
      { id: 'tag-B', orgId: 'B', name: 'local', color: 'blue' },
      { id: 'blocked', orgId: 'A', name: 'blocked', color: 'green' },
    ] });
    const tagged = guarded('tagged', winning);
    tagged.tags = [{ label: 'local', value: 'local' }];
    await submit(tagged);
    const retained = await read();
    const tagIds = async () => (await db.tagsPosts.findMany({ where: { postId: id } })).map(t => t.tagId);
    assert.deepEqual(await tagIds(), ['tag-A']);
    await db.$executeRawUnsafe(`ALTER TABLE "TagsPosts" ADD CONSTRAINT fixture_failure CHECK ("tagId" <> 'blocked')`);
    const rejected = guarded('failed tag write', retained);
    rejected.tags = [{ label: 'blocked', value: 'blocked' }];
    await assert.rejects(submit(rejected), error => error.message.includes('fixture_failure'));
    assert.deepEqual(await read(), retained);
    assert.deepEqual(await tagIds(), ['tag-A']);
    const child = await db.post.create({ data: {
      state: 'DRAFT', publishDate: retained.publishDate, organizationId: 'A', integrationId: 'channel-A',
      content: 'reply', group: retained.group, parentPostId: id,
    } });
    await assert.rejects(submit(guarded('thread edit', retained)), status(409));
    await db.post.delete({ where: { id: child.id } });
    assert.deepEqual(await read(), retained);
    const archived = await db.post.update({ where: { id }, data: { state: 'PUBLISHED' } });
    await assert.rejects(submit(guarded('published edit', archived)), status(409));
    assert.equal((await read()).state, 'PUBLISHED');
    const deleted = await db.post.update({ where: { id }, data: { state: 'DRAFT', deletedAt: new Date() } });
    await assert.rejects(submit(guarded('deleted edit', deleted)), status(404));
    assert.deepEqual(await db.post.findUnique({ where: { id } }), deleted);
    assert.equal(maintenanceCalls, 0);
    assert.deepEqual(events, { workflowLists: 2, workflowStarts: 0, createdMetrics: 5 });
    return { legacy, declaredVersion, guardedChecks: {
      badInputStatus: 400, missingOrDeletedStatus: 404, foreignRepositoryEditStatus: 404,
      wrongGroupOrChannelStatus: 409,
      threadOrPublishedStatus: 409, race: { successes: 1, conflicts: 1, keptGroup: true,
        advancedVersionWhenClockBehind: true }, tenantScopedTags: true, draftAndTagRollback: true,
      maintenanceCalls, workflowStarts: events.workflowStarts,
    } };
  } finally {
    await db.$disconnect();
  }
}
(async () => {
  const reference = await run('reference');
  const current = await run('current');
  if (phase === 'restart') {
    assert.deepEqual(current.legacy, reference.legacy);
    console.log(JSON.stringify({
      status: 'PARTIAL', comparison: { legacy: 'MATCH', declaredVersion: 'INTENTIONAL_DIFFERENCE' },
      referenceTree,
      scope: 'Draft service, repository and calendar handler on separate PostgreSQL databases. See docs/pg-roundtrip.md.',
      input, reference, current, sources,
    }, null, 2));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
