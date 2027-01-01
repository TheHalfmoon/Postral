'use strict';

// Exercise the real delayed lookup, dispatch and Bluesky methods offline.
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');
const {test} = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

function methods(path, name, names) {
  const filename = resolve(__dirname, '../../libraries/nestjs-libraries/src', path);
  const file = ts.createSourceFile(filename, readFileSync(filename, 'utf8'), ts.ScriptTarget.Latest, true);
  const type = file.statements.find(n => ts.isClassDeclaration(n) && n.name?.text === name);
  const selected = type.members.filter(m => ts.isMethodDeclaration(m) && names.includes(m.name.getText()));
  assert.equal(selected.length, names.length);
  const source = 'class ' + name + ' {\n' + selected.map(m => m.getText()).join('\n') + '\n}';
  const {outputText, diagnostics} = ts.transpileModule(source, {
    compilerOptions: {target: ts.ScriptTarget.ES2022, experimentalDecorators: true},
    reportDiagnostics: true,
  });
  assert.deepEqual(diagnostics, []);
  return new vm.Script(outputText + '\nnew ' + name + '()', {filename});
}

const repository = methods('database/prisma/integrations/integration.repository.ts',
  'IntegrationRepository', ['getPlug']);
const service = methods('database/prisma/integrations/integration.service.ts',
  'IntegrationService', ['processPlugs', 'processInternalPlug']);
const bluesky = methods('integrations/social/bluesky.provider.ts',
  'BlueskyProvider', ['loginIdentifier', 'autoRepostPost', 'autoPlugPost']);

function fixture(plugFunction) {
  const events = [];
  const row = {
    id: 'plug', activated: true, plugFunction,
    integration: {providerIdentifier: 'bluesky', customInstanceDetails: '{}', disabled: false, deletedAt: null},
    data: JSON.stringify([{name: 'likesAmount', value: '5'}, {name: 'post', value: 'Follow up'}]),
  };
  let likeCount = 4;
  const repo = repository.runInNewContext();
  repo._plugs = {model: {plugs: {
    findFirst: ({where: {integration, ...where}}) => {
      if (!Object.entries(where).every(([key, value]) => row[key] === value)) return null;
      return Object.entries(integration || {}).every(([k, v]) => row.integration[k] === v) ? row : null;
    },
  }}};
  repo.decryptTokens = integration => { events.push('decrypt'); return integration; };
  const provider = bluesky.runInNewContext({
    Plug: () => () => {}, AuthService: {fixedDecryption: s => s},
    getSsrfSafeFetch: () => assert.fail, timer: async () => {},
    stripHtmlValidation: (_, text) => text,
    RichText: class { constructor({text}) { this.text = text; } },
    BskyAgent: class {
      async login() { events.push('login'); }
      async getPostThread({uri}) {
        assert.equal(uri, 'source');
        return {data: {thread: {post: {uri, cid: 'cid', likeCount}}}};
      }
      async repost(uri, cid) {
        assert.equal(uri, 'source');
        assert.equal(cid, 'cid');
        events.push('repost');
      }
      async post({text, reply}) {
        assert.equal(text, 'Follow up');
        assert.equal(reply.parent.uri, 'source');
        assert.equal(reply.root.cid, 'cid');
        events.push('reply');
      }
    },
  });
  const dispatch = service.runInNewContext();
  dispatch._integrationRepository = repo;
  dispatch._integrationManager = {getSocialIntegration: () => provider};
  return {row, events, reachThreshold: () => { likeCount = 5; },
    run: currentRun => dispatch.processPlugs({plugId: 'plug', postId: 'source', currentRun, totalRuns: 3})};
}

function internalFixture() {
  const events = [];
  const accounts = {
    source: {id: 'source', providerIdentifier: 'fixture', disabled: false, deletedAt: null},
    target: {id: 'target', providerIdentifier: 'fixture', disabled: false, deletedAt: null},
  };
  const dispatch = service.runInNewContext();
  dispatch._integrationRepository = {
    getIntegrationById: (org, id) => org === 'org' ? accounts[id] : null,
  };
  dispatch._integrationManager = {
    getInternalPlugs: () => {
      events.push('lookup');
      return {internalPlugs: [{identifier: 'share', methodName: 'repost'}]};
    },
    getSocialIntegration: () => ({
      repost: (target, source, post) => events.push([target.id, source.id, post]),
    }),
  };
  return {accounts, events, run: () => dispatch.processInternalPlug({
    orgId: 'org', originalIntegration: 'source', integration: 'target', plugName: 'share',
    post: 'receipt', delay: 0, information: {},
  })};
}

test('active internal plug dispatches to the target with the original account and receipt', async () => {
  const f = internalFixture();
  await f.run();
  assert.deepEqual(f.events, ['lookup', ['target', 'source', 'receipt']]);
});

for (const [state, change] of [['disabled', {disabled: true}], ['soft-deleted', {deletedAt: new Date(1)}]]) {
  test('global plug skips a ' + state + ' parent before decryption', async () => {
    const f = fixture('autoPlugPost');
    f.reachThreshold();
    Object.assign(f.row.integration, change);
    assert.equal(await f.run(1), true);
    assert.deepEqual(f.events, []);
  });

  for (const account of ['source', 'target']) {
    test('internal plug skips a ' + state + ' ' + account + ' before provider lookup', async () => {
      const f = internalFixture();
      Object.assign(f.accounts[account], change);
      await f.run();
      assert.deepEqual(f.events, []);
    });
  }
}

for (const [method, action] of [['autoRepostPost', 'repost'], ['autoPlugPost', 'reply']]) {
  test(method + ' stays scheduled below threshold and completes at equality', async () => {
    const f = fixture(method);
    assert.equal(await f.run(1), false);
    assert.deepEqual(f.events, ['decrypt', 'login']);
    f.reachThreshold();
    assert.equal(await f.run(2), true);
    assert.deepEqual(f.events, ['decrypt', 'login', 'decrypt', 'login', action]);
  });

  test(method + ' stops before decryption if disabled between checks', async () => {
    const f = fixture(method);
    assert.equal(await f.run(1), false);
    f.row.activated = false;
    f.reachThreshold();
    assert.equal(await f.run(2), true);
    assert.deepEqual(f.events, ['decrypt', 'login']);
  });
}
