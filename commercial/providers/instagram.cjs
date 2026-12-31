'use strict';
const assert = require('node:assert/strict');

module.exports = async function instagram({
  check, fake, profile, item, reply, eq, metrics, day, route, prepare, BadBody, message,
}) {
  const test = (...args) => check('instagram', ...args);
  const graph = 'https://graph.facebook.com/v25.0/';
  const photo = 'https://media.invalid/a.jpg?size=1200&sig=x%2By+z';
  const video = 'https://media.invalid/v.mp4?size=15&sig=1%20a';
  const token = { access_token: fake };
  const id = (id) => reply({ id });
  const state = (status_code) => reply({ status_code });
  const ready = state('FINISHED');
  const published = state('PUBLISHED');
  const permalink = 'https://www.instagram.com/p/Ab12/';
  const one = { type:'graph.facebook.com', postType:'single', containers:['41'], message };
  const stories = { ...one, postType:'stories', containers:['41','42'] };
  const carousel = { ...stories, postType:'carousel' };
  const post = item({ media:[{path:photo}] });
  const finish = (p,data=one) => p.finalizePost(fake,data,profile);
  const poll = (p,data=one) => p.checkPostStatus(fake,data,profile);
  const missing = (error) => error instanceof BadBody && /receipt/i.test(error.message) &&
    !JSON.stringify(error.details).includes('synthetic-detail');

  await test('photo preserves signed URL, caption, alt text, collaborator and separate user token',
    [id('41'),state('IN_PROGRESS'),ready,id('81'),reply({permalink})], async(p,calls)=>{
      const auth=fake+'___user';
      const [result]=await p.postPending('104',auth,item({
        media:[{path:photo,alt:message}],
        settings:{collaborators:[{label:'@@writer'}],made_with_ai:'true',paid_partnership:true},
      }),profile);
      route(calls[0],'POST',graph+'104/media',{...token,image_url:photo,caption:message,alt_text:message,
        collaborators:'["writer"]',is_ai_generated:'true',is_paid_partnership:'true'});
      const data=result.pendingData;
      eq(data,{...one,collaborators:['writer'],madeWithAi:true,paidPartnership:true});
      assert.equal((await p.checkPostStatus(auth,data,profile)).status,'pending');
      assert.equal((await p.checkPostStatus(auth,data,profile)).status,'ready');
      for(const call of calls.slice(1)) route(call,'GET',graph+'41',{access_token:'user',fields:'status_code,status'});
      eq(await p.finalizePost(auth,data,profile),{status:'completed',postId:'81',releaseURL:permalink});
      route(calls[3],'POST',graph+'104/media_publish',{...token,creation_id:'41',field:'id'});
      route(calls[4],'GET',graph+'81',{access_token:'user',fields:'permalink'});
    });
  await test('Instagram Login reel omits Facebook-only flags and preserves signed cover',
    [id('41')],async(p,calls)=>{
      await p.postPending('104',fake,item({media:[{path:video,thumbnail:photo,alt:'ignored'}],
        settings:{paid_partnership:true,audio:{id:'11'}}}),profile,'graph.instagram.com');
      route(calls[0],'POST','https://graph.instagram.com/v25.0/104/media',{...token,caption:message,
        video_url:video,media_type:'REELS',cover_url:photo});
    });
  await test('mixed carousel waits for children and parent before a single publish',
    [id('41'),id('42'),ready,ready,id('50'),state('IN_PROGRESS'),ready,id('81'),reply({permalink})],
    async(p,calls,delays)=>{
      eq(await p.post('104',fake,item({media:[{path:photo},{path:video}],settings:{
        collaborators:[{label:'@writer'}],made_with_ai:true}}),profile),
      [{id:'draft-a',postId:'81',releaseURL:permalink,status:'success'}]);
      route(calls[0],'POST',graph+'104/media',{...token,image_url:photo,is_carousel_item:'true'});
      route(calls[1],'POST',graph+'104/media',{...token,video_url:video,media_type:'VIDEO',thumb_offset:'0',is_carousel_item:'true'});
      route(calls[4],'POST',graph+'104/media',{...token,caption:message,media_type:'CAROUSEL',children:'41,42',
        collaborators:'["writer"]',is_ai_generated:'true'});
      route(calls[7],'POST',graph+'104/media_publish',{...token,creation_id:'50',field:'id'});
      eq(delays,[30000,30000]);
    });
  await test('story recovery skips published containers and waits again on processing',
    [published,state('IN_PROGRESS'),published,ready,id('82'),reply({permalink})], async(p,calls)=>{
      eq(await finish(p,stories),{status:'pending',pendingData:stories});
      eq(await finish(p,stories),{status:'completed',postId:'82',releaseURL:permalink});
      route(calls[4],'POST',graph+'104/media_publish',{...token,creation_id:'42',field:'id'});
    });
  await test('no media cannot produce an empty carousel',[],async p=>assert.rejects(prepare(p),BadBody));
  for(const [name,body] of [['missing',{}],['invalid',{id:'0'}],['unsafe numeric',{id:1e18}]]){
    await test(name+' container receipt stops before polling',[reply({...body,private:'synthetic-detail'})],
      async p=>assert.rejects(prepare(p,post),missing));
  }
  await test('invalid parent receipt cannot restart carousel creation',[reply({})],
    async p=>assert.rejects(finish(p,carousel),missing));
  await test('empty publish receipt never triggers permalink lookup',[reply({})],
    async p=>assert.rejects(finish(p),missing));
  await test('transport loss becomes manual review without a second submission',[{error:true}],
    async p=>assert.rejects(finish(p),missing));
  await test('error envelope with a media ID is not a receipt',[reply({id:'81',error:{code:10}})],
    async p=>assert.rejects(finish(p),missing));
  await test('published final story cannot inherit an earlier receipt',[ready,id('81'),published],
    async p=>assert.rejects(finish(p,stories),missing));
  await test('disputed final story cannot inherit an earlier receipt',
    [ready,id('81'),ready,reply({error:{error_subcode:2207032}},400),published],
    async p=>assert.rejects(finish(p,stories),missing));
  await test('empty story receipt stops remaining story submissions',[ready,reply({})],
    async p=>assert.rejects(finish(p,stories),missing));
  for(const value of ['ERROR','EXPIRED','UNKNOWN',undefined]){
    await test('processing state '+String(value)+' never arms publication',[state(value)],
      async p=>assert.rejects(poll(p),BadBody));
  }
  await test('published single without media ID requires manual review',[published],
    async p=>assert.rejects(poll(p),missing));
  await test('published carousel cannot use its parent ID as a receipt',[published],
    async p=>assert.rejects(poll(p,{...carousel,carouselId:'50'}),missing));
  await test('already published stories never replay or invent a media receipt',[published,published],
    async p=>assert.rejects(finish(p,stories),missing));
  for(const code of [2207051,2207032]){
    await test('disputed publish '+code+' never guesses latest account media',
      [reply({error:{error_subcode:code}},400),published],async(p,calls)=>{
        await assert.rejects(finish(p),missing);
        route(calls[1],'GET',graph+'41',{...token,fields:'status_code,status'});
      });
  }
  await test('only unpublished container creation retries on 2207032',
    [reply({error:{error_subcode:2207032}},400),id('41')],async(p,calls,delays)=>{
      eq(await prepare(p,post),one);
      eq(delays,[5000]);
      assert.equal(calls[0].url.href,calls[1].url.href);
    });
  await test('transient publish error does not replay a mutation',[reply({},500)],
    async p=>assert.rejects(finish(p),BadBody));
  await test('missing cosmetic link keeps valid published receipt',[id('81'),reply({})],
    async p=>eq(await finish(p),{status:'completed',postId:'81',releaseURL:'https://www.instagram.com/fixture'}));
  await test('reel insights distinguish zero counts and convert watch time units',
    [reply({media_product_type:'REELS'}),reply({data:[
      {name:'views',values:[{value:0}]},{name:'likes',total_value:{value:4}},
    ]}),reply({data:[
      {name:'ig_reels_avg_watch_time',values:[{value:2400}]},
      {name:'ig_reels_video_view_total_time',total_value:{value:120000}},
      {name:'reels_skip_rate',total_value:{value:5}},
    ]})],async(p,calls)=>{
      const rows=await p.postAnalytics('104',fake,'81',7,profile);
      route(calls[0],'GET',graph+'81',{...token,fields:'media_product_type'});
      eq(metrics(rows),{Views:'0',Likes:'4','Average Seconds Watched':'2','Minutes Watched':'2','Skip Rate':'5'});
      assert(rows.every(row=>row.data[0].date===day));
      assert.equal(rows.at(-1).average,true);
    });
  await test('story insights fall back to supported metrics and merge navigation breakdown',
    [reply({media_product_type:'STORY'}),reply({},400),reply({data:[{name:'navigation',total_value:{value:3}}]}),
      reply({data:[{name:'navigation',total_value:{value:3,breakdowns:[{results:[{dimension_values:['tap_forward'],value:3}]}]}}]}),
      reply({data:[{name:'reach',values:[{value:8}]}]})],async(p,calls)=>{
        const rows=await p.postAnalytics('104',fake,'81',7,profile);
        eq(metrics(rows),{Reach:'8','Story Navigation':'3'});
        assert.equal(rows[1].breakdowns[0].values[0].total,'3');
        route(calls[4],'GET',graph+'81/insights',{...token,metric:'views,reach,shares'});
    });
};
