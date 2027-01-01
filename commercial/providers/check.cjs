'use strict';
const assert = require('node:assert/strict');
const {readFileSync, writeFileSync} = require('node:fs');
const {resolve} = require('node:path');
const {fixture, BadBody, RefreshToken, Disconnect, inputs, members, instant} = require('./adapters.cjs');

let escaped = 0;
globalThis.fetch = () => { escaped++; throw Error('Host fetch forbidden'); };
const fake = 'fixture-only';
const message = 'Draft + 5% & مسودة';
const profile = {internalId: '104', profile: 'fixture'};
const item = (props = {}) => [{id: 'draft-a', message, settings: {}, ...props}];
const reply = (body, status = 200, headers) => ({body, status, headers});
const clone = data => JSON.parse(JSON.stringify(data));
const eq = (actual, expected) => assert.deepEqual(clone(actual), expected);
const metrics = list => Object.fromEntries(list.map(row => [row.label, row.data[0]?.total]));
const day = instant.slice(0, 10);
const results = {};
let pendingCase;
let total = 0;
async function check(id, scenario, responses, run, overrides) {
  pendingCase = id + ' / ' + scenario;
  const ctx = fixture(id, responses, overrides);
  await run(ctx.adapter, ctx.calls, ctx.delays);
  ctx.done();
  assert.equal(escaped, 0);
  results[id] ??= {scope: 'isolated adapter methods', sandboxVerified: false, liveVerified: false,
    checks: []};
  results[id].checks.push({scenario, inMemoryFetchCalls: ctx.calls.length});
  total++;
}
function route(call, method, address, params = {}) {
  assert.equal(call.method, method);
  assert.equal(call.url.origin + call.url.pathname, address);
  assert.deepEqual([...call.url.searchParams].sort(), Object.entries(params).sort());
}
function bearer(call) { assert.equal(call.headers.Authorization, 'Bearer ' + fake); }
async function prepare(provider, posts = item()) {
  const [result] = await provider.postPending(profile.internalId, fake, posts, profile);
  assert.equal(result.id, posts[0].id);
  assert.equal(result.status, 'pending');
  return clone(result.pendingData);
}
async function arm(provider, posts = item()) {
  const initial = await prepare(provider, posts);
  const checked = await provider.checkPostStatus(fake, initial, profile);
  assert.equal(checked.status, 'ready');
  const armed = await provider.finalizePost(fake, clone(checked.pendingData), profile);
  assert.equal(armed.status, 'pending');
  assert.equal(armed.pendingData.attempting, true);
  assert.equal(armed.pendingData.confirmed, false);
  const witnessed = await provider.checkPostStatus(fake, clone(armed.pendingData), profile);
  assert.equal(witnessed.status, 'ready');
  assert.equal(witnessed.pendingData.confirmed, true);
  return clone(witnessed.pendingData);
}

