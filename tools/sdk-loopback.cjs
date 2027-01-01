'use strict';
// Run both complete SDK modules with the same real node-fetch runtime.
// A disposable receiver holds only synthetic data and never forwards requests.
const assert = require('node:assert/strict');
const http = require('node:http');
const {once} = require('node:events');
const {execFileSync} = require('node:child_process');
const {readFileSync} = require('node:fs');
const {pathToFileURL} = require('node:url');
const {runInNewContext} = require('node:vm');
const ts = require('typescript');
const sdk = 'apps/sdk/src/index.ts';
const tree = '6f77abbb596cc4581063bd4926987b94f358d8b0';

async function exercise(source, transport, configured = false) {
  const calls = [], posts = [], uploads = [];
  const key = 'synthetic-local-fixture';
  const denied = {error:'access revoked'};
  const channels = [{id:'fixture',providerIdentifier:'threads'}];
  let revoked = false;
  const server = http.createServer(async(req,res)=>{
    const url = new URL(req.url,origin);
    const route = req.method + ' ' + url.pathname;
    const data = [];
    for await(const chunk of req) data.push(chunk);
    const bytes = Buffer.concat(data);
    const reply = (status,value) => {
      res.writeHead(status,{'Content-Type':'application/json'});
      res.end(JSON.stringify(value));
    };
    calls.push([route,url.search,bytes.length>0]);
    if (revoked || req.headers.authorization!==key) return reply(401,denied);
    if (route==='GET /public/v1/integrations') return reply(200,channels);
    if (route==='GET /public/v1/posts') return reply(200,{posts,filters:Object.fromEntries(url.searchParams)});
    if (route==='POST /public/v1/upload') {
      const form = await new Response(bytes,{headers:{'content-type':req.headers['content-type']}}).formData();
      const file = form.get('file');
      uploads.push({name:file.name,type:file.type,hex:Buffer.from(await file.arrayBuffer()).toString('hex')});
      return reply(201,{id:'image-'+uploads.length});
    }
    if (route==='POST /public/v1/posts') {
      const post = {id:'post-1',...JSON.parse(bytes)};
      posts.push(post);
      return reply(201,post);
    }
    if (route==='DELETE /public/v1/posts/post-1' && posts.length) return reply(200,posts.pop());
    reply(404,{error:'missing'});
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin = 'http://127.0.0.1:'+server.address().port;
  try {
    const exports = {};
    const compiled = ts.transpileModule(source,{compilerOptions:{
      target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true
    }}).outputText;
    const env = {};
    runInNewContext(compiled,{Blob,URL,URLSearchParams,process:{env},exports,require(name){
      assert.equal(name,'node-fetch');
      return {__esModule:true,FormData:transport.FormData,default:(url,init)=>{
        assert.equal(new URL(url).origin,origin);
        return transport.default(url,{...init,redirect:'error'});
      }};
    }},{timeout:2000});
    let api;
    if (configured) {
      for (const endpoint of [undefined,'','relative','https:///invalid','http://example.invalid',
        origin+'/path?query',origin+'#fragment','https://user:secret@example.invalid','https://example.invalid\\path']) {
        assert.throws(()=>exports.createConfiguredClient(key,endpoint),/^Error: Set POSTRAL_API_ORIGIN/);
      }
      env.POSTRAL_API_ORIGIN='not configured';
      assert.throws(()=>exports.createConfiguredClient(key),/POSTRAL_API_ORIGIN/);
      assert.equal(exports.createConfiguredClient(key,'https://example.invalid/api/')._path,'https://example.invalid/api');
      assert.equal(calls.length,0);
      env.POSTRAL_API_ORIGIN=origin+'/';
      api=exports.createConfiguredClient(key);
    } else {
      api = new exports.default(key,origin);
    }
    assert.deepEqual(Object.getOwnPropertyNames(exports.default.prototype).sort(),
      ['constructor','deletePost','integrations','post','postList','upload']);
    assert.deepEqual(await api.integrations(),channels);
    const filters={customer:'فريق + Tests & review',page:0,includeAttachments:false,skip:null};
    const empty={posts:[],filters:{customer:filters.customer,page:'0',includeAttachments:'false'}};
    assert.deepEqual(await api.postList(filters),empty);
    for (const [extension,type] of [['png','image/png'],['jpg','image/jpeg'],['jpeg','image/jpeg'],['gif','image/gif']]) {
      const sample=Buffer.from([0,1,128,255,uploads.length]);
      const next=uploads.length+1;
      assert.deepEqual(await api.upload(sample,extension),{id:'image-'+next});
      assert.deepEqual(uploads.at(-1),{name:extension,type,hex:sample.toString('hex')});
    }
    const draft={type:'draft',posts:[{integration:{id:'fixture'},value:[{content:'Hello مرحبا',image:[{id:'image-1'}]}]}]};
    const saved={id:'post-1',...draft};
    assert.deepEqual(await api.post(draft),saved);
    assert.deepEqual(await api.postList(filters),{...empty,posts:[saved]});
    const removed=await api.deletePost(saved.id);
    assert.equal(removed.status,200);
    assert.deepEqual(await removed.json(),saved);
    const missing=await api.deletePost(saved.id);
    assert.equal(missing.status,404);
    assert.deepEqual(await missing.json(),{error:'missing'});
    assert.deepEqual(await api.postList(filters),empty);
    revoked=true;
    for (const run of [()=>api.post(draft),()=>api.postList(filters),
      ()=>api.integrations(),()=>api.upload(Buffer.from('denied'),'png')]) assert.deepEqual(await run(),denied);
    const rejected=await api.deletePost(saved.id);
    assert.equal(rejected.status,401);
    assert.deepEqual(await rejected.json(),denied);
    assert.equal(posts.length,0);
    assert.equal(uploads.length,4);
    assert.equal(calls.length,16);
    return {calls,uploads};
  } finally {
    server.close();
    server.closeAllConnections();
    await once(server,'close');
  }
}

(async()=>{
  const transport=await import(pathToFileURL(require.resolve('node-fetch')).href);
  const before=execFileSync('git',['show',tree+':'+sdk],{encoding:'utf8'});
  const reference=await exercise(before,transport);
  const current=await exercise(readFileSync(sdk,'utf8'),transport);
  assert.deepEqual(current,reference);
  const configured=await exercise(readFileSync(sdk,'utf8'),transport,true);
  assert.deepEqual(configured,reference);
  console.log('PASS migrated SDK configured base, explicit override, invalid settings and 16 loopback requests');
  console.log('PASS paired SDK loopback • five methods, 16 requests per version, multipart bytes, deletion, revoked access');
})().catch(error=>{console.error(error);process.exitCode=1;});
