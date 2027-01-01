'use strict';
// Run outside both checkouts. Resolve SDK and runtime from the version under test.
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {createRequire} = require('node:module');
const {resolve} = require('node:path');
const {pathToFileURL} = require('node:url');
const {runInNewContext} = require('node:vm');
const local = createRequire(resolve('package.json'));
const origin = 'http://127.0.0.1:3000';
const statuses = [];
let phase = 'loading';

async function load() {
  const transport = await import(pathToFileURL(local.resolve('node-fetch')).href);
  const ts = local('typescript');
  const source = readFileSync('apps/sdk/src/index.ts', 'utf8');
  const compiled = ts.transpileModule(source, {compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true
  }}).outputText;
  const exports = {};
  runInNewContext(compiled, {exports, Blob, URL, URLSearchParams, require(name) {
    assert.equal(name, 'node-fetch');
    return {__esModule: true, FormData: transport.FormData, default: async (url, init) => {
      assert.equal(new URL(url).origin, origin);
      const res = await transport.default(url, {...init, redirect: 'error'});
      statuses.push(res.status);
      return res;
    }};
  }}, {timeout: 2000});
  return exports.default;
}

async function main() {
  const Client = await load();
  const [key, other, png] = JSON.parse(readFileSync(0, 'utf8'));
  if(process.argv[2]==='--remove'){
    const removed=await new Client(key,origin).deletePost(other);
    assert.deepEqual(await removed.json(),{id:other});
    assert.deepEqual(statuses,[200]);
    return;
  }
  if(process.argv[2]==='--shared'){
    phase='shared approval';
    const value=await new Client(key,origin).postList(other);
    assert.deepEqual(statuses,[png]);
    if(png===401)assert.equal(value.msg,'Invalid OAuth token');
    else process.stdout.write(JSON.stringify(value));
    return;
  }
  if(process.argv[2]==='--grant'){
    const channels=await new Client(key,origin).integrations();
    assert.deepEqual(statuses,[other]);
    if(other===200)assert.deepEqual(channels,[]);
    else assert.equal(channels.msg,'Invalid OAuth token');
    return;
  }
  const client = new Client(key, origin);
  const channel = 'cw02-disconnected';
  const filters = {startDate: '2030-02-03T00:00:00Z', endDate: '2030-02-04T00:00:00Z'};
  const empty = {posts: [], total: 0, hasMore: false};

  phase = 'authorization';
  const denied = await new Client('invalid-fixture', origin).integrations();
  assert.deepEqual(denied, {msg: 'Invalid API key'});
  const channels = await client.integrations();
  assert.equal(channels.length, 1);
  assert.equal(channels[0].id, channel);
  assert.equal(channels[0].disabled, true);
  assert.equal(channels[0].identifier, 'threads');

  phase = 'pagination validation';
  const invalid = await client.postList({...filters, page: -1});
  assert.equal(invalid.statusCode, 400);
  assert.deepEqual(invalid.message, ['page must not be less than 0']);
  assert.deepEqual(await client.postList(filters), empty);

  phase = 'upload';
  const media = await client.upload(Buffer.from(png, 'base64'), 'png');
  assert.ok(media.id && media.path.endsWith('/' + media.name));
  assert.match(media.name, /^[a-f0-9]+\.png$/);
  assert.equal(media.status, 'ready');

  phase = 'create draft';
  const content = 'SDK draft مرحبا';
  const date = '2030-02-03T08:15:00.000Z';
  const created = await client.post({type: 'draft', date, tags: [], shortLink: false, posts: [{
    integration: {id: channel}, settings: {__type: 'threads'}, value: [{content, image: []}]
  }]});
  assert.equal(created.length, 1);
  assert.equal(created[0].integration, channel);
  const id = created[0].postId;
  assert.ok(id);

  phase = 'read draft';
  const {posts, ...first} = await client.postList({...filters, page: 0});
  assert.deepEqual(first, {total: 1, page: 0, limit: 100, hasMore: false});
  assert.equal(posts.length, 1);
  const item = posts[0];
  assert.equal(item.id, id);
  assert.equal(item.content, content);
  assert.equal(item.publishDate, date);
  assert.equal(item.state, 'DRAFT');
  assert.equal(item.creationMethod, 'API');
  assert.equal(item.integration.id, channel);
  assert.equal(item.releaseId, null);
  const second = await client.postList({...filters, page: 1});
  assert.deepEqual(second, {...first, page: 1, posts: []});
  const foreign = await new Client(other, origin).postList(filters);
  assert.deepEqual(foreign, empty);

  phase = 'delete draft';
  const removed = await client.deletePost(id);
  assert.deepEqual(await removed.json(), {id});
  const after = await client.postList(filters);
  assert.deepEqual(after, empty);
  assert.deepEqual(statuses, [401, 200, 400, 200, 201, 201, 200, 200, 200, 200, 200]);
  process.stdout.write(JSON.stringify({id, mediaId: media.id, mediaPath: media.path,
    api: {statuses, denied, invalid: invalid.message, first, second, foreign, after, state: item.state,
          content: item.content, createdBy: item.creationMethod, date: item.publishDate},
    sdk: {channel, uploadStatus: media.status, deleted: removed.status, after, listed: posts.length}}));
}

main().catch(() => {
  console.error('SDK pair failed at', phase, 'HTTP', statuses);
  process.exitCode = 1;
});