async function facebook() {
  const test=(...args)=>check('facebook',...args);
  const graph='https://graph.facebook.com/v25.0/';
  const token={access_token:fake};
  const fields={...token,fields:'id,permalink_url'};
  const permalink='https://www.facebook.com/104/posts/510';
  const receipt=reply({id:'104_510',permalink_url:permalink});
  const expected=[{id:'draft-a',postId:'104_510',releaseURL:permalink,status:'success'}];
  const publish=(p,props)=>p.postPending('104',fake,item(props),profile);
  const photo='https://media.invalid/image.png?size=1200&x=1';
  await test('page feed includes bilingual text, link and Graph receipt',[receipt],async(p,calls)=>{
    const url='https://article.invalid/guide';
    eq(await publish(p,{settings:{url}}),expected);
    route(calls[0],'POST',graph+'104/feed',fields);
    eq(JSON.parse(calls[0].body),{message,link:url,published:true});
  });
  await test('feed ID supplies a page-bound link when the permalink is absent',
    [reply({id:'104_510'})],async p=>eq(await publish(p),expected));
  for (const [name,body,props] of [
    ['missing feed ID',{},{}],['another page ID',{id:'999_510'},{}],
    ['missing photo ID',{},{media:[{path:photo}]}],
    ['missing video ID',{},{media:[{path:'https://media.invalid/movie.mp4'}]}],
  ]) {
    await test(name+' refuses completion without another mutation',
      [reply({...body,privateDetail:'synthetic-detail'})],async p=>{
        await assert.rejects(publish(p,props),error=>{
          assert(error instanceof BadBody);
          assert.match(error.message,/receipt/i);
          assert(!JSON.stringify(error.details).includes('synthetic-detail'));
          return true;
        });
      });
  }
  const preset={settings:{text_format_preset_id:'12'}};
  await test('ambiguous server failure does not replay a preset post',
    [reply({error:{code:1,message:'Unknown Error'}},500)],async(p,calls)=>{
      await assert.rejects(publish(p,preset),BadBody);
      route(calls[0],'POST',graph+'104/feed',fields);
      eq(JSON.parse(calls[0].body),{message,published:true,text_format_preset_id:'12'});
    });
  await test('explicit code 100 background rejection retries once as plain text',
    [reply({error:{code:100,message:'Invalid text_format_preset_id'}},400),receipt],async(p,calls)=>{
      eq(await publish(p,preset),expected);
      for(const call of calls) route(call,'POST',graph+'104/feed',fields);
      eq(JSON.parse(calls[0].body),{message,published:true,text_format_preset_id:'12'});
      eq(JSON.parse(calls[1].body),{message,published:true});
    });
  for(const count of [1,2]) {
    const media=[{path:photo},{path:'https://media.invalid/second.jpg'}].slice(0,count);
    const uploads=media.map((_,i)=>({id:String(600+i)}));
    await test('stage '+count+' unpublished photo(s) and preserve attachment order',
      [...uploads.map(u=>reply(u)),receipt],async(p,calls)=>{
        eq(await publish(p,{media,settings:{text_format_preset_id:'12'}}),expected);
        for (const [i,entry] of media.entries()) {
          route(calls[i],'POST',graph+'104/photos',token);
          eq(JSON.parse(calls[i].body),{url:entry.path,published:false});
        }
        route(calls[count],'POST',graph+'104/feed',fields);
        eq(JSON.parse(calls[count].body),{message,published:true,
          attached_media:uploads.map(u=>({media_fbid:u.id}))});
      });
  }
  await test('uppercase MP4 targets videos with title and returns a reel link',[reply({id:'710'})],
    async(p,calls)=>{
      const path='https://media.invalid/clip.MP4?variant=2';
      eq(await publish(p,{media:[{path}],settings:{title:'Title'}}),[
        {id:'draft-a',postId:'710',releaseURL:'https://www.facebook.com/reel/710',status:'success'}]);
      route(calls[0],'POST',graph+'104/videos',fields);
      eq(JSON.parse(calls[0].body),{file_url:path,description:message,title:'Title',published:true});
    });
  const story={settings:{post_type:'story',made_with_ai:true},media:[{path:photo}]};
  async function witness(p) {
    const pending=await prepare(p,item(story));
    const first=await p.checkPostStatus(fake,pending,profile);
    assert.equal(first.status,'ready');
    const armed=await p.finalizePost(fake,clone(first.pendingData),profile);
    assert.equal(armed.status,'pending');
    assert.equal(armed.pendingData.attempting,0);
    assert.equal(armed.pendingData.confirmed,false);
    const ready=await p.checkPostStatus(fake,clone(armed.pendingData),profile);
    assert.equal(ready.status,'ready');
    assert.equal(ready.pendingData.confirmed,true);
    return clone(ready.pendingData);
  }
  await test('story media requirement, witnessed intent, AI disclosure and receipt',
    [reply({id:'812'}),reply({post_id:'813'})],async(p,calls)=>{
      assert.match(await p.checkValidity([[]],story.settings),/at least one media/);
      const pending=await witness(p);
      assert.equal(calls.length,1);
      route(calls[0],'POST',graph+'104/photos',token);
      eq(JSON.parse(calls[0].body),{url:photo,published:false});
      eq(await p.finalizePost(fake,pending,profile),{status:'completed',postId:'813',
        releaseURL:'https://www.facebook.com/stories/813'});
      route(calls[1],'POST',graph+'104/photo_stories',{...token,photo_id:'812',is_ai_generated:'true'});
    });
  await test('lost story acknowledgement blocks a second publish',[reply({id:'812'}),{error:true}],
    async(p,calls)=>{
      const pending=await witness(p);
      await assert.rejects(p.finalizePost(fake,pending,profile),/connection lost/);
      await assert.rejects(p.checkPostStatus(fake,clone(pending),profile),/avoid duplicates/);
      assert.equal(calls.length,2);
    });
  for (const [status,error,kind] of [[401,'REVOKED_ACCESS_TOKEN',RefreshToken],
    [429,'Rate limit',BadBody],[500,'Temporary error',BadBody]]) {
    await test('page feed HTTP '+status+' surfaces once without replay',[reply({error},status)],
      async(p,calls,waits)=>{
        await assert.rejects(publish(p),kind);
        route(calls[0],'POST',graph+'104/feed',fields);
        eq(waits,[]);
      });
  }
  const metric='post_total_media_view_unique,post_reactions_by_type_total,post_clicks,post_clicks_by_type';
  const insight=(name,value)=>({name,values:[{value}]});
  await test('feed insights distinguish absent, malformed and zero counts',[
    reply({data:[insight('post_total_media_view_unique',0),insight('post_clicks',null)]}),
    reply({data:[insight('post_total_media_view_unique',{a:3}),insight('post_clicks','12')]})],
    async(p,calls)=>{
      const rows=await p.postAnalytics('104',fake,'104_510',7);
      eq(metrics(rows),{Impressions:'0'});
      assert(!('percentageChange' in rows[0]));
      assert.equal(rows[0].data[0].date,day);
      eq(metrics(await p.postAnalytics('104',fake,'104_510',7)),{Clicks:'12'});
      for(const call of calls) route(call,'GET',graph+'104_510/insights',{...token,metric});
    });
  await test('page insights sum valid daily counts and omit unavailable days',[
    reply({data:[{name:'page_media_view',values:[
      {value:{},end_time:'2030-04-12'},
      {value:'',end_time:'2030-04-13'},
      {value:{paid:2,organic:'3'},end_time:'2030-04-14'},
      {value:null,end_time:'2030-04-15'},
      {value:{paid:null,organic:1},end_time:'2030-04-16'},
      {value:{paid:0,organic:0},end_time:'2030-04-17'},
      {value:'bad',end_time:'2030-04-18'},
      {value:1,end_time:'invalid'}]}]})],
    async(p,calls)=>{
      const page=await p.analytics('104',fake,7);
      eq(page,[{label:'Media views',aggregation:'sum',data:[
        {total:'5',date:'2030-04-14'},{total:'0',date:'2030-04-17'}]}]);
      route(calls[0],'GET',graph+'104/insights',{...token,
        metric:'page_total_media_view_unique,page_media_view,page_post_engagements,page_daily_follows',
        period:'day',since:String(Date.parse('2030-04-11T12:00:00Z')/1000),
        until:String(Date.parse('2030-04-18T23:59:59Z')/1000)});
    });
  await test('bare reel ID routes to video insights and excludes malformed counts',[
    reply({data:[insight('total_video_views','8'),insight('fb_reels_total_plays',0)]}),
    reply({data:[insight('total_video_views',{a:3}),insight('fb_reels_total_plays','5 views')]})],
    async(p,calls)=>{
      const rows=await p.postAnalytics('104',fake,'710',7);
      eq(metrics(rows),{Views:'8',Plays:'0'});
      assert(rows.every(row=>!('percentageChange' in row)));
      eq(await p.postAnalytics('104',fake,'710',7),[]);
      for(const call of calls) route(call,'GET',graph+'710/video_insights',{...token,
        metric:'total_video_views,total_video_reactions_by_type_total,fb_reels_total_plays,post_video_likes_by_reaction_type,post_video_social_actions'});
    });
  await test('unavailable story metrics produce no rows',[reply({error:{message:'nonexisting field'}},400)],
    async p=>eq(await p.postAnalytics('104',fake,'813',7),[]));
}

