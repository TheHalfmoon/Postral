import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  mkdirSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, truncateSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { localClient } from '../packages/local-sdk/index.ts';

assert(process.argv[2], 'Pass the path of the Postral executable');
const executable = resolve(process.argv[2]);
const evidence = resolve('evidence/P17');
mkdirSync(evidence, { recursive: true });
const root = mkdtempSync(join(evidence, 'session-'));
const database = join(root, 'local.db');
const env = { ...process.env };
delete env.POSTRAL_ALLOW_DRAFT;
const run = (args, input = '', vars = env) => spawnSync(executable, args,
  { input, env: vars, timeout: 30_000, windowsHide: true, encoding: 'utf8' });
const success = result => {
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
};
const command = args => JSON.parse(success(run(args)));
const json = req => JSON.parse(success(run(['--db', database, 'json'], JSON.stringify(req))));
const tool = (name, args = {}) => ({ method: 'tools/call', params: { name, arguments: args } });
const draft = { id: 'draft1', account: 'threads', body: 'مرحبا 🌍' };
const write = tool('draft', draft);
const digest = file => createHash('sha256').update(readFileSync(file)).digest('hex');
const platform = { runtime: process.version, os: process.platform, arch: process.arch, sha256: digest(executable) };

function testAgents() {
  const brand = json({ op: 'brand', name: 'Alpha' }).id;
  const other = json({ op: 'brand', name: 'Beta' }).id;
  const config = { brand, executable, database };
  const readonly = localClient(config);
  const writer = localClient({ ...config, allowDraft: true });
  localClient({ ...config, brand: other, allowDraft: true }).draft({ ...draft, id: 'private', body: 'hidden' });
  assert.throws(() => readonly.draft(draft), /disabled/);
  assert.throws(() => localClient({ ...config, brand: '' }), /brand ID/);
  assert.throws(() => readonly.history('private'), /conflict/);
  assert.equal(readonly.snapshot().posts.length, 0);
  assert.equal(run(['--db', database, 'mcp', 'unknown']).status, 1);
  const invoke = (calls, grant = '0') => {
    const input = [
      { method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {},
        clientInfo: { name: 'local-test', version: '1' } } },
      { method: 'notifications/initialized', notification: true },
      { method: 'tools/list' }, ...calls,
    ].map(({ notification, ...msg }, id) =>
      JSON.stringify({ jsonrpc: '2.0', id: notification ? undefined : id, ...msg })).join('\n') + '\n';
    const output = success(run(['--db', database, 'mcp', brand], input,
      grant === '0' ? env : { ...env, POSTRAL_ALLOW_DRAFT: grant }));
    assert(!output.includes(other) && !output.includes('hidden') && !output.includes('Beta'));
    const [init, list, ...results] = output.trim().split('\n').map(line => JSON.parse(line));
    assert.equal(init.result.protocolVersion, '2025-06-18');
    assert.deepEqual(list.result.tools.map(t => t.name), grant === '1' ? ['snapshot', 'draft'] : ['snapshot']);
    return results;
  };
  const session = [
    {jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-06-18'}},
    {jsonrpc:'2.0',method:'notifications/initialized'},
    {jsonrpc:'2.0',id:2,...write},
  ].map(frame=>JSON.stringify(frame)).join('\n');
  for (const [input,reason] of [[session,'incomplete'],[session+' '.repeat(128*1024)+'\n','oversized']]) {
    const aborted = run(['--db',database,'mcp',brand], input, {...env,POSTRAL_ALLOW_DRAFT:'1'});
    assert.equal(aborted.status,1);
    assert.match(aborted.stderr,new RegExp(reason+' MCP frame'));
    assert.deepEqual(readonly.snapshot().posts,[]);
  }
  console.log('PASS interrupted and oversized MCP frames did not create drafts');
  const [first, denied] = invoke([tool('snapshot'), write]);
  assert.deepEqual(first.result.structuredContent, { ...readonly.snapshot(), nextAfter: null });
  assert.equal(denied.error.code, -32602);
  const [early] = success(run(['--db', database, 'mcp', brand],
    JSON.stringify({ jsonrpc: '2.0', id: 1, ...write }) + '\n',
    { ...env, POSTRAL_ALLOW_DRAFT: '1' })).trim().split('\n').map(line => JSON.parse(line));
  assert.equal(early.error.code, -32002);
  const forbidden = ['approve', 'schedule', 'edit', 'cancel', 'publish', 'ai', 'media', 'bulk', 'brand'];
  const deniedOps = invoke([
    ...forbidden.map(op => tool(op)), tool('draft', { ...draft, brand: other }),
    tool('snapshot', { brand: other }), tool('draft', { ...draft, op: 'approve' }),
    { ...write, notification: true },
  ], '1');
  assert.equal(deniedOps.length, forbidden.length + 3);
  for (const result of deniedOps) assert.equal(result.error.code, -32602);
  assert.deepEqual(readonly.snapshot().posts, []);
  const [created, retry, conflict] = invoke([write, write, tool('draft', { ...draft, body: 'different' })], '1');
  assert.deepEqual(created.result.structuredContent, { id: draft.id, brand, state: 'draft', rev: 1 });
  assert.deepEqual(retry.result, created.result);
  assert.equal(conflict.result.isError, true);
  assert.throws(() => writer.draft({ ...draft, brand: other, op: 'approve' }), /Brand mismatch/);
  const same = writer.draft({ ...draft, brand, op: 'approve' });
  assert.equal(same.body, draft.body);
  assert.equal(same.brand, brand);
  assert.equal(same.state, 'draft');
  assert.deepEqual(readonly.history(draft.id).map(x => x.event), ['draft']);
  const [revoked] = invoke([tool('draft', { ...draft, id: 'after-revoke' })]);
  assert.equal(revoked.error.code, -32602);
  assert.equal(readonly.snapshot().posts.length, 1);
  const items = Array.from({ length: 20 }, (_, i) =>
    ({ op: 'draft', ...draft, brand, id: 'post-' + i.toString().padStart(2, '0') }));
  json({ op: 'bulk', brand, items });
  const page1 = invoke([tool('snapshot')])[0].result.structuredContent;
  assert.equal(page1.posts.length, 20);
  assert.equal(page1.nextAfter, 'post-18');
  const page2 = invoke([tool('snapshot', { after: page1.nextAfter })])[0].result.structuredContent;
  assert.deepEqual(page2.posts.map(x => x.id), ['post-19']);
  assert.equal(page2.nextAfter, null);
  assert.equal(run(['ai', 'rewrite', 'fixture'], 'unused').status, 1);
  console.log('PASS SDK, MCP initialization, scope, write allow/deny, no-id no-op, idempotency, audit, revocation, pagination, AI disabled');
}

