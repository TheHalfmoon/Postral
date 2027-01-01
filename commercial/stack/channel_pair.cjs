'use strict';
// This module never delegates to a network client. Each call must match one fixture.
const assert=require('node:assert/strict');
// Run only on the disposable orchestrator. Leave normal HTTP, the
// application code, the SDK message builder and Axios serialization intact.
if(process.env.POSTRAL_CHAT_FIXTURE==='1' && require('node:worker_threads').isMainThread){
  const os=require('node:os');
  const {appendFileSync,readFileSync,existsSync}=require('node:fs');
  const {join}=require('node:path');
  const home=os.homedir();
  assert.match(home,/^\/tmp\/postral-cloud\.[a-zA-Z0-9]{8}$/);
  assert.deepEqual(Object.keys(os.networkInterfaces()),['lo']);
  assert.notEqual(process.getuid(),0);
  assert.equal(process.env.TEMPORAL_ADDRESS,'127.0.0.1:7233');
  assert.equal(process.env.TELEGRAM_TOKEN,'offline-telegram');
  const load=require('node:module').createRequire(join(process.cwd(),'dist/apps/orchestrator/src/main.js'));
  const emit=name=>appendFileSync(join(home,'paired-channels'),name+':publish\n');
  const verify=(name,fn)=>{
    try{
      const result=fn();
      emit(name);
      return result;
    }catch(error){
      appendFileSync(join(home,'paired-invalid'),name+'\n');
      throw error;
    }
  };
  load('reflect-metadata');
  const Bot=load('node-telegram-bot-api');
  Bot.prototype._request=async function(method,options){
    return verify('telegram',()=>{
      assert.equal(this.token,'offline-telegram');
      assert.equal(method,'sendMessage');
      assert.deepEqual(options.form,{chat_id:'-1005027',text:'Recording fixturechat اختبار',parse_mode:'HTML'});
      return {message_id:6027};
    });
  };
  const {getSsrfSafeAxios}=load(join(process.cwd(),'dist/libraries/nestjs-libraries/src/dtos/webhooks/ssrf.safe.dispatcher.js'));
  // Resolve the SDK's own Axios dependency, including pnpm's nested installation.
  // Exercise publishCast and its wire serializer before acknowledging a cast.
  const sdkAxios=require('node:module').createRequire(load.resolve('@neynar/nodejs-sdk'))('axios');
  sdkAxios.defaults.adapter=async config=>verify('wrapcast',()=>{
    const target=new URL(config.url,config.baseURL);
    assert.equal(target.origin,'https://api.neynar.com');
    assert.match(target.pathname,/^\/v2\/farcaster\/cast\/?$/);
    assert.equal(config.method,'post');
    assert.equal(config.headers.get('x-api-key'),'offline-neynar');
    const body=JSON.parse(config.data);
    assert.equal(body.signer_uuid,'recording-wrapcast');
    assert.equal(body.channel_id,'local');
    assert.equal(body.text,'Recording 530 اختبار');
    assert.deepEqual(body.embeds,[]);
    const data={success:true,cast:{hash:'0x'+'ab'.repeat(20),author:{username:'localnews',fid:530}}};
    return {data,status:200,statusText:'OK',headers:{},config};
  });
  const client=getSsrfSafeAxios();
  client.defaults.adapter=async config=>{
    const reply=data=>({data,status:200,statusText:'OK',headers:{},config});
    const shot=join(home,'paired-shot-url');
    if(existsSync(shot)&&config.url===readFileSync(shot,'utf8')){
      assert.equal(config.method,'get');
      assert.equal(config.responseType,'stream');
      appendFileSync(join(home,'paired-channels'),'dribbble:read\n');
      const data=require('node:stream').Readable.from([readFileSync(join(home,'shot.png'))]);
      return {...reply(data),headers:{'content-type':'image/png'}};
    }
    if(config.url==='https://api.dribbble.com/v2/shots'){
      const chunks=[];
      await require('node:stream/promises').pipeline(config.data,new (require('node:stream').Writable)({
        write(chunk,encoding,next){chunks.push(chunk);next();}
      }));
      return verify('dribbble',()=>{
        assert.equal(config.method,'post');
        assert.equal(config.headers.get('Authorization'),'Bearer recording-dribbble');
        const boundary=config.data.getBoundary();
        assert.equal(config.headers.get('Content-Type'),'multipart/form-data; boundary='+boundary);
        const parts=Buffer.concat(chunks).toString('latin1').split('--'+boundary);
        assert.equal(parts.length,5);
        const filename=readFileSync(shot,'utf8').split('/').at(-1);
        const [header,bytes]=parts[1].slice(2,-2).split(/\r\n\r\n(.*)/s);
        assert([filename,'shot.png'].some(name=>header===
          'Content-Disposition: form-data; name="image"; filename="'+name+'"\r\nContent-Type: image/png'));
        assert.deepEqual(Buffer.from(bytes,'latin1'),readFileSync(join(home,'shot.png')));
        assert.equal(parts[2].trim(),'Content-Disposition: form-data; name="title"\r\n\r\nLocal artwork');
        assert.equal(Buffer.from(parts[3].trim(),'latin1').toString('utf8'),
          'Content-Disposition: form-data; name="description"\r\n\r\nRecording 531 اختبار');
        return {status:201,statusText:'Created',headers:{location:'https://api.dribbble.com/v2/shots/6031'},config,data:{}};
      });
    }
    if(config.url==='https://www.moltbook.com/api/v1/posts'){
      return verify('moltbook',()=>{
        assert.equal(config.method,'post');
        assert.equal(config.headers.get('Authorization'),'Bearer recording-moltbook');
        assert.deepEqual(JSON.parse(config.data),{submolt:'localnews',title:'Recording 529 اختبار',
                                                  content:'Recording 529 اختبار'});
        return reply({success:true,post:{id:6029}});
      });
    }
    if(config.url==='https://discord.com/api/channels/8028/messages'){
      return verify('discord',()=>{
        assert.equal(config.method,'post');
        assert.equal(config.headers.get('Authorization'),'Bot offline-chat');
        const boundary=config.data.getBoundary();
        assert.equal(config.headers.get('Content-Type'),'multipart/form-data; boundary='+boundary);
        const parts=config.data.getBuffer().toString('utf8').split('--'+boundary);
        assert.equal(parts.length,3);
        const [field,value]=parts[1].trim().split('\r\n\r\n');
        assert.equal(field,'Content-Disposition: form-data; name="payload_json"');
        const payload=JSON.parse(value);
        assert.equal(payload.content,'Recording 528 اختبار');
        assert.deepEqual(payload.attachments??[],[]);
        return reply({id:'6028',channel_id:'8028',guild_id:'528',attachments:[]});
      });
    }
    return verify('unexpected-axios',()=>assert.fail('Unrecognized offline HTTP request'));
  };
}
let redditRefusedAt;
module.exports=(target,options,image,record)=>{
  const headers=new Headers(options.headers);
  const token=headers.get('Authorization');
  const check=(method,provider,label)=>{
    record(provider+':'+label);
    assert.equal(options.method||'GET',method);
  };
  if(target.origin==='https://graph.instagram.com'||
     (target.origin==='https://graph.facebook.com'&&!target.pathname.endsWith('/feed'))){
    const standalone=target.hostname==='graph.instagram.com';
    const provider=standalone?'instagram-standalone':'instagram';
    const account=standalone?'507':'506';
    const container=standalone?'7007':'7006';
    const receipt=standalone?'6007':'6006';
    const grant='recording-'+provider;
    const query=Object.fromEntries(target.searchParams);
    switch(target.pathname){
      case '/v25.0/'+account+'/media':
        check('POST',provider,'create');
        assert.deepEqual(query,{image_url:image,caption:'Recording '+account+' اختبار',
                                alt_text:'One pixel صورة',access_token:grant});
        return Response.json({id:container});
      case '/v25.0/'+container:
        check('GET',provider,'check');
        assert.deepEqual(query,{access_token:grant,fields:'status_code,status'});
        return Response.json({status_code:'FINISHED'});
      case '/v25.0/'+account+'/media_publish':
        check('POST',provider,'publish');
        assert.deepEqual(query,{creation_id:container,access_token:grant,field:'id'});
        return Response.json({id:receipt});
      case '/v25.0/'+receipt:
        check('GET',provider,'link');
        assert.deepEqual(query,{fields:'permalink',access_token:grant});
        return Response.json({permalink:'https://www.instagram.com/p/'+receipt+'/'});
    }
  }
  if(target.href==='https://api.x.com/2/tweets'){
    check('POST','x','publish');
    assert.equal(token,'Bearer recording-x');
    assert.deepEqual(JSON.parse(options.body),{text:'Recording 513 اختبار',made_with_ai:false,paid_partnership:false});
    return Response.json({data:{id:'6013',text:'Recording 513 اختبار'}},{status:201});
  }
  if(target.origin==='https://social.example.invalid'){
    const did='did:plc:abcdefghijklmnopqrstuvwx';
    // @atproto/xrpc encodes JSON with TextEncoder before calling fetch.
    const decode=()=>{
      assert(options.body instanceof Uint8Array);
      return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(options.body));
    };
    if(target.pathname==='/xrpc/com.atproto.server.createSession'){
      check('POST','bluesky','session');
      const data=decode();
      assert.equal(data.identifier,'local.example.invalid');
      assert.equal(data.password,'offline');
      return Response.json({did,handle:'local.example.invalid',active:true,
                            accessJwt:'recording-session',refreshJwt:'recording-refresh'});
    }
    assert.equal(target.pathname,'/xrpc/com.atproto.repo.createRecord');
    check('POST','bluesky','publish');
    assert.equal(token,'Bearer recording-session');
    const body=decode();
    assert.equal(body.repo,did);
    assert.equal(body.collection,'app.bsky.feed.post');
    assert.equal(body.record.$type,body.collection);
    assert.equal(body.record.text,'Recording 514 اختبار');
    assert(Number.isFinite(Date.parse(body.record.createdAt)));
    return Response.json({uri:'at://'+did+'/app.bsky.feed.post/3kftjoqu4hl2u',
                          cid:'bafyreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'});
  }
  if(target.href==='https://oauth.reddit.com/api/submit'){
    assert.equal(token,'Bearer recording-reddit');
    assert.equal(headers.get('Content-Type'),'application/x-www-form-urlencoded');
    assert.deepEqual(Object.fromEntries(options.body),{api_type:'json',title:'Local news',kind:'self',
                                                       text:'Recording 510 اختبار',sr:'local'});
    if(!redditRefusedAt){
      check('POST','reddit','rate');
      redditRefusedAt=performance.now();
      return Response.json({json:{errors:[['RATELIMIT','try later','ratelimit']]}});
    }
    check('POST','reddit','publish');
    // A failed write is eligible for another attempt only after an explicit
    // rate refusal and a durable timer. An immediate duplicate is a failure.
    assert(performance.now()-redditRefusedAt>=15000);
    return Response.json({json:{errors:[],data:{id:'rc610',url:'https://www.reddit.com/r/local/comments/rc610/'}}});
  }
  if(target.origin==='https://slack.com'){
    assert.equal(token,'Bearer recording-slack');
    if(target.pathname==='/api/conversations.join'){
      check('POST','slack','join');
      assert.deepEqual(JSON.parse(options.body),{channel:'C811'});
      return Response.json({ok:true});
    }
    if(target.pathname==='/api/chat.postMessage'){
      check('POST','slack','publish');
      const message=JSON.parse(options.body);
      assert.equal(message.channel,'C811');
      assert.equal(message.username,'recording-slack');
      assert.deepEqual(message.blocks,[{type:'section',text:{type:'mrkdwn',text:'Recording 511 اختبار'}}]);
      return Response.json({ok:true,ts:'1700000000.000611',channel:'C811'});
    }
    check('GET','slack','link');
    assert.equal(target.pathname+target.search,'/api/chat.getPermalink?channel=C811&message_ts=1700000000.000611');
    return Response.json({ok:true,permalink:'https://local.slack.com/archives/C811/p1700000000000611'});
  }
  if(target.href==='https://api.medium.com/v1/users/518/posts'){
    check('POST','medium','publish');
    assert.equal(token,'Bearer recording-medium');
    assert.deepEqual(JSON.parse(options.body),{title:'Local news',contentFormat:'markdown',
      content:'Recording 518 اختبار',tags:['local'],publishStatus:'public'});
    return Response.json({data:{id:'6018',url:'https://medium.com/@fixture/local-news-6018'}},{status:201});
  }
  if(target.origin==='https://blog.example.invalid'){
    assert.equal(token,'Basic '+Buffer.from('author:offline').toString('base64'));
    if(target.pathname==='/wp-json/wp/v2/types'){
      check('GET','wordpress','types');
      return Response.json({post:{rest_base:'posts',name:'Posts'},page:{rest_base:'pages',name:'Pages'}});
    }
    check('POST','wordpress','publish');
    assert.equal(target.pathname,'/wp-json/wp/v2/posts');
    assert.deepEqual(JSON.parse(options.body),{title:'Local news',content:'Recording 519 اختبار',
      slug:'local-news',status:'publish',categories:[7],tags:[9]});
    return Response.json({id:6019,link:'https://blog.example.invalid/local-news/'},{status:201});
  }
  if(target.href==='https://gql-beta.hashnode.com/'){
    check('POST','hashnode','publish');
    assert.equal(token,'recording-hashnode');
    const {query}=JSON.parse(options.body);
    assert.match(query,/mutation\s*\{\s*publishPost\s*\(/);
    assert.match(query,/publicationId:\s*"8020"/);
    assert.match(query,/title:\s*"Local news"/);
    assert.match(query,/contentMarkdown:\s*"Recording 520 اختبار"/);
    assert.match(query,/slug:\s*"javascript"/);
    return Response.json({data:{publishPost:{post:{id:'6020',url:'https://fixture.hashnode.dev/local-news'}}}});
  }
  if(target.href==='https://api.whop.com/api/v1/forum_posts'){
    check('POST','whop','publish');
    assert.equal(token,'Bearer recording-whop');
    assert.deepEqual(JSON.parse(options.body),{experience_id:'exp_local',title:'Local news',
                                              content:'Recording 521 اختبار'});
    return Response.json({id:'post_local'},{status:201});
  }
  if(target.href==='https://api.tumblr.com/v2/blog/fixtureblog/posts'){
    check('POST','tumblr','publish');
    assert.equal(token,'Bearer recording-tumblr');
    assert.deepEqual(JSON.parse(options.body),{
      content:[{type:'text',subtype:'heading1',text:'Local news'},
               {type:'text',text:'Recording fixtureblog اختبار'}],
      state:'published',tags:'local,news'});
    return Response.json({response:{id_string:'9007199254741022'}},{status:201});
  }
  if(target.origin==='https://community.example.invalid'){
    if(target.pathname==='/api/v3/user/login'){
      check('POST','lemmy','login');
      assert.equal(token,null);
      assert.deepEqual(JSON.parse(options.body),{username_or_email:'local-author',password:'offline'});
      return Response.json({jwt:'offline-community-session'});
    }
    check('POST','lemmy','publish');
    assert.equal(target.pathname,'/api/v3/post');
    assert.equal(token,'Bearer offline-community-session');
    assert.deepEqual(JSON.parse(options.body),{community_id:8023,name:'Local news',
                                               body:'Recording 523 اختبار',nsfw:false});
    return Response.json({post_view:{post:{id:6023}}});
  }
  if(target.href==='https://api.vk.ru/method/wall.post?v=5.251&access_token=recording-vk&client_id=local-vk'){
    check('POST','vk','publish');
    assert.deepEqual([...options.body],[['message','Recording 524 اختبار']]);
    return Response.json({response:{post_id:6024}});
  }
  if(target.href==='https://api.twitch.tv/helix/chat/messages'){
    check('POST','twitch','publish');
    assert.equal(headers.get('Client-Id'),'local-chat');
    assert.equal(token,'Bearer recording-twitch');
    assert.deepEqual(JSON.parse(options.body),{broadcaster_id:'525',sender_id:'525',
                                              message:'Recording 525 اختبار'});
    return Response.json({data:[{message_id:'chat-6025',is_sent:true}]});
  }
  if(target.href==='https://api2.skool.com/posts?follow=true'){
    check('POST','skool','publish');
    // Only synthetic fields from the temporary worker fixture, no browser profile.
    assert.equal(headers.get('Cookie'),'auth_token=offline-only; client_id=fixture-only');
    assert.deepEqual(JSON.parse(options.body),{post_type:'generic',group_id:'group-local',metadata:{
      title:'Local news',content:'Recording 526 اختبار',attachments:'',labels:'local',action:0,video_ids:''}});
    return Response.json({id:'6026',name:'local-news'});
  }
  if(target.href==='https://discord.com/api/guilds/528/channels'){
    check('GET','discord','guild');
    assert.equal(token,'Bot offline-chat');
    return Response.json([{id:'8028',guild_id:'528',name:'local-news',type:0}]);
  }
  if(target.href==='https://dev.to/api/articles'){
    check('POST','devto','publish');
    assert.equal(headers.get('api-key'),'recording-devto');
    assert.deepEqual(JSON.parse(options.body),{article:{title:'Local news',tags:[],published:true,
                                                       body_markdown:'Recording 512 اختبار'}});
    return Response.json({id:6012,url:'https://dev.to/local/test-6012',user:{user_id:512}},{status:201});
  }
  if(target.href==='https://api.pinterest.com/v5/user_account'){
    check('GET','pinterest','owner');
    assert.equal(token,'Bearer recording-pinterest');
    return Response.json({id:'508'});
  }
  if(target.href==='https://api.pinterest.com/v5/pins'){
    check('POST','pinterest','publish');
    assert.equal(token,'Bearer recording-pinterest');
    assert.deepEqual(JSON.parse(options.body),{description:'Recording 508 اختبار',
       board_id:'8008',alt_text:'One pixel صورة',media_source:{source_type:'image_url',url:image}});
    return Response.json({id:'6008',board_id:'8008'},{status:201});
  }
  if(target.origin==='https://letters.example.invalid'){
    assert.equal(token,'Basic '+Buffer.from('fixture:offline').toString('base64'));
    if(target.pathname==='/api/campaigns'){
      check('POST','listmonk','create');
      const {body,...fields}=JSON.parse(options.body);
      assert.deepEqual(fields,{name:'local-news',type:'regular',content_type:'html',subject:'Local news',lists:[8009]});
      assert(body.includes('<p>Recording 509 اختبار</p>'));
      assert(body.includes('<img src="'+image+'" alt="One pixel صورة">'));
      return Response.json({data:{id:6009,uuid:'campaign-6009'}});
    }
    assert.equal(target.pathname,'/api/campaigns/6009/status');
    check('PUT','listmonk','start');
    assert.deepEqual(JSON.parse(options.body),{status:'running'});
    return Response.json({data:{status:'running'}});
  }
  assert.equal(options.method,'POST');
  if (target.href==='https://api.linkedin.com/rest/posts') {
    const page=token==='Bearer recording-linkedin-page';
    const provider=page?'linkedin-page':'linkedin';
    record(provider);
    assert.equal(token,'Bearer recording-'+provider);
    assert.equal(headers.get('LinkedIn-Version'),'202611');
    assert.equal(headers.get('X-Restli-Protocol-Version'),'2.0.0');
    assert.deepEqual(JSON.parse(options.body),{
      author:page?'urn:li:organization:502':'urn:li:person:501',
      commentary:page?'Recording 502 اختبار':'Recording 501 اختبار',
      visibility:'PUBLIC',
      distribution:{feedDistribution:'MAIN_FEED',targetEntities:[],thirdPartyDistributionChannels:[]},
      lifecycleState:'PUBLISHED',isReshareDisabledByAuthor:false,
    });
    return new Response(null,{status:201,headers:{'x-restli-id':page?'urn:li:share:6002':'urn:li:share:6001'}});
  }
  if(target.href==='https://graph.facebook.com/v25.0/503/feed?access_token=recording-facebook&fields=id,permalink_url') {
    record('facebook');
    assert.deepEqual(JSON.parse(options.body),{message:'Recording 503 اختبار',published:true});
    return Response.json({id:'503_6003',permalink_url:'https://www.facebook.com/503/posts/6003'});
  }
  if(target.href==='https://news.example.invalid/api/v1/statuses'){
    record('mastodon');
    assert.equal(token,'Bearer recording-mastodon');
    assert.match(headers.get('Idempotency-Key'),/^.+-.{5}$/);
    assert.deepEqual([...options.body],[['status','Recording 504 اختبار'],['visibility','public']]);
    return Response.json({id:'903'});
  }
  if(target.href==='https://mybusiness.googleapis.com/v4/accounts/505/locations/705/localPosts'){
    record('gmb');
    assert.equal(token,'Bearer recording-gmb');
    assert.match(image,/^http:\/\/127\.0\.0\.1:4200\/uploads\/.*\.png$/);
    assert.deepEqual(JSON.parse(options.body),{languageCode:'en',summary:'Recording 705 اختبار',
        topicType:'STANDARD',media:[{mediaFormat:'PHOTO',sourceUrl:image}]});
    return Response.json({name:'accounts/505/locations/705/localPosts/6005',
                          searchUrl:'https://example.invalid/local/6005',state:'LIVE'});
  }
  record('unexpected');
  throw Error('Unexpected synthetic publishing request');
};