async function threads() {
  const test = (...args) => check('threads', ...args);
  const base = 'https://graph.threads.net/v1.0/';
  const token = {access_token: fake};
  const inspect = {fields: 'status,error_message', ...token};
  const pending = {step: 'container', containerId: '201'};
  const publish = page => page.finalizePost(fake, pending, profile);
  const info = 'views,likes,replies,reposts,quotes';
  await test('text container, AI disclosure, wait, finalize and permalink', [
    reply({id: '201'}), reply({status: 'IN_PROGRESS'}), reply({status: 'FINISHED'}),
    reply({id: '202'}), reply({permalink: 'https://post.example.invalid/202'}),
  ], async (p, calls) => {
    const data = await prepare(p, item({settings: {made_with_ai: 'true'}}));
    eq(data, pending);
    route(calls[0], 'POST', base + '104/threads');
    eq(Object.fromEntries(calls[0].body), {media_type: 'TEXT', text: message, ...token, is_made_with_ai: 'true'});
    for (const state of ['pending', 'ready']) {
      assert.equal((await p.checkPostStatus(fake, data, profile)).status, state);
      route(calls.at(-1), 'GET', base + '201', inspect);
    }
    eq(await publish(p), {status: 'completed', postId: '202', releaseURL: 'https://post.example.invalid/202'});
    route(calls[3], 'POST', base + '104/threads_publish', {creation_id: '201', ...token});
    route(calls[4], 'GET', base + '202', {fields: 'id,permalink', ...token});
  });
  await test('image and video child order, wait and AI disclosure on carousel only', [
    reply({id: '1'}), reply({id: '2'}), reply({status: 'IN_PROGRESS'}),
    reply({status: 'FINISHED'}), reply({status: 'FINISHED'}), reply({id:'201'}),
  ], async (p, requests) => {
    const media = [{path:'https://media.invalid/p.jpg?a=4&v=5'}, {path:'https://media.invalid/v.mp4'}];
    const children = await prepare(p, item({media,settings:{made_with_ai:true}}));
    eq(children.childIds, ['1','2']);
    for (const [i,type] of ['IMAGE','VIDEO'].entries()) {
      route(requests[i], 'POST', base + '104/threads', {...token, media_type:type,
        [type.toLowerCase()+'_url']:media[i].path, text:message, is_carousel_item:'true'});
    }
    assert.equal((await p.checkPostStatus(fake,children,profile)).status, 'pending');
    assert.equal((await p.checkPostStatus(fake,children,profile)).status, 'ready');
    for (const [i,id] of ['1','1','2'].entries()) route(requests[i+2], 'GET', base + id, inspect);
    eq(await p.finalizePost(fake,children,profile), {status:'pending', pendingData:pending});
    route(requests[5],'POST',base + '104/threads',{...token,media_type:'CAROUSEL',children:'1,2',
      text:message,is_made_with_ai:'true'});
  });
  for (const status of ['ERROR','EXPIRED']) {
    await test('reject ' + status + ' container without publishing', [reply({status})],
      async p => assert.rejects(p.checkPostStatus(fake,pending,profile),BadBody));
  }
  await test('expired authorization requests refresh', [reply({error:'Error validating access token'},401)],
    async p => assert.rejects(prepare(p),RefreshToken));
  await test('already published container returns without a second mutation', [reply({status:'PUBLISHED'})],
    async (p,calls) => {
      await assert.rejects(p.checkPostStatus(fake,pending,profile), /already published/);
      route(calls[0],'GET',base+'201',inspect);
    });
  await test('preserve receipt when permalink retrieval fails', [reply({id:'202'}), {error:true}],
    async p => eq(await publish(p), {status:'completed',postId:'202',releaseURL:'https://www.threads.net/@fixture'}));
  await test('post metrics preserve measured zero and omit absent values', [reply({data:[
    {name:'likes',values:[{value:0}]},{name:'views',total_value:{value:16}},{name:'replies'},
    {name:'quotes',total_value:{value:null}},{name:'unknown',values:[{value:99}]}]})], async (p,calls) => {
      const rows = await p.postAnalytics('104',fake,'202',7);
      route(calls[0],'GET',base+'202/insights',{metric:info,...token});
      eq(metrics(rows), {Likes:'0',Views:'16'});
      assert.ok(rows.every(r=>r.data[0].date===day && !('percentageChange' in r)));
    });
  await test('post insights unavailable after failed read', [{error:true}],
    async p=>eq(await p.postAnalytics('104',fake,'202',7),[]));
  await test('daily and period account metrics', [reply({data:[
    {name:'likes',total_value:{value:0}}, {name:'views',values:[{value:8,end_time:instant}]},
    {name:'quotes',total_value:{value:null}},{name:'replies'}]})],
    async (p,calls)=>{
      const rows=await p.analytics('104',fake,7);
      route(calls[0],'GET',base+'104/threads_insights',{...token,metric:info,period:'day',
        since:String(Date.parse('2030-04-12T00:00:00Z')/1000),until:String(Date.parse('2030-04-18T23:59:59Z')/1000)});
      eq(metrics(rows),{Likes:0,Views:8});
      assert.ok(rows.every(r=>r.aggregation==='sum' && !('percentageChange' in r)));
    });
  await test('missing finalize ID blocks completion and permalink lookup', [reply({})],
    async p=>assert.rejects(publish(p),BadBody));
  await test('missing initial container ID blocks polling', [reply({id:'   '})],
    async p=>assert.rejects(prepare(p),BadBody));
  await test('failed container read retries once before readiness', [reply({},500),reply({status:'FINISHED'})],
    async(p,calls,waits)=>{
      assert.equal((await p.checkPostStatus(fake,pending,profile)).status,'ready');
      for(const call of calls) route(call,'GET',base+'201',inspect);
      eq(waits,[5000]);
    });
}

