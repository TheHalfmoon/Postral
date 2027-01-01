'use strict';

// Run with node commercial/db/held-test.cjs. Execute the retained TypeScript
// methods with recorded Temporal calls and no database, client or provider.
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');
const {test} = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

// Exercise the complete V113 decision loop locally. A marker stub selects
// recorded vs new decisions. This is not a Temporal history replay service.
const workflowPath = 'apps/orchestrator/src/workflows/post-workflows/post.workflow.v1.1.3.ts';
const workflowSource = new vm.Script(ts.transpileModule(readFileSync(workflowPath,'utf8'), {
  compilerOptions: {target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS},
}).outputText, {filename:workflowPath});

async function publicationFailure(step, kind, marker=true) {
  class ActivityFailure extends Error {}
  class ApplicationFailure extends Error {}
  class TimeoutFailure extends Error {}
  const events=[];
  const markers=[];
  const post={id:'main',organizationId:'fixture',settings:'{}',
    integration:{providerIdentifier:'slack',organizationId:'fixture',name:'Channel'}};
  const receipt={postId:'remote',status:'completed',releaseURL:'https://example.invalid'};
  const pending=step==='finalize' || step==='read';
  let failed=false;
  function activity(name,result) {
    events.push(name);
    if (name===step && !failed) {
      failed=true;
      const cause=kind==='unknown' ? new Error('Connection lost') :
        kind==='refresh' ? Object.assign(new ApplicationFailure(),{type:'refresh_token'}) :
        Object.assign(new TimeoutFailure(),{
          timeoutType:kind==='deadline'?'START_TO_CLOSE':'HEARTBEAT',
          lastHeartbeatDetails:kind==='late'?'activity: publishing':undefined,
        });
      throw new ActivityFailure('activity failed',{cause});
    }
    return result;
  }
  const activities={
    getPost:()=>post,
    getPostsList:()=>step==='reply'?[post,{...post,id:'reply'}]:[post],
    isCommentable:()=>true,
    postSocialPending:()=>[activity('publish',pending?{status:'pending',pendingData:{}}:receipt)],
    postComment:()=>[activity('reply',receipt)],
    checkPostStatus:()=>activity('read',{status:'ready',pendingData:{}}),
    finalizePost:()=>activity('finalize',receipt),
    refreshTokenWithCause:()=>activity('refresh',{accessToken:'fixture'}),
    updatePost:id=>events.push('stored '+id),
    changeState:(id,state)=>events.push(state+' '+id),
    inAppNotification:(_,subject)=>events.push(subject.includes("couldn't confirm")?'unconfirmed':'notice'),
    sendWebhooks:()=>events.push('webhooks'),
    internalPlugs:()=>[],globalPlugs:()=>[],
  };
  const modules={
    '@temporalio/workflow':{ActivityFailure,ApplicationFailure,
      proxyActivities:()=>activities,defineSignal:()=>{},setHandler:()=>{},sleep:async()=>{},
      patched:name=>{markers.push(name);return marker;}},
    '@temporalio/common':{TimeoutFailure,TimeoutType:{HEARTBEAT:'HEARTBEAT'}},
    lodash:{capitalize:s=>s,sortBy:items=>items},
    dayjs:{},
    '@postral/nestjs-libraries/services/make.is':{},
    '@postral/nestjs-libraries/temporal/temporal.search.attribute':{},
  };
  const exports={};
  workflowSource.runInNewContext({exports,require(name) {
    assert(Object.hasOwn(modules,name),name);
    return modules[name];
  }});
  await exports.postWorkflowV113({postNow:true,taskQueue:'fixture',postId:'main',organizationId:'fixture'});
  assert.equal(failed,true);
  assert.deepEqual(markers,step==='read'?[]:['post-v113-uncertain-mutations']);
  return events;
}

for (const step of ['publish','reply','finalize']) {
  test('V113 ambiguous '+step+' stops after a single write, even before the first heartbeat',async()=>{
    for (const kind of ['missing','late','deadline','unknown']) {
      const events=await publicationFailure(step,kind);
      assert.equal(events.filter(name=>name===step).length,1);
      assert.deepEqual(events.slice(-2),['ERROR main','unconfirmed']);
      assert(!events.includes('webhooks'));
    }
    const replay=await publicationFailure(step,'missing',false);
    assert.equal(replay.filter(name=>name===step).length,2);
    assert.equal(replay.at(-1),'webhooks');
  });
}
test('V113 retains safe status reads and explicit refresh handling',async()=>{
  assert.deepEqual(await publicationFailure('read','missing'),
    ['publish','read','read','finalize','stored main','notice','webhooks']);
  assert.deepEqual(await publicationFailure('publish','refresh'),
    ['publish','refresh','publish','stored main','notice','webhooks']);
});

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
