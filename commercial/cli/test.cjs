'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const {execFile} = require('node:child_process');
const {promisify} = require('node:util');
const path = require('node:path');

test('workspace reads stay on the configured origin and reject unsafe arguments', async t => {
  const calls = [];
  let status = 200;
  const server = http.createServer((req, res) => {
    calls.push([req.method, req.url, req.headers.authorization]);
    if (status === 307) res.setHeader('Location', '/unexpected');
    res.writeHead(status, {'Content-Type':'application/json'});
    res.end(status === 200 ? '{"ok":true}' : '{"private":"withheld"}');
  });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  t.after(() => server.close());
  const env = {POSTRAL_API_ORIGIN:'http://127.0.0.1:' + server.address().port,
               POSTRAL_ACCESS_TOKEN:'isolated-test-grant'};
  const run = (...args) => promisify(execFile)(process.execPath,
    [path.join(__dirname,'postral.cjs'),...args], {env,timeout:10000});
  for (const [args, route] of [
    [['me'],'me'], [['connected'],'is-connected'], [['groups'],'groups'],
    [['notifications','0'],'notifications?page=0'], [['settings','linked-1'],'integration-settings/linked-1'],
    [['missing','post_1'],'posts/post_1/missing'], [['post-analytics','post_1','7'],'analytics/post/post_1?date=7'],
    [['media','2'],'media?page=2'], [['media-status','x_4-2'],'media/x_4-2/status'],
    [['clips','1'],'clipping?page=1'], [['clip','clip-1'],'clipping/clip-1']
  ]) {
    const {stdout,stderr} = await run(...args);
    assert.equal(stderr,'');
    assert.deepEqual(JSON.parse(stdout),{ok:true});
    assert.deepEqual(calls.splice(0),[['GET','/public/v1/'+route,env.POSTRAL_ACCESS_TOKEN]]);
  }
  for (const args of [['media','0'],['media','1&search=x'],['media-status','../me'],
    ['missing','../post'],['notifications','-1'],['notifications','1&extra'],['settings','x/1'],
    ['post-analytics','p','999'],['post-analytics','p?1','30'],['clip','a%2fb'],['groups','extra'],['connected','extra'],['me','extra']]) {
    await assert.rejects(run(...args), e => e.code===2 && !e.stdout && !e.stderr.includes(env.POSTRAL_ACCESS_TOKEN));
  }
  assert.equal(calls.length,0);
  for (status of [307,401,403,500]) {
    await assert.rejects(run('me'), e => e.code===({307:2,401:3,403:3,500:1})[status]
      && !e.stdout && !e.stderr.includes('withheld') && !e.stderr.includes(env.POSTRAL_ACCESS_TOKEN));
    assert.deepEqual(calls.splice(0),[['GET','/public/v1/me',env.POSTRAL_ACCESS_TOKEN]]);
  }
});