async function linkedin(id) {
  const test=(...args)=>check(id,...args);
  const urn='urn:li:share:309', endpoint='https://api.linkedin.com/rest/posts';
  const receipt=reply({},201,{'x-restli-id':urn});
  const page=id==='linkedin-page';
  const author='urn:li:'+(page?'organization':'person')+':104';
  await test('arm, witness, publish text and resolve Rest.li receipt', [receipt], async (p,calls)=>{
    const data=await arm(p,item({message:message+' #tag'}));
    assert.equal(calls.length,0);
    eq(await p.finalizePost(fake,data,profile),{status:'completed',postId:urn,
      releaseURL:'https://www.linkedin.com/feed/update/'+urn});
    route(calls[0],'POST',endpoint);bearer(calls[0]);
    assert.equal(calls[0].headers['LinkedIn-Version'],'202611');
    assert.equal(calls[0].headers['X-Restli-Protocol-Version'],'2.0.0');
    eq(JSON.parse(calls[0].body),{author,commentary:message+' \\#tag',visibility:'PUBLIC',
      distribution:{feedDistribution:'MAIN_FEED',targetEntities:[],thirdPartyDistributionChannels:[]},
      lifecycleState:'PUBLISHED',isReshareDisabledByAuthor:false});
  });
  await test('interrupted confirmed create blocks a second create',[],async p=>{
    const data=await arm(p);
    await assert.rejects(p.checkPostStatus(fake,data,profile), /may have already published/);
  });
  await test('expired grant at create',[reply({},401)],async p=>{
    await assert.rejects(p.finalizePost(fake,await arm(p),profile),RefreshToken);
  });
  await test('media polling, processing failure and no create',[
    reply({status:'PROCESSING'}),reply({status:'PROCESSING_FAILED'})],async(p,calls)=>{
    const poll=[{urn:'urn:li:video:19',endpoint:'videos'}];
    const wait=await p.checkPostStatus(fake,{poll},profile);
    assert.equal(wait.status,'pending');
    await assert.rejects(p.checkPostStatus(fake,wait.pendingData,profile),BadBody);
    for(const call of calls){
      route(call,'GET','https://api.linkedin.com/rest/videos/urn%3Ali%3Avideo%3A19');bearer(call);
    }
  });
  await test('create reply missing Rest.li header',[reply({},201)],async p=>{
    await assert.rejects(p.finalizePost(fake,await arm(p),profile), /no post ID/);
  });
  for(const [status,body] of [[500,{}],[429,{}],[503,{message:'Rate limit'}]]) {
    await test('no unkeyed create replay after '+status,[reply(body,status)],async(p,calls,waits)=>{
      await assert.rejects(p.finalizePost(fake,await arm(p),profile),BadBody);
      eq(waits,[]);
      route(calls[0],'POST',endpoint);
      assert.equal(calls[0].headers['Idempotency-Key'],undefined);
    });
  }
  if(!page)return;
  await test('incomplete page selection blocks a post',[],async p=>{
    await assert.rejects(p.postPending('104',fake,item(),{inBetweenSteps:true}),BadBody);
  });
  const statsPath='https://api.linkedin.com/v2/organizationalEntityShareStatistics';
  const queries={q:'organizationalEntity', organizationalEntity:author};
  await test('UGC statistics and engagement ratio',[
    reply({elements:[{totalShareStatistics:{impressionCount:9,clickCount:2,likeCount:0,engagement:.25,
      uniqueImpressionsCount:6,commentCount:0,shareCount:1}}]}),{error:true}],async(p,calls)=>{
    const target='urn:li:ugcPost:23';
    const rows=await p.postAnalytics('104',fake,target,7);
    route(calls[0],'GET',statsPath,{...queries,ugcPosts:'List('+target+')'});
    route(calls[1],'GET','https://api.linkedin.com/v2/socialActions/'+encodeURIComponent(target));
    calls.forEach(bearer);
    eq(metrics(rows),{Impressions:9,'Unique Impressions':6,Clicks:2,Likes:0,Comments:0,Shares:1,Engagement:.25});
    assert.ok(rows.find(r=>r.label==='Engagement').ratio);
  });
  await test('share request with missing click measurement',[
    reply({elements:[{totalShareStatistics:{impressionCount:9}}]}),reply({})], async(p,calls)=>{
    const rows=await p.postAnalytics('104',fake,urn,7);
    route(calls[0],'GET',statsPath,{...queries,shares:'List('+urn+')'});
    eq(metrics(rows),{Impressions:9});
    assert.ok(rows.every(r=>!('percentageChange' in r)));
  });
  await test('social fallback fills missing measurements and preserves measured zero',[
    reply({elements:[{totalShareStatistics:{likeCount:0,clickCount:null}}]}),
    reply({likesSummary:{totalLikes:9},commentsSummary:{totalFirstLevelComments:2}})],
    async p=>eq(metrics(await p.postAnalytics('104',fake,urn,7)),{Likes:0,Comments:2}));
  await test('empty social actions do not create likes or comments',[reply({}),reply({})],
    async p=>eq(await p.postAnalytics('104',fake,urn,7),[]));
  const timeRange={start:Date.parse(instant)};
  await test('partial page metrics, missing fields, zero gains and no invented change',[
    reply({}),reply({elements:[{timeRange,followerGains:{organicFollowerGain:0}}]}),
    reply({elements:[{timeRange,totalShareStatistics:{engagement:.25,shareCount:2,clickCount:null}}]})],
    async (p,calls)=>{
      const rows=await p.analytics('104',fake,7);
      eq(metrics(rows),{'Organic Followers':'0',Shares:'2',Engagement:'0.25'});
      assert.ok(rows.every(r=>!('percentageChange' in r)));
      calls.forEach(bearer);
      assert.ok(rows.find(r=>r.label==='Engagement').ratio);
    });
}

