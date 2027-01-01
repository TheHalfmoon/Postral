'use strict';
// Preloaded only on a disposable worker under run.sh. No fetch fallback for external hosts.
const {networkInterfaces,homedir}=require('node:os');
const {appendFileSync}=require('node:fs');
const {join}=require('node:path');
const assert=require('node:assert/strict');
assert.deepEqual(Object.keys(networkInterfaces()),['lo']);
assert.notEqual(process.getuid(),0);
assert.equal(process.env.TEMPORAL_ADDRESS,'127.0.0.1:7233');
assert.equal(process.env.THREADS_APP_ID,'pair-app');
assert.match(homedir(),/^\/tmp\/postral-cloud\.[a-zA-Z0-9]{8}$/);
const record=kind=>appendFileSync(join(homedir(),'paired-delivery'),kind+'\n');
const direct=globalThis.fetch;
globalThis.fetch=async (input,options={})=>{
  const target=new URL(input?.url||input);
  if(target.hostname==='127.0.0.1') return direct(input,options);
  assert.equal(target.origin,'https://graph.threads.net');
  const query=target.searchParams;
  const method=options.method||'GET';
  switch(target.pathname){
    case '/v1.0/paired-grant/threads':
      record('create');
      assert.equal(method,'POST');
      assert.equal(options.body.get('media_type'),'TEXT');
      assert.equal(options.body.get('text'),'Local only · اختبار');
      assert.equal(options.body.get('access_token'),'fixture-long');
      return Response.json({id:'paired-container'});
    case '/v1.0/paired-container':
      record('status');
      assert.equal(method,'GET');
      assert.equal(query.get('fields'),'status,error_message');
      assert.equal(query.get('access_token'),'fixture-long');
      return Response.json({status:'FINISHED'});
    case '/v1.0/paired-grant/threads_publish':
      record('publish');
      assert.equal(method,'POST');
      assert.equal(query.get('creation_id'),'paired-container');
      assert.equal(query.get('access_token'),'fixture-long');
      return Response.json({id:'paired-receipt'});
    case '/v1.0/paired-receipt':
      record('permalink');
      assert.equal(method,'GET');
      assert.equal(query.get('fields'),'id,permalink');
      assert.equal(query.get('access_token'),'fixture-long');
      return Response.json({id:'paired-receipt',permalink:'https://example.invalid/paired-receipt'});
    default:
      record('unexpected');
      throw Error('Unexpected request to the controlled provider');
  }
};
