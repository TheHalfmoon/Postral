'use strict';
const assert = require('node:assert/strict');

module.exports = async function reddit({check,fake,profile,item,reply,clone,eq,metrics,day,
  route,bearer,prepare,BadBody,RefreshToken,message}) {
  const test=(...args)=>check('reddit',...args);
  const api='https://oauth.reddit.com/';
  const home='https://www.reddit.com';
  const entry={subreddit:'/r/Example/',title:'Example',type:'self'};
  const posts=(...values)=>item({settings:{subreddit:values.map(value=>({value}))}});
  const receipt=data=>reply({json:{errors:[],data}});
  const listing=(...items)=>reply({data:{children:items.map(data=>({data}))}});
  const arm=async(p,value=entry)=>{
    const ready=await p.checkPostStatus(fake,await prepare(p,posts(value)),profile);
    assert.equal(ready.status,'ready');
    return clone(ready.pendingData);
  };
  const submit=async p=>p.finalizePost(fake,await arm(p),profile);
  const form=(call,path,fields)=>{
    bearer(call);
    route(call,'POST',api+'api/'+path);
    assert.equal(call.headers['Content-Type'],'application/x-www-form-urlencoded');
    eq(Object.fromEntries(call.body),{api_type:'json',text:message,...fields});
  };
  const url=home+'/r/example/comments/abc/';
  await test('text and link submissions retain ordered receipts and flair',
    [receipt({id:'abc',url}),receipt({id:'def'})],async(p,calls,delays)=>{
      const link={subreddit:'r/News',title:'News',type:'link',url:'https://example.invalid/?a=b&x=y',flair:{id:'f1'}};
      eq(await p.post(profile.internalId,fake,posts(entry,link),profile),
        [{id:'draft-a',postId:'abc,def',releaseURL:url+','+home+'/comments/def',status:'published'}]);
      form(calls[0],'submit',{kind:'self',sr:'example',title:'Example'});
      form(calls[1],'submit',{kind:'link',sr:'news',title:'News',flair_id:'f1',url:link.url});
      eq(delays,[5000]);
    });
  for(const [reason,responses] of [
    ['lost first response',[{error:true}]],
    ['lost second response',[receipt({id:'abc'}),{error:true}]],
    ['authorization lost after first receipt',[receipt({id:'abc'}),reply({},401)]],
  ]) await test('legacy blocking submission stops on '+reason,responses,async p=>{
    await assert.rejects(p.post(profile.internalId,fake,
      posts(entry,{...entry,subreddit:'r/News'}),profile),BadBody);
  });
  await test('empty destination cannot complete',[],async p=>{
    await assert.rejects(p.checkPostStatus(fake,await prepare(p,posts()),profile),BadBody);
  });
  for(const [reason,response] of [
    ['missing receipt',reply({private:'not-for-history'})],
    ['invalid ID',receipt({id:'x,y'})],
    ['media-only response to text',receipt({websocket_url:'wss://example.invalid/ws'})],
    ['explicit rejection with ID',reply({json:{errors:[['BANNED','Denied']],data:{id:'abc'}}})],
    ['contradictory rate refusal',reply({json:{errors:[['RATELIMIT']],data:{id:'abc'}}})],
    ['ambiguous server failure',reply({},500)],
  ]) await test(reason+' never repeats the mutation',[response],async p=>{
    await assert.rejects(submit(p),e=>e instanceof BadBody && !JSON.stringify(e.details).includes('not-for-history'));
  });
  await test('explicit rate refusal disarms only the current destination',
    [reply({json:{errors:[['RATELIMIT','Later']]}})],async p=>{
      const next=await submit(p);
      assert.equal(next.status,'pending');
      assert.equal(next.pendingData.armed,undefined);
      assert.equal(next.pendingData.cursor,0);
      assert.equal((await p.checkPostStatus(fake,next.pendingData,profile)).status,'ready');
    });
  const recent={id:'abc',subreddit:'Example',title:'Example',created_utc:Date.parse(day+'T12:00:00Z')/1000,
    permalink:'/r/example/comments/abc/'};
  await test('interrupted submit recovers only a recent matching listing without repost',
    [listing({...recent,id:'old',created_utc:recent.created_utc-120},{...recent,id:'other',subreddit:'Other'},recent)],
    async(p,calls)=>{
      eq(await p.checkPostStatus(fake,await arm(p),profile),{status:'completed',postId:'abc',releaseURL:url});
      bearer(calls[0]);
      route(calls[0],'GET',api+'user/fixture/submitted',{limit:'25',sort:'new'});
    });
  await test('duplicate listing matches and failed lookup never authorize another submit',
    [listing(recent,{...recent,id:'def'}),{error:true}],async p=>{
      const wait=await p.checkPostStatus(fake,await arm(p),profile);
      assert.equal(wait.status,'pending');
      await assert.rejects(p.checkPostStatus(fake,wait.pendingData,profile),BadBody);
    });
  const media={...entry,type:'media'};
  const upload=async p=>{
    // Simulate an already staged file. No upload SDK or storage is exercised.
    p.uploadFileToReddit=async()=> 'https://media.invalid/image.jpg';
    const state=await arm(p,media);
    state.mediaPath='https://media.invalid/image.jpg';
    return p.finalizePost(fake,state,profile);
  };
  await test('media requires a single file and a video thumbnail',[],async p=>{
    const settings=posts(media)[0].settings;
    assert.equal(typeof await p.checkValidity([[]],settings),'string');
    assert.equal(typeof await p.checkValidity([[{path:'file.mp4'}]],settings),'string');
    assert.equal(await p.checkValidity([[{path:'file.jpg'}]],settings),true);
  });
  await test('empty media receipt cannot advance to submitted',[receipt({})],
    async p=>assert.rejects(upload(p),BadBody));
  const accepted=receipt({websocket_url:'wss://example.invalid/ws'});
  await test('media acknowledgement waits for a listing and cannot replay',[accepted,listing(),listing(recent)],async p=>{
    const state=(await upload(p)).pendingData;
    assert.equal(state.armed.submitted,true);
    assert.equal((await p.finalizePost(fake,state,profile)).status,'pending');
    const wait=await p.checkPostStatus(fake,state,profile);
    assert.equal(wait.status,'pending');
    assert.equal((await p.checkPostStatus(fake,wait.pendingData,profile)).postId,'abc');
  });
  await test('exhausted listing checks require manual verification',[accepted,listing()],async p=>{
    const state=(await upload(p)).pendingData;
    state.armed.lookups=9;
    await assert.rejects(p.checkPostStatus(fake,state,profile),BadBody);
  });
  const comment=p=>p.comment(profile.internalId,'abc',undefined,fake,item(),profile);
  const permalink='/r/example/comments/abc/title/xyz/';
  await test('comment uses the post fullname and verified permalink',
    [receipt({things:[{data:{id:'xyz',permalink}}]})],async(p,calls)=>{
      eq(await comment(p),[{id:'draft-a',postId:'xyz',releaseURL:home+permalink,status:'published'}]);
      form(calls[0],'comment',{thing_id:'t3_abc'});
    });
  await test('incomplete comment cannot be published',[receipt({things:[{data:{permalink}}]})],
    async p=>assert.rejects(comment(p),BadBody));
  const stats=(p,ids='abc,t3_def')=>p.postAnalytics(profile.internalId,fake,ids,7);
  const a={id:'abc',score:-2,num_comments:0,upvote_ratio:0.25};
  await test('score and comment sums exclude duplicates and foreign IDs, ratio is mean',
    [listing(a,a,{id:'other',score:80},{id:'def',score:5,num_comments:3,upvote_ratio:0.75})],async(p,calls)=>{
      const rows=await stats(p);
      eq(metrics(rows),{Score:'3',Comments:'3','Upvote Ratio':'50'});
      assert(rows.every(row=>row.data[0].date===day));
      bearer(calls[0]);
      route(calls[0],'GET',api+'api/info',{id:'t3_abc,t3_def'});
    });
  await test('missing measurements remain absent beside observed zero',
    [listing({id:'abc',num_comments:0})],async p=>eq(metrics(await stats(p,'abc')),{Comments:'0'}));
  await test('partial listing cannot imply full totals',[listing(a)],async p=>eq(await stats(p),[]));
  await test('expired token bubbles up for refresh',[reply({},401)],async p=>assert.rejects(stats(p),RefreshToken));
};