async function mastodon() {
  const test=(...args)=>check('mastodon',...args);
  const url='https://mastodon.social';
  const endpoint=url+'/api/v1/statuses';
  const text={url,message,mediaIds:[],idempotencyKey:'draft-a-id1'};
  const pending={...text,mediaIds:['41','42']};
  const poll=(p,data=pending)=>p.checkPostStatus(fake,data,profile);
  const post=p=>p.finalizePost(fake,pending,profile);
  await test('distinct keys per publish run and immediately ready text',[],async p=>{
    const begin=async()=>clone((await p.dynamicPostPending('104',fake,url,item()))[0].pendingData);
    eq(await begin(),text);
    eq(await poll(p,text),{status:'ready',pendingData:text});
    assert.notEqual((await begin()).idempotencyKey,text.idempotencyKey);
  });
  await test('ordered media poll including attached and processing items',
    [reply({},404),reply({},206),reply({},410),reply({})],async (p,calls)=>{
      const wait=await poll(p);
      assert.equal(wait.status,'pending');
      eq(await poll(p,clone(wait.pendingData)),{status:'ready',pendingData:pending});
      calls.forEach((req,i)=>{
        bearer(req);
        route(req,'GET',url+'/api/v1/media/'+pending.mediaIds[i%2]);
      });
    });
  for(const [status,exception] of [[401,RefreshToken],[422,BadBody],[500,null],[0,null]]) {
    await test('media check '+(status||'transport loss'),[status?reply({},status):{error:true}],
      async p=>{
        if(exception) await assert.rejects(poll(p),exception);
        else assert.equal((await poll(p)).status,'pending');
      });
  }
  for(const code of [429,500]) {
    await test('same keyed multipart status after HTTP '+code,[reply({},code),reply({id:'77'})],
      async(p,calls,waits)=>{
        eq(await post(p),{status:'completed',postId:'77',releaseURL:url+'/statuses/77'});
        eq(waits,[5000]);
        for(const req of calls) {
          route(req,'POST',endpoint);
          bearer(req);
          assert.equal(req.headers['Idempotency-Key'],text.idempotencyKey);
          eq([...req.body],[['status',message],['visibility','public'],['media_ids[]','41'],['media_ids[]','42']]);
        }
      });
  }
  await test('missing key prevents HTTP 500 retry',[reply({},500)],async(p,calls,waits)=>{
    await assert.rejects(p.finalizePost(fake,{...pending,idempotencyKey:undefined},profile),BadBody);
    eq(waits,[]);
    assert.equal(calls[0].headers['Idempotency-Key'],undefined);
  });
  await test('lost create response is not replayed inside fetch',[{error:true}],
    async p=>assert.rejects(post(p),/synthetic connection lost/));
  await test('missing status ID blocks completion',[reply({})],async p=>assert.rejects(post(p),BadBody));
  await test('public post metrics omit unavailable counts and preserve zero',
    [reply({id:'77',favourites_count:0,reblogs_count:3,replies_count:null,quotes_count:7})],
    async(p,calls)=>{
      const rows=await p.dynamicPostAnalytics(url,'77');
      route(calls[0],'GET',endpoint+'/77');
      eq(calls[0].headers,{});
      eq(metrics(rows),{Favorites:'0',Boosts:'3',Quotes:'7'});
      assert.ok(rows.every(r=>!('percentageChange' in r)));
    });
  await test('unrelated status contributes no metrics',[reply({id:'78',favourites_count:9})],
    async p=>eq(await p.dynamicPostAnalytics(url,'77'),[]));
}

