'use strict';
const assert = require('node:assert/strict');

// Only SDK-shaped in-memory responses. Upload bytes, rich-text conversion,
// OAuth1 signing, X transport and live measurements are outside this scope.
module.exports = async function x({
  check, fake, profile, item, reply, eq, metrics, day, route, bearer, BadBody, RefreshToken, message,
}) {
  const token = 'oauth2:' + fake;
  const tweet = 'https://api.x.com/2/tweets';
  const articles = 'https://api.x.com/2/articles';
  const id = '1890123456789012345';
  const result = reply({ data: { id } }, 201);
  const link = 'https://twitter.com/fixture/status/' + id;
  const empty = { message, mediaIds: [], processingIds: [], settings: {} };
  const ready = { ...empty, attempting: true, confirmed: true };
  const article = { ...ready, settings: {
    post_type: 'article', article_title: 'News', article_status: 'published',
  }, mediaIds: ['13'], coverMediaId: '14' };
  const test = (scenario,responses,run,options={}) => check('x',scenario,responses,run,{
    getClient: async () => ({}),
    uploadMediaEntries: async () => ({ media: {}, processingIds: [] }),
    uploadMedia: async () => ({}),
    articleContentState: (text,media) => ({ text,media }),
    ...options,
  });
  const finish = (p,data=ready) => p.finalizePost(token,data,profile);
  const poll = (p,data) => p.checkPostStatus(token,data,profile);
  const comment = (p,last) => p.comment('104','42',last,token,item(),profile);
  const client = v2 => ({getClient:async () => ({v2})});
  const missing = error=>error instanceof BadBody && /receipt/.test(error.message) &&
    !JSON.stringify(error.details).includes('synthetic-detail');
  const posted = [{postId:id,id:'draft-a',releaseURL:link,status:'posted'}];
  await test('arm and witness before one OAuth2 create with reply policy and disclosure fields',
    [result], async(p,calls)=>{
      const settings={community:'https://x.com/i/communities/73',who_can_reply_post:'following',
        paid_partnership:'false',made_with_ai:'true'};
      const [pending]=await p.postPending('104',token,item({settings}),profile);
      assert.equal(pending.status,'pending');
      const next=await poll(p,pending.pendingData);
      assert.equal(next.status,'ready');
      const armed=await finish(p,next.pendingData);
      assert.equal(armed.status,'pending');
      assert.equal(armed.pendingData.confirmed,false);
      const witnessed=await poll(p,armed.pendingData);
      assert.equal(witnessed.pendingData.confirmed,true);
      assert.equal(calls.length,0);
      eq(await finish(p,witnessed.pendingData),{status:'completed',postId:id,releaseURL:link});
      route(calls[0],'POST',tweet);
      bearer(calls[0]);
      eq(JSON.parse(calls[0].body), {text:message,reply_settings:'following',
        share_with_followers:true,community_id:'73',paid_partnership:false,made_with_ai:true});
    });
  await test('blocking compatibility workflow retains the posted status', [result],async(p,calls)=>{
    eq(await p.post('104',token,item(),profile),posted);
    eq(JSON.parse(calls[0].body),{text:message,paid_partnership:false,made_with_ai:false});
  });
  await test('interrupted witnessed attempt stops before a second create',[],async p=>{
    await assert.rejects(poll(p,ready),error=>error instanceof BadBody && /duplicates/.test(error.message));
  });
  const processing={...empty,processingIds:['12','13'],mediaIds:['12','13']};
  const observed=[];
  await test('poll only unfinished video IDs then retain attachment order',[result], async(p,calls)=>{
    const waiting=await poll(p,processing);
    assert.equal(waiting.status,'pending');
    eq(waiting.pendingData.processingIds,['13']);
    const next=await poll(p,waiting.pendingData);
    assert.equal(next.status,'ready');
    eq(observed,['12','13','13']);
    const armed=await finish(p,next.pendingData);
    const witnessed=await poll(p,armed.pendingData);
    await finish(p,witnessed.pendingData);
    eq(JSON.parse(calls[0].body).media,{media_ids:['12','13']});
  },client({get:async(url,params)=>{
    assert.equal(url,'media/upload');
    assert.equal(params.command,'STATUS');
    observed.push(params.media_id);
    return {data:{processing_info:{state:observed.length===2?'pending':'succeeded'}}};
  }}));
  for(const [scenario,get,expected] of [
    ['denied video check prompts reconnection',async()=>{throw {code:401}},RefreshToken],
    ['failed video processing prevents publication',async()=>({data:{processing_info:{state:'failed'}}}),BadBody],
    ['transient video status failure preserves polling state',async()=>{throw Error()},null],
  ]) {
    await test(scenario,[],async p=>{
      if(expected) await assert.rejects(poll(p,processing),expected);
      else eq(await poll(p,processing),{status:'pending',pendingData:processing});
    },client({get}));
  }
  for(const last of [undefined,'43']) {
    await test(last?'reply to prior comment':'reply to original tweet',[result],async(p,calls)=>{
      eq(await comment(p,last),posted);
      route(calls[0],'POST',tweet);
      bearer(calls[0]);
      eq(JSON.parse(calls[0].body),{text:message,reply:{in_reply_to_tweet_id:last||'42'},
        made_with_ai:false,paid_partnership:false});
    });
  }
  for(const [scenario,body] of [['absent',{}],['blank',{data:{id:' '}}],['zero',{data:{id:'0'}}],
    ['unsafe number',{data:{id:1e18}}],['conflicting errors',{data:{id},errors:[{}]}]]) {
    await test(scenario+' tweet receipt requires manual review',[reply({...body,private:'synthetic-detail'})],
      async p=>assert.rejects(finish(p),missing));
  }
  await test('lost reply response never retries',[{error:true}],async p=>assert.rejects(comment(p),missing));
  await test('malformed reply receipt never returns posted',[reply({data:{}})],async p=>assert.rejects(comment(p),missing));
  await test('duplicate content rejected without replay',[reply({title:'duplicate-rules'},403)],
    async p=>assert.rejects(finish(p),BadBody));
  await test('initial authentication rejection remains refreshable',[reply({title:'Unauthorized'},401)],
    async p=>assert.rejects(finish(p),RefreshToken));
  const draft=reply({data:{id:'77'}});
  await test('draft article stays a draft with cover and inline content mapping',[draft],async(p,calls)=>{
    eq(await finish(p,{...article,settings:{...article.settings,article_status:'draft'}}),
      {status:'completed',postId:'77',releaseURL:'https://x.com/i/articles'});
    route(calls[0],'POST',articles+'/draft');
    bearer(calls[0]);
    eq(JSON.parse(calls[0].body),{title:'News',content_state:{text:message,media:['13']},
      cover_media:{media_category:'tweet_image',media_id:'14'}});
  });
  await test('published article uses post receipt instead of draft ID',
    [draft,reply({data:{post_id:id}})],async(p,calls)=>{
      eq(await finish(p,article),{status:'completed',postId:id,releaseURL:link});
      route(calls[1],'POST',articles+'/77/publish');
      bearer(calls[1]);
    });
  await test('draft errors with apparent ID block article publish',
    [reply({data:{id:'77'},errors:[{detail:'synthetic-detail'}]})],
    async p=>assert.rejects(finish(p,article),missing));
  await test('partial article publish cannot claim a post receipt',
    [draft,reply({data:{post_id:id},errors:[{}]})],async p=>assert.rejects(finish(p,article),missing));
  await test('expired token after draft must not replay creation',
    [draft,reply({title:'Unauthorized'},401)],async p=>assert.rejects(finish(p,article),missing));
  const counts={impression_count:8,like_count:0,retweet_count:2,reply_count:1,quote_count:4,bookmark_count:3};
  const row=(id,public_metrics)=>({id,public_metrics});
  const stats=p=>p.postAnalytics('104',token,id,7);
  await test('single tweet counters include observed zeros',[],async p=>{
    const rows=await stats(p);
    eq(metrics(rows),{Impressions:'8',Likes:'0',Retweets:'2',Replies:'1',Quotes:'4',Bookmarks:'3'});
    assert(rows.every(r=>r.percentageChange===0 && r.data[0].date===day));
  },client({singleTweet:async(key,opts)=>{
    assert.equal(key,id);
    eq(opts,{'tweet.fields':['public_metrics','created_at']});
    return {data:row(id,counts)};
  }}));
  await test('absent or malformed counters do not become measurements',[],async p=>{
    eq(metrics(await stats(p)),{Likes:'0'});
  },client({singleTweet:async()=>({data:row(id,{like_count:0,bookmark_count:NaN,impression_count:null,
    reply_count:-1,quote_count:1.2,retweet_count:'9'})})}));
  await test('wrong tweet cannot supply observations',[],async p=>eq(await stats(p),[]),
    client({singleTweet:async()=>({data:row('42',counts)})}));
  await test('disabled analytics never acquires a client',[],async p=>{
    eq(await stats(p),[]);
    eq(await p.analytics('104',token,7),[]);
  },{analyticsDisabled:true,getClient:async()=>assert.fail('analytics disabled')});
  const pages=[];
  await test('short timeline pages deduplicate and omit incomplete totals without inventing growth',[],async p=>{
    const rows=await p.analytics('104',token,7,7);
    assert.equal(pages.length,2);
    assert.equal(pages[0].pagination_token,undefined);
    assert.equal(pages[1].pagination_token,'next');
    eq(pages[0].exclude,['replies','retweets']);
    assert(rows.every(r=>r.notDaily && r.percentageChange===0));
    eq(Object.fromEntries(rows.map(r=>[r.label,r.data[1].total])),{LIKE:'0',REPLY:'3'});
  },client({userTimeline:async(key,options)=>{
    assert.equal(key,'104');
    pages.push(options);
    const first=row(id,counts);
    return pages.length===1?{data:{data:[first]},meta:{next_token:'next'}}:
      {data:{data:[first,row('98',{like_count:0,reply_count:2})]},meta:{}};
  }}));
  let page=0;
  await test('timeline never requests a 33rd billable page',[],async p=>{
    eq(await p.analytics('104',token,7),[]);
    assert.equal(page,32);
  },client({userTimeline:async()=>({data:{data:[row(String(++page),counts)]},meta:{next_token:String(page)}})}));
  await test('timeline with incomplete results cannot report complete totals',[],
    async p=>eq(await p.analytics('104',token,7),[]),
    client({userTimeline:async()=>({data:{data:[row(id,counts)],errors:[{}]},meta:{}})}));
  await test('missing timeline rows with positive result count suppress totals',[],
    async p=>eq(await p.analytics('104',token,7),[]),
    client({userTimeline:async()=>({data:{},meta:{result_count:1}})}));
  let window;
  await test('current window ends at query time and covers seven full days',[],async p=>{
    await p.analytics('104',token,7);
    assert.equal(new Date(window.end_time).toISOString(),day+'T12:00:00.000Z');
    assert.equal(Date.parse(window.end_time)-Date.parse(window.start_time),7*86400000);
  },client({userTimeline:async(_,options)=>{
    window=options;
    return {data:{},meta:{result_count:0}};
  }}));
  const path='https://media.invalid/clip.mp4';
  const chunks={
    mediaSize:async()=>1048577,
    mediaChunk:async(_,start,end)=>[start,end],
  };
  await test('chunk ranges cover video exactly and finalize waits for transcoding',[],async p=>{
    const operations=[];
    const sdk={v2:{post:async(...args)=>{
      operations.push(args);
      return {data:{id:'21',processing_info:{state:'pending'}}};
    }}};
    eq(await p.uploadVideoInChunks(sdk,path),{mediaId:'21',processing:true});
    eq(operations,[
      ['media/upload/initialize',{media_type:'video/mp4',total_bytes:1048577,media_category:'tweet_video'}],
      ['media/upload/21/append',{segment_index:0,media:[0,1048575]},{forceBodyMode:'form-data'}],
      ['media/upload/21/append',{segment_index:1,media:[1048576,1048576]},{forceBodyMode:'form-data'}],
      ['media/upload/21/finalize'],
    ]);
  },chunks);
  await test('absent initialization ID prevents appending any bytes',[],async p=>{
    let n=0;
    const sdk={v2:{post:async()=>{n++;return {data:{}}}}};
    await assert.rejects(p.uploadVideoInChunks(sdk,path),BadBody);
    assert.equal(n,1);
  },chunks);
  await test('another upload ID at finalize cannot be attached',[],async p=>{
    const sdk={v2:{post:async endpoint=>({data:{id:endpoint.endsWith('finalize')?'22':'21'}})}};
    await assert.rejects(p.uploadVideoInChunks(sdk,path),BadBody);
  },chunks);
};
