'use strict';

// Run with node commercial/db/held-test.cjs. Execute the retained TypeScript
// methods with recorded Temporal calls and no database, client or provider.
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');
const {test} = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

class BadBody extends Error {
  constructor(provider, json, body, message) {
    super(message);
    this.provider = provider;
  }
}

function methods(path, name, names) {
  const file = ts.createSourceFile(path, readFileSync(resolve(__dirname, '../..', path), 'utf8'),
    ts.ScriptTarget.Latest, true);
  const type = file.statements.find(node => ts.isClassDeclaration(node) && node.name?.text === name);
  const selected = type.members.filter(m => ts.isMethodDeclaration(m) && names.includes(m.name.getText()));
  assert.equal(selected.length, names.length);
  const source = 'class ' + name + ' {\n' + selected.map(m => m.getText()).join('\n') + '\n}';
  const {outputText, diagnostics} = ts.transpileModule(source, {
    compilerOptions: {target: ts.ScriptTarget.ES2022, experimentalDecorators: true},
    reportDiagnostics: true,
  });
  assert.deepEqual(diagnostics, []);
  return new vm.Script(outputText + '\nnew ' + name + '()', {filename: path});
}

const serviceSource = methods('libraries/nestjs-libraries/src/database/prisma/posts/posts.service.ts',
  'PostsService', ['startWorkflow', 'changePostStatus', 'deletePost']);
const activitySource = methods('apps/orchestrator/src/activities/post.activity.ts', 'PostActivity',
  ['assertLegacyDelivery', 'searchForMissingThreeHoursPosts', 'getPost', 'getPostsList', 'postComment',
    'postSocial', 'postSocialPending', 'postSocialInternal', 'checkPostStatus', 'finalizePost']);

function fixture(preview) {
  const calls = [];
  const context = {
    process: {env: preview === undefined ? {} : {POSTRAL_CLOUD_PREVIEW: preview}},
    BadBody, ActivityMethod: () => () => {}, TypedSearchAttributes: class {},
    organizationId: 'organizationId', postIdSearchParam: 'postId',
    reanchorInterval: post => post, slimPost: post => post,
  };
  const post = {id: 'local', organizationId: 'org', integration: {providerIdentifier: 'threads'}};
  const workflow = {
    list() { calls.push('list'); return [{workflowId: 'post_local'}]; },
    async start(type, args) { calls.push(['start', type, args.workflowId]); },
    async signalWithStart(type, args) { calls.push(['poke', type, args.workflowId]); },
  };
  const temporal = {client: {
    getRawClient: () => ({workflow}),
    getWorkflowHandle: async id => ({
      describe: async () => ({status: {name: 'RUNNING'}}),
      terminate: async () => calls.push(['terminate', id]),
    }),
  }};
  const service = Object.assign(serviceSource.runInNewContext({...context}), {
    _temporalService: temporal,
    _postRepository: {
      getPostById: async () => post,
      changeState: async (id, state) => calls.push([id, state]),
      deletePost: async () => post,
    },
  });
  const activity = Object.assign(activitySource.runInNewContext({...context}), {
    _temporalService: temporal,
    _postService: {
      searchForMissingThreeHoursPosts: async () => { calls.push('sweep'); return [post]; },
      getPostState: async () => ({state: 'QUEUE'}),
      getPostById: async () => post,
      getPostsRecursively: async () => [post],
    },
    _integrationService: {decryptTokens() { calls.push('decrypt'); throw Error('transport disabled'); }},
    _integrationManager: {getSocialIntegration() { calls.push('provider'); throw Error('transport disabled'); }},
  });
  return {service, activity, post, calls};
}

test('Cloud preview never starts or pokes V113 and keeps draft cancellation and deletion', async () => {
  const {service, activity, calls} = fixture('1');
  await service.startWorkflow('threads', 'local', 'org', 'QUEUE');
  await activity.searchForMissingThreeHoursPosts();
  assert.deepEqual(calls, []);
  await service.changePostStatus('org', 'local', 'draft');
  await service.deletePost('org', 'group');
  assert.deepEqual(calls, [
    ['local', 'DRAFT'], 'list', ['terminate', 'post_local'], 'list', ['terminate', 'post_local'],
  ]);
});

test('A legacy history in Cloud cannot read or deliver a held post', async () => {
  const {activity, post, calls} = fixture('1');
  for (const run of [
    () => activity.getPost('org', post.id),
    () => activity.getPostsList('org', post.id),
    () => activity.postSocial(post.integration, [post]),
    () => activity.postSocialPending(post.integration, [post]),
    () => activity.postComment(post.id, undefined, post.integration, [post]),
    () => activity.checkPostStatus(post.integration, {}),
    () => activity.finalizePost(post.integration, {}),
  ]) await assert.rejects(run, error => error instanceof BadBody && error.provider === 'cloud');
  assert.deepEqual(calls, []);
});

for (const preview of [undefined, '0']) {
  test('Community preserves V113 scheduling and recovery with preview ' + (preview ?? 'unset'), async () => {
    const {service, activity, post, calls} = fixture(preview);
    await service.changePostStatus('org', post.id, 'schedule');
    await activity.searchForMissingThreeHoursPosts();
    assert.equal(await activity.getPost('org', post.id), post);
    assert.equal((await activity.getPostsList('org', post.id))[0], post);
    await assert.rejects(() => activity.postSocialPending(post.integration, [post]), /transport disabled/);
    assert.deepEqual(calls, [
      ['local', 'QUEUE'], 'list', ['terminate', 'post_local'],
      ['start', 'postWorkflowV113', 'post_local'], 'sweep', ['poke', 'postWorkflowV113', 'post_local'], 'provider',
    ]);
  });
}