async function bluesky() {
  const test=(...args)=>check('bluesky',...args);
  const uri='at://did:plc:fixture/app.bsky.feed.post/xyz';
  const payload={text:message,facets:[],createdAt:instant};
  const offered=[];
  const sdk={post:async data=>{ offered.push(clone(data)); return {uri}; }};
  const getAgent=async()=>sdk;
  await test('prepare, arm, witness and one AT record submission',[],async p=>{
    const data=await arm(p);
    assert.equal(offered.length,0);
    eq(await p.finalizePost(fake,data,profile),{status:'completed',postId:uri,
      releaseURL:'https://bsky.app/profile/104/post/xyz'});
    eq(offered,[payload]);
    await assert.rejects(p.checkPostStatus(fake,data,profile),/may have already published/);
  },{getAgent});
  const parent=uri+'2';
  const reads=[];
  await test('nested reply preserves original root and direct parent',[],async p=>{
    const [result]=await p.comment('104',uri,parent,fake,item(),profile);
    eq(reads,[{uri:parent,depth:0}]);
    eq(offered[1],{...payload,reply:{root:{uri,cid:'root'},parent:{uri:parent,cid:'child'}}});
    assert.equal(result.postId,uri);
    assert.equal(offered.length,2);
  },{getAgent:async()=>({...sdk,getPostThread:async req=>{
    reads.push(clone(req));
    return {data:{thread:{post:{cid:'child',record:{reply:{root:{uri,cid:'root'}}}}}}};
  }})});
  await test('transient preparation failure disarms until the retry budget is spent',[],async p=>{
    const data=await arm(p);
    const retry=await p.finalizePost(fake,data,profile);
    assert.equal(retry.status,'pending');
    eq(retry.pendingData,{...data,attempting:false,confirmed:false,prepFailures:1});
    await assert.rejects(p.finalizePost(fake,{...data,prepFailures:4},profile),BadBody);
  },{getAgent:async()=>{throw Error('temporary');}});
  await test('expired session during preparation',[],async p=>{
    await assert.rejects(p.finalizePost(fake,await arm(p),profile),RefreshToken);
  },{getAgent:async()=>{throw new RefreshToken();}});
  for(const status of [400,429,500]) {
    let submissions=0;
    const error=Object.assign(Error('synthetic rejection'),{status});
    await test('one SDK submission and '+(status===400?'permanent rejection':'ambiguous result')+' '+status,[],
      async p=>{
        const data=await arm(p);
        await assert.rejects(p.finalizePost(fake,data,profile),status===400?BadBody:e=>e===error);
        if(status!==400) await assert.rejects(p.checkPostStatus(fake,data,profile),BadBody);
        assert.equal(submissions,1);
      },{getAgent:async()=>({post:async()=>{submissions++;throw error;}})});
  }
  const jobs=[null,{state:'JOB_STATE_IN_PROGRESS'},{blob:{ref:'video'}},{state:'JOB_STATE_FAILED'}];
  await test('video poll disconnect, pending, ready and failed states',[],async p=>{
    const poll=()=>p.checkPostStatus(fake,{jobId:'job'},profile);
    for(const state of ['pending','pending','ready']) assert.equal((await poll()).status,state);
    await assert.rejects(poll(),BadBody);
    assert.equal(jobs.length,0);
  },{getVideoJobStatus:async job=>{
    assert.equal(job,'job');
    const result=jobs.shift();
    if(!result)throw Error('disconnect');
    return result;
  }});
  const insights=p=>p.postAnalytics('104',fake,uri,7);
  await test('public AppView URI query and measured metrics',
    [reply({posts:[{uri,likeCount:0,repostCount:null,quoteCount:3,bookmarkCount:4}]})],
    async(p,calls)=>{
      const rows=await insights(p);
      route(calls[0],'GET','https://public.api.bsky.app/xrpc/app.bsky.feed.getPosts',{uris:uri});
      eq(calls[0].headers,{});
      eq(metrics(rows),{Likes:'0',Quotes:'3',Bookmarks:'4'});
      assert.ok(rows.every(r=>!('percentageChange' in r)));
    });
  await test('mismatched post URI contributes no metrics',[reply({posts:[{uri:parent,likeCount:5}]})],
    async p=>eq(await insights(p),[]));
  await test('failed public read yields no sample',[{error:true}], async p=>eq(await insights(p),[]));
}