function testMedia(dir) {
  const binary = name => join(dir, name + (process.platform === 'win32' ? '.exe' : ''));
  console.log(JSON.stringify({ ffmpeg: digest(binary('ffmpeg')), ffprobe: digest(binary('ffprobe')) }));
  const ff = args => success(spawnSync(binary('ffmpeg'), ['-v', 'error', '-nostdin', '-n',
    '-f', 'lavfi', '-i', 'color=blue:size=800x400:rate=1', ...args],
    { windowsHide: true, timeout: 10_000, encoding: 'utf8' }));
  const image = join(root, 'عينة & sample.png');
  const movie = join(root, 'fixture.mp4');
  ff(['-frames:v', '1', image]);
  ff(['-t', '2', '-c:v', 'mpeg4', '-movflags', '+faststart', movie]);
  const original = digest(image);
  const probe = path => command(['media', 'probe', path]);
  const thumbnail = path => command(['media', 'thumbnail', path]).output;
  assert.deepEqual(probe(image), { width: 800, height: 400, codec: 'png', durationSeconds: null });
  const small = thumbnail(image);
  assert.deepEqual(probe(small), { width: 640, height: 320, codec: 'png', durationSeconds: null });
  assert.notEqual(small, thumbnail(image));
  assert.equal(digest(image), original);
  assert.deepEqual(probe(movie), { width: 800, height: 400, codec: 'mpeg4', durationSeconds: 2 });
  assert.equal(probe(thumbnail(movie)).width, 640);
  const sound = join(root, 'speech.mp4');
  ff(['-f','lavfi','-i','sine=frequency=330','-t','12','-c:a','aac','-c:v','mpeg4',
      '-metadata','title=private-test-title','-movflags','+faststart',sound]);
  const inspect = path => {
    const bytes=readFileSync(path);
    assert(bytes.length > 0 && bytes.length <= 1024*1024);
    assert(!bytes.includes('private-test-title'));
    const info=JSON.parse(success(spawnSync(binary('ffprobe'),
      ['-v','error','-count_frames','-show_streams','-of','json',path],{timeout:10000,encoding:'utf8'})));
    return info.streams;
  };
  for(const output of [small,thumbnail(movie)]){
    const [png]=inspect(output);
    assert.deepEqual([png.codec_name,png.width,png.height,png.nb_read_frames],['png',640,320,'1']);
  }
  function timeline(output,expectedSeconds){
    const values=JSON.parse(success(spawnSync(binary('ffprobe'),['-v','error','-select_streams','v:0',
      '-show_frames','-show_entries','frame=best_effort_timestamp_time','-of','json',output],
      {timeout:10000,encoding:'utf8'}))).frames.map(f=>Number(f.best_effort_timestamp_time));
    assert.equal(values.length,15*expectedSeconds);
    for(let i=0;i<values.length;i++)assert(Math.abs(values[i]-i/15)<.025);
  }
  const sha=digest(sound);
  const preview=command(['media','preview',sound]).output;
  const [video,voice]=inspect(preview);
  assert.equal(video.r_frame_rate,'15/1');
  timeline(preview,10);
  assert.deepEqual([video.codec_name,video.width,video.height,Number(video.nb_read_frames)],['vp8',640,320,150]);
  assert.deepEqual([voice.codec_name,voice.channels],['opus',1]);
  const [track]=inspect(command(['media','audio',sound]).output);
  assert.deepEqual([track.codec_name,track.channels,Number(track.sample_rate)],['opus',1,48000]);
  assert(Math.abs(Number(track.duration)-12)<0.1);
  assert.equal(digest(sound),sha);
  const silent=command(['media','preview',movie]).output;
  const streams=inspect(silent);
  assert.equal(streams.length,1);
  assert.deepEqual([streams[0].codec_name,streams[0].width,streams[0].height],['vp8',640,320]);
  timeline(silent,2);
  const broken=join(root,'invalid.mp4');
  writeFileSync(broken,'not video');
  const bad = join(root, 'bad.png');
  writeFileSync(bad, 'not a media file');
  const tooLarge=join(root,'oversize.mp4');
  writeFileSync(tooLarge,readFileSync(movie));
  truncateSync(tooLarge,64*1024*1024+1);
  const mislabeled=join(root,'mismatch.mp4');
  writeFileSync(mislabeled,readFileSync(image));
  const before = readdirSync(root);
  const originals=[image,movie,sound,broken,bad,tooLarge,mislabeled];
  const hashes=originals.map(digest);
  for(const action of ['thumbnail','audio','preview','probe']){
    for(const path of [broken,bad,tooLarge,mislabeled])
      assert.equal(run(['media',action,path]).status,1);
  }
  assert.deepEqual(originals.map(digest),hashes);
  for(const action of ['audio','preview']){
    for(const path of [broken,image])assert.equal(run(['media',action,path]).status,1);
  }
  assert.equal(run(['media','audio',movie]).status,1);
  assert.equal(run(['media', 'thumbnail', bad]).status, 1);
  assert.equal(run(['media', 'thumbnail', image, image]).status, 1);
  assert.equal(run(['media', 'thumbnail', 'https://invalid.example/fixture.png']).status, 1);
  assert.deepEqual(readdirSync(root), before);
  console.log('PASS bounded WebM and mono Opus, FFmpeg PNG and MP4 dimensions, duration, thumbnail resize, original integrity, unique outputs, malformed input and no partials');
}

try {
  console.log(JSON.stringify(platform));
  testAgents();
  if (env.POSTRAL_FFMPEG_DIR) testMedia(env.POSTRAL_FFMPEG_DIR);
  else console.log('SKIP media, set POSTRAL_FFMPEG_DIR to a reviewed installation');
} finally {
  for (const file of readdirSync(root)) unlinkSync(join(root, file));
  rmdirSync(root);
}
