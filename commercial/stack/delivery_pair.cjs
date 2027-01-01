'use strict';
// Preloaded only on a disposable worker under run.sh. No fetch fallback for external hosts.
const {networkInterfaces,homedir}=require('node:os');
const {appendFileSync,readFileSync}=require('node:fs');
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
  if(target.hostname==='127.0.0.1'&&!target.pathname.endsWith('.mp4')) return direct(input,options);
  try{
    // BskyAgent sends a Request after attaching authorization. Read what
    // fetch would transmit, including any overrides supplied in init.
    if(target.origin==='https://social.example.invalid'){
      // XRPC can use URL plus lowercase method or an authenticated
      // Request from a separate fetch implementation. Reconstruct the
      // wire request so that standard fetch method normalization applies.
      const method=options.method??input?.method;
      const headers=options.headers??input?.headers;
      const body=options.body??input?.body;
      const req=new Request(target,{method,headers,body,duplex:'half'});
      const bytes=new Uint8Array(await req.arrayBuffer());
      const label=['POST','GET','PUT'].includes(req.method)?req.method:'other';
      const shape=[label,input?.url?'request':'url',bytes.length?'body':'empty',
                   req.headers.has('authorization')?'auth':'anonymous'];
      appendFileSync(join(homedir(),'paired-xrpc'),shape.join(' ')+'\n');
      options={method:req.method,headers:req.headers,body:bytes};
    }
    return await dispatch(target,options);
  }catch(error){
    // Some providers recover from an ambiguous transfer by checking status.
    // A caught invalid fixture request must still fail the entire run.
    const site=error?.stack?.match(/(?:channel|video|delivery)_pair\.cjs:\d+:/)?.[0]||'unknown';
    appendFileSync(join(homedir(),'paired-invalid'),site+'\n');
    throw error;
  }
};
async function dispatch(target,options){
  if(['127.0.0.1','www.googleapis.com','open.tiktokapis.com','upload.tiktokapis.com','business-api.tiktok.com'].includes(target.hostname)){
    return require('./video_pair.cjs')(target,options,
      label=>appendFileSync(join(homedir(),'paired-channels'),label+'\n'));
  }
  if(target.origin!=='https://graph.threads.net'){
    const image=readFileSync(join(homedir(),'paired-channel-image'),'utf8');
    return require('./channel_pair.cjs')(target,options,image,
      label=>appendFileSync(join(homedir(),'paired-channels'),label+'\n'));
  }
  const query=target.searchParams;
  const method=options.method||'GET';
  const {kind,url}=JSON.parse(readFileSync(join(homedir(),'paired-target'),'utf8'));
  assert(['text','image','video','declined'].includes(kind));
  const format=kind==='declined'?'video':kind;
  const suffix=kind==='text'?'':'-'+kind;
  const container='paired-container'+suffix,receipt='paired-receipt'+suffix;
  switch(target.pathname){
    case '/v1.0/paired-grant/threads':
      record('create');
      assert.equal(method,'POST');
      const params=kind==='text'?options.body:query;
      assert.equal(params.get('media_type'),format.toUpperCase());
      assert.equal(params.get('text'),'Local only · اختبار'+suffix);
      assert.equal(params.get('access_token'),'fixture-long');
      if(kind!=='text'){
        assert.equal(params.get(format+'_url'),url);
        assert.match(url,/^http:\/\/127\.0\.0\.1:4200\/uploads\//);
        assert(!params.has(format==='video'?'image_url':'video_url'));
      }
      return Response.json({id:container});
    case '/v1.0/'+container:
      record('status');
      assert.equal(method,'GET');
      assert.equal(query.get('fields'),'status,error_message');
      assert.equal(query.get('access_token'),'fixture-long');
      if(kind==='declined') return Response.json({status:'ERROR',error_message:'Invalid video dimensions'});
      return Response.json({status:'FINISHED'});
    case '/v1.0/paired-grant/threads_publish':
      record('publish');
      assert.equal(method,'POST');
      assert.equal(query.get('creation_id'),container);
      assert.equal(query.get('access_token'),'fixture-long');
      return Response.json({id:receipt});
    case '/v1.0/'+receipt:
      record('permalink');
      assert.equal(method,'GET');
      assert.equal(query.get('fields'),'id,permalink');
      assert.equal(query.get('access_token'),'fixture-long');
      return Response.json({id:receipt,permalink:'https://example.invalid/'+receipt});
    default:
      record('unexpected');
      throw Error('Unexpected request to the controlled provider');
  }
};