async function telegram() {
  const chat='-10012345',html={parse_mode:'HTML'};
  const receipt={id:'draft-a',postId:'17',status:'completed',releaseURL:'https://t.me/public/17'};
  const media=name=>'https://media.invalid/'+name;
  async function test(scenario,method,replies,run) {
    const calls=[];
    const telegramBot={[method]:async(...args)=>{
      calls.push(clone(args));
      const answer=replies[calls.length-1];
      if(answer instanceof Error)throw answer;
      return answer;
    }};
    await check('telegram',scenario,[],async p=>{
      await run(p,calls);
      assert.equal(calls.length,replies.length);
    },{telegramBot});
  }
  await test('private channel link and HTML formatting','sendMessage',[{message_id:17}],async(p,calls)=>{
    eq(await p.post('undefined',chat,item({message:'<p><strong>مرحبا</strong><br/>ok</p>'})),
      [{...receipt,releaseURL:'https://t.me/c/12345/17'}]);
    eq(calls,[[chat,'<b>مرحبا</b>\nok\n',html]]);
  });
  await test('reply uses latest parent instead of root','sendMessage',[{message_id:17}],async(p,calls)=>{
    eq(await p.comment('public','10','16',chat,item(),profile),[receipt]);
    eq(calls,[[chat,message,{...html,reply_to_message_id:16}]]);
  });
  for(const [method,filename,contentType] of [['sendPhoto','p.jpg','image/jpeg'],
    ['sendVideo','v.mp4','video/mp4'],['sendDocument','d.pdf','application/pdf']]) {
    await test(method+' caption and MIME metadata',method,[{message_id:17}],async (p,calls)=>{
      const path=media(filename);
      eq(await p.post('public',chat,item({media:[{path}]})),[receipt]);
      eq(calls,[[chat,path,{...html,caption:message},{filename,contentType}]]);
    });
  }
  await test('album groups of ten and two with caption and reply only once','sendMediaGroup',
    [[{message_id:17}],[{message_id:27}]],async(p,calls)=>{
      const list=Array.from({length:12},(_,i)=>({path:media(i+'.jpg')}));
      eq(await p.comment('public','10',undefined,chat,item({media:list}),profile),[receipt]);
      eq(calls.map(args=>args[1].length),[10,2]);
      eq(calls.map(args=>args[2]),[{reply_to_message_id:10},{}]);
      eq(calls.flatMap(args=>args[1]),list.map(({path},i)=>({type:'photo',media:path,
        ...(i?{}:{caption:message}),...html})));
    });
  await test('missing message ID yields no receipt','sendMessage',[{}],
    async p=>eq(await p.post('public',chat,item()),[]));
  for(const status of [400,429]) {
    const sdkError=Object.assign(Error('synthetic'),{code:'ETELEGRAM',response:{body:{
      error_code:status,description:'Bad Request: failed to get HTTP URL content'}}});
    await test('SDK '+status+' surfaces once','sendPhoto',[sdkError],async p=>{
      await assert.rejects(p.post('public',chat,item({media:[{path:media('p.jpg')}]})),
        status===400?/could not download/:e=>e===sdkError);
    });
  }
}

