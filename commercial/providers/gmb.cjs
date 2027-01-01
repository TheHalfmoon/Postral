'use strict';
const assert = require('node:assert/strict');

module.exports = async ({check, fake, item, reply, eq, route, bearer, BadBody, RefreshToken, message}) => {
  const test = (...args) => check('gmb', ...args);
  const accounts = 'https://mybusinessaccountmanagement.googleapis.com/v1/accounts';
  const info = 'https://mybusinessbusinessinformation.googleapis.com/v1/';
  const readMask = 'name,title,storefrontAddress,metadata';
  const account = {name:'accounts/17'};
  const location = {name:'locations/23', title:'متجر', storefrontAddress:{addressLines:['3 Lane'], locality:'Riyadh'}};
  const id = account.name + '/' + location.name;
  const photo = 'https://media.invalid/shop.png';
  const profile = {mediaFormat:'PHOTO', locationAssociation:{category:'PROFILE'}, googleUrl:photo};
  const listed = {id, name:location.title, address:'3 Lane, Riyadh', picture:{data:{url:photo}},
    accountName:account.name, locationName:location.name};
  const accountPage = reply({accounts:[account]});
  const locations = reply({locations:[location]});
  const token = 'page+/=&';
  await test('account and location pagination, photo choice and account failure isolation', [
    reply({accounts:[{name:'accounts/10'}], nextPageToken:token}), accountPage, {error:true},
    reply({locations:[location], nextPageToken:token}),
    reply({mediaItems:[{googleUrl:'https://media.invalid/other.png'},profile]}),
    reply({locations:[{name:'locations/24'}]}), {error:true},
  ], async (p, calls) => {
    eq(await p.pages(fake), [listed, {id:'accounts/17/locations/24', name:'Unnamed Location',
      address:'', picture:{data:{url:''}}, accountName:account.name, locationName:'locations/24'}]);
    calls.forEach(bearer);
    route(calls[0], 'GET', accounts);
    route(calls[1], 'GET', accounts, {pageToken:token});
    route(calls[2], 'GET', info+'accounts/10/locations', {readMask});
    route(calls[3], 'GET', info+'accounts/17/locations', {readMask});
    route(calls[4], 'GET', info+'locations/23/media');
    route(calls[5], 'GET', info+'accounts/17/locations', {readMask,pageToken:token});
    route(calls[6], 'GET', info+'locations/24/media');
  });
  await test('empty account list ends discovery', [reply({})], async p => eq(await p.pages(fake), []));
  await test('reconnect requires the exact account and location', [accountPage, locations, reply({})],
    async p => assert.rejects(p.reConnect('1', 'accounts/18/locations/23', fake), /Location not found/));
  await test('reconnect refreshes details and preserves full posting path', [
    accountPage, locations, reply({}), reply({...location,title:'New name'}), reply({mediaItems:[profile]}),
  ], async (p,calls) => {
    eq(await p.reConnect('1', id, fake), {id, name:'New name', picture:photo, username:'', accessToken:fake});
    calls.forEach(bearer);
    route(calls[3], 'GET', info+location.name, {readMask});
    route(calls[4], 'GET', info+location.name+'/media');
  });

  await test('text and single photo limits', [], async p => {
    assert.equal(p.maxLength(), 1500);
    assert.equal(await p.checkValidity([], {}), true);
    assert.equal(await p.checkValidity([[{path:photo}]], {}), true);
    assert.match(await p.checkValidity([[{path:photo},{path:photo}]], {}), /one image/);
    assert.match(await p.checkValidity([[{path:'clip.mp4'}]], {}), /video/);
    assert.match(await p.checkValidity([], {topicType:'EVENT'}), /event title/);
  });
  const url = 'https://mybusiness.googleapis.com/v4/'+id+'/localPosts';
  const name = id+'/localPosts/30';
  const searchUrl = 'https://www.google.com/search?q=fixture';
  const link = 'https://shop.invalid/order?a=1&b=2';
  const standard = {languageCode:'en', summary:message, topicType:'STANDARD'};
  const post = (p,props) => p.post(id, fake, item(props));
  async function publish(label, props, body, receipt = {name, searchUrl, state:'LIVE'}) {
    await test(label, [reply(receipt,201)], async (p,calls) => {
      eq(await post(p,props), [{id:'draft-a', postId:name, status:'success',
        releaseURL:receipt.searchUrl || 'https://business.google.com/locations/23'}]);
      route(calls[0], 'POST', url);
      bearer(calls[0]);
      assert.equal(calls[0].headers['Content-Type'], 'application/json');
      eq(JSON.parse(calls[0].body), body);
    });
  }
  await publish('standard post defaults and location fallback', {}, standard, {name,state:'LIVE'});
  for (const [reason,badLink] of [['invalid URL','not a link'],['unsafe scheme','javascript:void(0)'],
    ['embedded user','https://user@www.google.com/']]) {
    await test('valid receipt preserves success despite '+reason, [reply({name,searchUrl:badLink})], async p => {
      eq(await post(p), [{id:'draft-a',postId:name,status:'success',releaseURL:'https://business.google.com/locations/23'}]);
    });
  }
  await publish('single photo and order action', {media:[{path:photo}],settings:{callToActionType:'ORDER',callToActionUrl:link}},
    {...standard,media:[{mediaFormat:'PHOTO',sourceUrl:photo}],callToAction:{actionType:'ORDER',url:link}});
  await publish('disabled action omits stale URL', {settings:{callToActionType:'NONE',callToActionUrl:link}}, standard);
  await publish('event spans midnight and year boundary', {settings:{topicType:'EVENT',eventTitle:'عرض',
    eventStartDate:'2030-12-31',eventEndDate:'2031-01-01',eventStartTime:'23:05',eventEndTime:'00:00'}},
    {...standard,topicType:'EVENT',event:{title:'عرض',schedule:{
      startDate:{year:2030,month:12,day:31},endDate:{year:2031,month:1,day:1},
      startTime:{hours:23,minutes:5,seconds:0,nanos:0},endTime:{hours:0,minutes:0,seconds:0,nanos:0},
    }}});
  await publish('all-day event omits clock fields', {settings:{topicType:'EVENT',eventTitle:'Open',
    eventStartDate:'2030-04-11',eventEndDate:'2030-04-12'}}, {...standard,topicType:'EVENT',
    event:{title:'Open',schedule:{startDate:{year:2030,month:4,day:11},endDate:{year:2030,month:4,day:12}}}});
  await publish('coupon redemption and terms', {settings:{topicType:'OFFER',offerCouponCode:'SAVE',
    offerRedeemUrl:link,offerTerms:'One per visitor'}}, {...standard,topicType:'OFFER',
    offer:{couponCode:'SAVE',redeemOnlineUrl:link,termsConditions:'One per visitor'}});

  await test('invalid location paths fail before creating a post', [], async p => {
    for (const path of ['locations/23',id+'/other',id+'?redirect=1',id+'/..','accounts//locations/23']) {
      await assert.rejects(p.post(path,fake,item()), BadBody);
    }
  });
  await test('expired credential guidance identifies the correct platform', [], async p => {
    const failure = p.handleErrors('Unauthorized',401);
    assert.equal(failure.type,'refresh-token');
    assert.match(failure.value,/Google Business Profile/);
    assert.doesNotMatch(failure.value,/YouTube/);
  });
  for (const [reason, response, expected] of [
    ['policy rejection with a resource name',reply({name,state:'REJECTED'}),BadBody],
    ['missing resource name',reply({searchUrl}),BadBody],
    ['non-string resource name',reply({name:[name]}),BadBody],
    ['cross-account receipt',reply({name:'accounts/18/locations/23/localPosts/30'}),BadBody],
    ['cross-location receipt',reply({name:'accounts/17/locations/24/localPosts/30'}),BadBody],
    ['missing post identifier',reply({name:id+'/localPosts/'}),BadBody],
    ['nested resource',reply({name:name+'/media/99'}),BadBody],
    ['query in resource name',reply({name:name+'?id=99'}),BadBody],
    ['malformed response',{raw:'{'},BadBody],
    ['expired authentication',reply({error:'UNAUTHENTICATED'},401),RefreshToken],
    ['bare authentication challenge',reply({},401),RefreshToken],
    ['lost location permission',reply({error:'PERMISSION_DENIED'},403),BadBody],
    ['forbidden with misleading authentication text',reply({error:'Unauthorized'},403),BadBody],
    ['server failure mentioning Unauthorized',reply({error:'Unauthorized'},500),BadBody],
    ['server failure mentioning UNAUTHENTICATED',reply({error:'UNAUTHENTICATED'},500),BadBody],
    ['server failure mentioning invalid_grant',reply({error:'invalid_grant'},500),BadBody],
    ['deleted location',reply({error:'NOT_FOUND'},404),BadBody],
    ['invalid content',reply({error:'INVALID_ARGUMENT'},400),BadBody],
    ['exhausted quota',reply({error:'RESOURCE_EXHAUSTED'},429),BadBody],
    ['server error',reply({},500),BadBody],
    ['lost response',{error:true},/synthetic connection lost/],
  ]) {
    await test('no create replay after '+reason, [response], async (p,calls,delays) => {
      await assert.rejects(post(p), expected);
      route(calls[0], 'POST', url);
      assert.deepEqual(delays, []);
    });
  }

  const labels = {WEBSITE_CLICKS:'Website Clicks', CALL_CLICKS:'Phone Calls',
    BUSINESS_DIRECTION_REQUESTS:'Direction Requests', BUSINESS_IMPRESSIONS_DESKTOP_MAPS:'Desktop Map Views',
    BUSINESS_IMPRESSIONS_MOBILE_MAPS:'Mobile Map Views'};
  const series = Object.keys(labels).map((dailyMetric,i) => ({dailyMetric,
    timeSeries:{datedValues:[{date:{year:2030,month:4,day:9},value:String(i)}]}}));
  await test('location performance maps all requested metrics including explicit zero', [
    reply({multiDailyMetricTimeSeries:[
      {dailyMetricTimeSeries:series.slice(0,2)},
      {dailyMetricTimeSeries:[...series.slice(2),{...series[0],dailySubEntityType:{dayOfWeek:'MONDAY'}}]},
    ]}),
  ], async (p,calls) => {
    eq(p.analyticsDays(), [7,30,90]);
    eq(await p.analytics(id,fake,30), Object.values(labels).map((label,i) => ({
      label, aggregation:'sum', data:Array.from({length:30},(_,index)=>({
        date:new Date(Date.UTC(2030,2,20+index)).toISOString().slice(0,10),
        total:index===20?String(i):'',
      })),
    })));
    bearer(calls[0]);
    const call = calls[0];
    const target = 'https://businessprofileperformance.googleapis.com/v1/locations/23:fetchMultiDailyMetricsTimeSeries';
    assert.deepEqual(call.url.searchParams.getAll('dailyMetrics'), Object.keys(labels));
    const address = new URL(call.url);
    address.searchParams.delete('dailyMetrics');
    route({...call,url:address}, 'GET', target, {
      'dailyRange.startDate.year':'2030','dailyRange.startDate.month':'3','dailyRange.startDate.day':'20',
      'dailyRange.endDate.year':'2030','dailyRange.endDate.month':'4','dailyRange.endDate.day':'18',
    });
  });
  const sparse={multiDailyMetricTimeSeries:[{dailyMetricTimeSeries:[{
    dailyMetric:'CALL_CLICKS',timeSeries:{datedValues:[
      [12,99],[11,'2'],[9,0],[8,'12x'],[7,3],[7,4],[6,'9007199254740992'],[5],
    ].map(([day,value])=>({date:{year:2030,month:4,day},value}))},
  }]}]};
  await test('prior week excludes overlap, gaps, duplicates and malformed counts', [reply(sparse)], async (p,calls)=>{
    const [row]=await p.analytics(id,fake,7,7);
    eq(row.data,Array.from({length:7},(_,i)=>({
      date:'2030-04-'+String(5+i).padStart(2,'0'),total:i===0||i===4?'0':i===6?'2':'',
    })));
    assert.equal(calls[0].url.searchParams.get('dailyRange.startDate.day'),'5');
    assert.equal(calls[0].url.searchParams.get('dailyRange.endDate.day'),'11');
  });
  await test('failed performance response with plausible metrics is unavailable', [reply(sparse,503)],
    async p=>eq(await p.analytics(id,fake,7),[]));
  await test('invalid windows do not request data', [], async p=>{
    for (const days of [0,-1,1.5,91]) eq(await p.analytics(id,fake,days),[]);
  });
  for (const [reason,response] of [['empty series',reply({multiDailyMetricTimeSeries:[]})],
    ['unavailable API',{error:true}],['invalid JSON',{raw:'{'}]]) {
    await test('no location totals for '+reason, [response], async p => eq(await p.analytics(id,fake,7), []));
  }
  await test('individual post has no location metrics', [], async p => eq(await p.postAnalytics(id,fake,name,7), []));
};
