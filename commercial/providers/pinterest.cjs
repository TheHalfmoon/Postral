'use strict';
const assert=require('node:assert/strict');

module.exports=async function pinterest({check,fake,profile,item,reply,clone,eq,metrics,day,
  route,bearer,prepare,BadBody,RefreshToken,message}){
  const test=(...args)=>check('pinterest',...args);
  const api='https://api.pinterest.com/v5/';
  const settings={board:'234',title:'A guide',link:'https://guide.invalid/?b=1&c=2',dominant_color:'#123456'};
  const image={path:'https://media.invalid/cover.jpg?from=.mp4',alt:'صورة'};
  const other={path:'https://media.invalid/second.png'};
  const movie={path:'https://media.invalid/demo.MP4?crop=1',alt:'Video'};
  const pin=(...media)=>item({settings,media});
  const owner=reply({id:profile.internalId});
  const id='9007199254740993';
  const receipt=reply({id,board_id:settings.board},201);
  const completed={status:'completed',postId:id,releaseURL:'https://www.pinterest.com/pin/'+id};
  const publish=(p,posts=pin(image))=>p.post(profile.internalId,fake,posts,profile);
  const inspect=(p,state)=>p.checkPostStatus(fake,clone(state),profile);
  const send=(p,state)=>p.finalizePost(fake,clone(state),profile);
  const payload=call=>{
    route(call,'POST',api+'pins');
    bearer(call);
    assert.equal(call.redirect,'error');
    return JSON.parse(call.body);
  };
  const success=[{id:'draft-a',status:'success',postId:id,releaseURL:completed.releaseURL}];

  await test('reject absent media, two videos, missing cover and oversized carousels',[],async p=>{
    for(const files of [[],[movie],[movie,movie],[movie,image,other],Array(6).fill(image)]){
      assert.equal(typeof await p.checkValidity([files]),'string');
      await assert.rejects(prepare(p,pin(...files)),BadBody);
    }
    assert.equal(await p.checkValidity([[movie,image]]),true);
    assert.equal(await p.checkValidity([[image]]),true);
  });
  await test('image dimensions must match despite MP4 query parameter',[],async p=>{
    p.getImageDimensions=async path=>({height:100,width:path===image.path?120:100});
    assert.equal(typeof await p.checkValidity([[image,other]]),'string');
    assert.equal(await p.checkValidity([[image,image]]),true);
  });
  await test('image pin requires witnessed intent, verified account and board receipt',
    [owner,receipt],async(p,calls)=>{
      const staged=await prepare(p,pin(image));
      const initial=await inspect(p,staged);
      assert.equal(initial.status,'ready');
      assert.equal(calls.length,0);
      const armed=await send(p,initial.pendingData);
      assert.equal(armed.status,'pending');
      assert.equal(armed.pendingData.confirmed,false);
      assert.equal(armed.pendingData.attempting,true);
      route(calls[0],'GET',api+'user_account');
      bearer(calls[0]);
      const ready=await inspect(p,armed.pendingData);
      assert.equal(ready.pendingData.confirmed,true);
      assert.equal(calls.length,1);
      eq(await send(p,ready.pendingData),completed);
      eq(payload(calls[1]),{link:settings.link,title:settings.title,description:message,
        dominant_color:settings.dominant_color,board_id:settings.board,alt_text:image.alt,
        media_source:{source_type:'image_url',url:image.path}});
      await assert.rejects(inspect(p,ready.pendingData),BadBody);
    });
  await test('reconnection before witness or final create cannot redirect an armed pin',[owner],async p=>{
    const initial=await prepare(p,pin(image));
    const armed=(await send(p,initial)).pendingData;
    assert.equal(armed.accountId,profile.internalId);
    const changed={...profile,internalId:'909'};
    await assert.rejects(p.checkPostStatus(fake,clone(armed),changed),BadBody);
    const confirmed=(await inspect(p,armed)).pendingData;
    await assert.rejects(p.finalizePost(fake,clone(confirmed),changed),BadBody);
  });
  await test('unbound in-flight intent cannot create under an arbitrary account',[],async p=>{
    const state={...await prepare(p,pin(image)),attempting:true};
    await assert.rejects(inspect(p,state),BadBody);
    await assert.rejects(send(p,{...state,confirmed:true}),BadBody);
  });
  await test('legacy carousel retains image order and limits alt text',[owner,receipt],async(p,calls)=>{
    eq(await publish(p,pin({...other,alt:'a'.repeat(504)},image)),success);
    const body=payload(calls[1]);
    eq(body.media_source,{source_type:'multiple_image_urls',items:[{url:other.path},{url:image.path}]});
    assert.equal(body.alt_text.length,500);
  });
  await test('account mismatch stops before creation',[reply({id:'900'})],async p=>assert.rejects(publish(p),BadBody));
  await test('expired account check permits token refresh before arming',[reply({},401)],
    async p=>assert.rejects(publish(p),RefreshToken));
  for(const [label,response] of [
    ['missing ID',reply({privateDetail:'hidden'})],['malformed ID',reply({id:'abc'})],
    ['different board',reply({id,board_id:'12'})],['explicit error with ID',reply({id,error:'denied'})],
    ['ambiguous server failure',reply({},500)],['lost response',{error:true}],
  ]) await test(label+' never replays pin creation',[owner,response],async(p,calls)=>{
    await assert.rejects(publish(p),e=>e instanceof BadBody && !JSON.stringify(e.details).includes('hidden'));
    payload(calls[1]);
  });

  const registration={media_id:'983',upload_url:'https://upload.invalid/object',
    upload_parameters:{key:'object',policy:'synthetic'}};
  const processing=status=>reply({media_id:registration.media_id,status});
  const ready=processing('succeeded');
  class Form {
    entries=[];
    append(name,value){this.entries.push([name,value]);}
  }
  await test('video form, processing, cover and witnessed single pin',
    [reply(registration),processing('processing'),ready,owner,ready,receipt],async(p,calls,delays)=>{
      // Storage and stream are in memory. No library or filesystem can read this path.
      const uploads=[];
      p.getSsrfSafeAxios=()=>({
        get:async(path,opts)=>{uploads.push([path,opts]);return {data:'synthetic-stream'};},
        post:async(url,form,opts)=>uploads.push([url,form.entries,opts]),
      });
      eq(await publish(p,pin(image,movie)),success);
      route(calls[0],'POST',api+'media');
      bearer(calls[0]);
      eq(JSON.parse(calls[0].body),{media_type:'video'});
      eq(uploads,[[movie.path,{responseType:'stream'}],[registration.upload_url,
        [['key','object'],['policy','synthetic'],['file','synthetic-stream']],{maxRedirects:0}]]);
      eq(delays,[20000]);
      for(const i of [1,2,4]){
        route(calls[i],'GET',api+'media/983');
        bearer(calls[i]);
      }
      const body=payload(calls[5]);
      assert.equal(body.alt_text,movie.alt);
      eq(body.media_source,{source_type:'video_id',media_id:'983',cover_image_url:image.path});
    },{formData:Form});
  for(const [label,invalid] of [['missing media ID',{media_id:''}],['insecure upload',{upload_url:'http://upload.invalid'}],
    ['absent form fields',{upload_parameters:{}}]]){
    await test(label+' stops before media transfer',[reply({...registration,...invalid})],
      async p=>assert.rejects(prepare(p,pin(movie,image)),BadBody));
  }
  for(const [label,response] of [['failed processing',processing('failed')],
    ['unrelated media',reply({media_id:'17',status:'succeeded'})]]){
    await test(label+' cannot authorize creation',[response],
      async p=>assert.rejects(inspect(p,{mediaId:'983'}),BadBody));
  }
  const stats=(p,days=7)=>p.postAnalytics(profile.internalId,fake,id,days);
  const summary=reply({all:{summary_metrics:{IMPRESSION:10,PIN_CLICK:0,OUTBOUND_CLICK:'3',SAVE:null},
    lifetime_metrics:{SAVE:100}}});
  const query={start_date:'2030-04-12',end_date:day};
  await test('pin summary counts are scoped to the requested period, zero is not missing',
    [summary],async(p,calls)=>{
      eq(metrics(await stats(p)),{Impressions:'10','Pin Clicks':'0','Outbound Clicks':'3'});
      route(calls[0],'GET',api+'pins/'+id+'/analytics',{...query,metric_types:'IMPRESSION,PIN_CLICK,OUTBOUND_CLICK,SAVE'});
      bearer(calls[0]);
    });
  await test('daily account counts survive missing rates and omit withheld measures',
    [reply({all:{daily_metrics:[
      {date:query.start_date,data_status:'READY',metrics:{IMPRESSION:0,SAVE:'2',ENGAGEMENT:-1}},
      {date:'2030-04-13',data_status:'PROCESSING',metrics:{SAVE:999}},
      {date:day,metrics:{PIN_CLICK_RATE:0.25,PIN_CLICK:1,IMPRESSION:null}},
    ]}})],async(p,calls)=>{
      eq(p.analyticsDays(),[7,30,90]);
      const rows=await p.analytics(profile.internalId,fake,7);
      eq(metrics(rows),{'Pin click rate':'0.25',Impressions:'0','Pin Clicks':'1',Saves:'2'});
      assert(rows[0].ratio && rows[0].average);
      assert(rows.every(row=>row.data.length===1));
      route(calls[0],'GET',api+'user_account/analytics',query);
      bearer(calls[0]);
    });
  await test('daily samples validate calendar dates and deduplicate without inventing a disputed count',
    [reply({all:{daily_metrics:[
      {date:day,metrics:{IMPRESSION:15,SAVE:2}},
      {date:'2030-02-29',metrics:{IMPRESSION:100}},
      {date:'2030-03-01T00:00:00Z',metrics:{IMPRESSION:80}},
      {date:'2030-03-01',metrics:{IMPRESSION:0,SAVE:1}},
      {date:'2030-03-01',metrics:{IMPRESSION:'0',SAVE:3}},
      {date:day,metrics:{IMPRESSION:15,SAVE:2}},
    ]}})],async p=>{
      eq(await p.analytics(profile.internalId,fake,90),[
        {label:'Impressions',aggregation:'sum',data:[{total:'0',date:'2030-03-01'},{total:'15',date:day}]},
        {label:'Saves',aggregation:'sum',data:[{total:'2',date:day}]},
      ]);
    });
  await test('90 day ceiling bounds pin and account windows',[summary],async(p,calls)=>{
    eq(await p.analytics(profile.internalId,fake,7,90),[]);
    await stats(p,365);
    assert.equal(calls[0].url.searchParams.get('start_date'),'2030-01-19');
  });
  await test('empty account report contains no invented totals',[reply({})],
    async p=>eq(await p.analytics(profile.internalId,fake,7),[]));
  await test('pin authentication failure permits refresh',[reply({},401)],async p=>assert.rejects(stats(p),RefreshToken));
  await test('account authentication failure permits refresh',[reply({},401)],
    async p=>assert.rejects(p.analytics(profile.internalId,fake,7),RefreshToken));
};
