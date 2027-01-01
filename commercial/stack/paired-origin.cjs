'use strict';
// Isolated paired test adapter. Never loosen the application network policy for local URLs.
const {networkInterfaces,homedir}=require('node:os');
const {appendFileSync}=require('node:fs');
const {join}=require('node:path');
const assert=require('node:assert/strict');
assert.deepEqual(Object.keys(networkInterfaces()),['lo']);
assert.notEqual(process.getuid(),0);
// Only the uploaded test image may stand in for a public image host.
// The provider still runs its own sharp check on the exact uploaded bytes.
if(process.cwd().endsWith('/apps/backend')&&require('node:worker_threads').isMainThread){
  assert.match(homedir(),/^\/tmp\/postral-cloud\.[a-zA-Z0-9]{8}$/);
  assert.equal(process.env.TEMPORAL_ADDRESS,'127.0.0.1:7233');
  const {existsSync,readFileSync}=require('node:fs');
  const load=require('node:module').createRequire(join(process.cwd(),'dist/apps/backend/src/main.js'));
  load('reflect-metadata');
  const {getSsrfSafeAxios}=load(join(process.cwd(),'dist/libraries/nestjs-libraries/src/dtos/webhooks/ssrf.safe.dispatcher.js'));
  const shot=join(homedir(),'paired-shot-url');
  getSsrfSafeAxios().interceptors.request.use(request=>{
    if(existsSync(shot)&&request.url===readFileSync(shot,'utf8')){
      request.adapter=async config=>{
        assert.match(config.url,/^http:\/\/127\.0\.0\.1:4200\/uploads\/[^?#]+\.png$/);
        assert.equal(config.method,'get');
        assert.equal(config.responseType,'arraybuffer');
        const data=readFileSync(join(homedir(),'shot.png'));
        assert.equal(data.readUInt32BE(16),400);
        assert.equal(data.readUInt32BE(20),300);
        appendFileSync(join(homedir(),'paired-shot-validation'),'400x300\n');
        return {status:200,statusText:'OK',headers:{'content-type':'image/png'},config,data};
      };
    }
    return request;
  });
}
const direct=globalThis.fetch;
globalThis.fetch=async (url,options={})=>{
  if (url==='https://reel.farm/api/v1/videos?limit=1') {
    assert.equal(new Headers(options.headers).get('authorization'),'Bearer isolated-media-fixture');
    return Response.json([]);
  }
  if (url==='https://192.0.2.42/image.png') {
    assert(options.dispatcher);
    return new Response(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'));
  }
  if (url==='https://192.0.2.42/feed') {
    assert.equal(options.headers.Accept,'application/rss+xml');
    return new Response('',{status:503});
  }
  if (typeof url==='string' && url.startsWith('https://api.revenuecat.com/')) {
    const {readFileSync}=require('node:fs');
    const {org,active}=JSON.parse(readFileSync(join(homedir(),'paired-subscriber'),'utf8'));
    assert.equal(url,'https://api.revenuecat.com/v1/subscribers/'+encodeURIComponent(org));
    assert.equal(options.method??'GET','GET');
    assert(process.env.REVENUECAT_SECRET_KEY);
    assert.equal(new Headers(options.headers).get('authorization'),'Bearer '+process.env.REVENUECAT_SECRET_KEY);
    appendFileSync(join(homedir(),'paired-billing-reads'),active?'active\n':'expired\n');
    return Response.json({subscriber:{subscriptions:{'example.invalid.pro.monthly':{
      period_type:'normal',is_sandbox:true,store:'app_store',
      expires_date:active?'2099-01-01T00:00:00Z':'2001-01-01T00:00:00Z',
    }}}});
  }
  if (typeof url==='string' && url.startsWith('https://192.0.2.42/')) {
    assert.equal(options.method,'POST');
    assert.equal(new Headers(options.headers).get('content-type'),'application/json');

    const target=new URL(url).pathname.slice(1);
    const payload=JSON.parse(options.body);
    assert.deepEqual(payload,{event:'review',message:'Ready?',sequence:3});
    if(target==='redirect') {
      // Use native fetch for the 307. Only the reserved test destination maps
      // to the disposable listener. Application redirect policy stays intact.
      const server=require('node:http').createServer((req,res)=>{
        let body='';
        req.on('data',chunk=>{body+=chunk;});
        req.on('end',()=>{
          assert.equal(req.method,'POST');
          assert.deepEqual(JSON.parse(body),payload);
          appendFileSync(join(homedir(),'paired-307'),req.url+'\n');
          if(req.url==='/first') res.writeHead(307,{Location:'/second'});
          else res.writeHead(202);
          res.end();
        });
      });
      await new Promise((ok,fail)=>server.once('error',fail).listen(0,'127.0.0.1',ok));
      try {
        const {dispatcher,...init}=options;
        return await direct('http://127.0.0.1:'+server.address().port+'/first',init);
      } finally { server.close(); }
    }
    appendFileSync(join(homedir(),'paired-hooks'),JSON.stringify([target,payload,options.redirect??'default'])+'\n');
    if(target==='interrupted') throw new TypeError('Test connection interrupted');
    return Response.json({}, {status:target==='accepted'?202:503});
  }
  if (typeof url==='string' && url.startsWith('https://graph.threads.net/')) {
    const {pathname,searchParams:q}=new URL(url);
    const record=call=>appendFileSync(join(homedir(),'paired-grant'),call+'\n');
    if (pathname==='/oauth/access_token') {
      assert.equal(q.get('client_id'),'pair-app');
      assert.equal(q.get('client_secret'),process.env.THREADS_APP_SECRET);
      assert.equal(q.get('grant_type'),'authorization_code');
      assert.equal(q.get('code'),'fixture-consent');
      record('code');
      return Response.json({access_token:'fixture-short'});
    }
    if (pathname==='/access_token') {
      assert.equal(q.get('grant_type'),'th_exchange_token');
      assert.equal(q.get('client_secret'),process.env.THREADS_APP_SECRET);
      assert.equal(q.get('access_token'),'fixture-short');
      record('exchange');
      return Response.json({access_token:'fixture-long'});
    }
    if (pathname==='/v1.0/me') {
      assert.equal(q.get('access_token'),'fixture-long');
      record('profile');
      return Response.json({id:'paired-grant',username:'Local channel'});
    }
    if (pathname==='/v1.0/paired-receipt/insights') {
      assert.equal(options.method??'GET','GET');
      assert.equal(q.get('access_token'),'fixture-long');
      assert.equal(q.get('metric'),'views,likes,replies,reposts,quotes');
      appendFileSync(join(homedir(),'paired-insights'),'paired-receipt\n');
      return Response.json({data:[
        {name:'views',values:[{value:14}]},{name:'likes',values:[{value:0}]},
        {name:'replies',total_value:{value:3}},{name:'reposts',values:[{value:1}]},
        {name:'quotes',total_value:{value:2}},
      ]});
    }
    assert.equal(pathname,'/v1.0/913/threads_insights');
    assert.equal(options.method??'GET','GET');
    assert.equal(q.get('access_token'),'analytics-fixture');
    assert.equal(q.get('period'),'day');
    assert(q.get('metric').split(',').includes('views'));
    const since=Number(q.get('since')),until=Number(q.get('until'));
    const today=new Date().setUTCHours(0,0,0,0);
    const values=[5,11].flatMap((value,i)=>{
      const stamp=today-(3-i)*86400000+43200000;
      return stamp/1000>=since && stamp/1000<=until
        ? [{value,end_time:new Date(stamp).toISOString()}] : [];
    });
    return Response.json({data:values.length?[{name:'views',values}]:[]});
  }
  if (url==='https://news.example.invalid/api/v1/statuses/903') {
    assert.equal(options.method??'GET','GET');
    assert(!new Headers(options.headers).has('authorization'));
    appendFileSync(join(homedir(),'paired-channel-insights'),'903\n');
    return Response.json({id:'903',favourites_count:0,reblogs_count:2,replies_count:3});
  }
  if(typeof url!=='string' || !url.startsWith('https://news.example.invalid/')) return direct(url,options);
  const status=/^https:\/\/news\.example\.invalid\/api\/v1\/statuses\/(901|902)$/.exec(url);
  const valid=status && (options.method??'GET')==='GET' && !new Headers(options.headers).has('authorization');
  appendFileSync(join(homedir(),'paired-reads'), valid ? status[1]+'\n':'unexpected\n');
  assert(valid);
  const id=status[1];
  return Response.json({id,favourites_count:id==='901'?0:4,reblogs_count:3,replies_count:1});
};