async function dribbble() {
  const verify=(name,queue,run,opts)=>check('dribbble',name,queue,run,opts);
  const callback='https://preview.invalid/integrations/social/dribbble';
  const exchange=p=>p.exchangeAuthorization('code +&','fixture id',fake,callback);
  const grant=reply({access_token:fake,scope:'public upload'});
  await verify('reconnect without transfer',[],async p=>{
    await assert.rejects(p.refreshToken(fake),Disconnect);
  });
  await verify('one form exchange and scoped identity',[grant,reply({id:37,login:'author'})],async (p,calls)=>{
    const result=await exchange(p);
    assert.equal(result.id,'37');
    assert.equal(result.refreshToken,'');
    assert.equal(result.accessToken,fake);
    assert.equal(calls[0].url.href,'https://dribbble.com/oauth/token');
    assert.equal(calls[0].method,'POST');
    assert.deepEqual(Object.fromEntries(calls[0].body),{
      code:'code +&',client_id:'fixture id',client_secret:fake,redirect_uri:callback,
    });
    assert.equal(calls[1].url.href,'https://api.dribbble.com/v2/user');
    assert.equal(calls[1].headers.Authorization,'Bearer '+fake);
    assert(calls.every(c=>c.redirect==='error'));
  });
  for (const [name,responses] of [
    ['exchange lost',[{error:true}]],['missing grant',[reply({})]],
    ['missing upload scope',[reply({access_token:fake,scope:'public'})]],
    ['incomplete identity',[grant,reply({login:'writer'})]],
    ['profile unavailable',[grant,{error:true}]],
  ]) await verify(name,responses,async p=>{
    await assert.rejects(exchange(p),error=>error instanceof Error &&
      !JSON.stringify(error).includes(fake) && !error.message.includes(fake));
  });
  const published={id:127,user:{id:37},published_at:'2030-04-01T12:00:00Z'};
  for (const [name,status,object,confirmed] of [
    ['created shot',201,null,true],
    ['accepted then published',202,published,true],
    ['accepted only',202,null,false],
    ['non-scalar shot receipt',202,{...published,id:[127]},false],
    ['non-scalar account',202,{...published,user:{id:['37']}},false],
    ['different account',202,{...published,user:{id:38}},false],
    ['different receipt',202,{...published,id:128},false],
    ['processing',202,{...published,published_at:null},false],
    ['lost write acknowledgement',0,null,false],
  ]) {
    const uploads=[],reads=[],fields=[];
    class Multipart {
      append(key,value,attrs) {fields.push({key,value,attrs});}
      getHeaders(){return {};}
    }
    await verify(name,[],async p=>{
      const source='https://media.invalid/private/photo.PNG?grant=private-test-value';
      const shots='https://api.dribbble.com/v2/shots';
      p.getSsrfSafeAxios=()=>({
        get:async(url,options)=>{
          if(url===source) return {data:'image bytes'};
          reads.push({url,options});
          return {status:200,data:object};
        },
        post:async(url,body,options)=>{
          uploads.push({url,options});
          if(!status) throw new Error('lost');
          return {status,headers:{location:shots+'/127'}};
        },
      });
      const result=p.post('37',fake,item({media:[{path:source}],settings:{title:'test'}}));
      if(confirmed) assert.equal((await result)[0].postId,'127');
      else await assert.rejects(result,BadBody);
      eq(fields[0].attrs,{filename:'shot.png',contentType:'image/png'});
      assert(!JSON.stringify(fields).includes('private-test-value'));
      assert.equal(uploads.length,1);
      assert.equal(uploads[0].url,shots);
      assert.equal(uploads[0].options.maxRedirects,0);
      assert.equal(reads.length,status===202?1:0);
      if(reads.length){
        assert.equal(reads[0].url,shots+'/127');
        assert.equal(reads[0].options.maxRedirects,0);
      }
    },{formData:Multipart});
  }
  await verify('shot destination and numeric receipt',[],async p=>{
    assert.equal(p.shotId('https://api.dribbble.com/v2/shots/127'),'127');
    assert.equal(p.shotId('https://dribbble.com/shots/127'),'127');
    for(const link of [null,'','https://other.invalid/shots/127','https://api.dribbble.com/v2/shots/0',
      'https://dribbble.com/shots/12?test','https://dribbble.com/shots/missing']) {
      assert.throws(()=>p.shotId(link),BadBody);
    }
  });
}

async function run() {
  const mode=process.argv[2] || '--check';
  assert.ok(['--check','--write'].includes(mode));
  await threads();
  await linkedin('linkedin');
  await linkedin('linkedin-page');
  await mastodon();
  await bluesky();
  await telegram();
  await facebook();
  await dribbble();
  const shared={check,fake,profile,item,reply,clone,eq,metrics,day,route,bearer,prepare,BadBody,RefreshToken,Disconnect,message};
  await require('./reddit.cjs')(shared);
  await require('./instagram.cjs')(shared);
  await require('./youtube.cjs')(shared);
  await require('./x.cjs')(shared);
  await require('./discord.cjs')(shared);
  await require('./pinterest.cjs')(shared);
  await require('./tiktok.cjs')(shared);
  await require('./slack-devto.cjs')(shared);
  await require('./gmb.cjs')(shared);
  pendingCase='evidence freshness';
  assert.equal(escaped,0);
  const document={
    schema:2,
    scope:'Offline contract checks of extracted provider methods with synthetic inputs and responses.',
    limits:'No platform login, real publishing, SDK transport, live measurement, sandbox or production verification.',
    sources:Object.entries(inputs).map(([path,sha256LF])=>({path,sha256LF})),
    members,
    providerCount:Object.keys(results).length,
    scenarioCount:total,
    providers:results,
  };
  const serialized=JSON.stringify(document,null,2)+'\n';
  assert.ok(!serialized.includes(fake));
  const path=resolve(__dirname,'evidence.json');
  if(mode==='--write') writeFileSync(path,serialized);
  else assert.equal(readFileSync(path,'utf8').replace(/\r\n/g,'\n'),serialized);
  console.log('Offline provider contracts:',total,'scenarios across',document.providerCount,'adapters.',mode);
}
run().catch(error=>{
  console.error('Offline provider contract failed:',pendingCase||'arguments',error.name);
  console.error((error.stack||'').split('\n').filter(row=>row.startsWith('    at ')).slice(0,5).join('\n'));
  process.exitCode=1;
});
