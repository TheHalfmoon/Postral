'use strict';
// This module never delegates to a network client. Each call must match one fixture.
const assert=require('node:assert/strict');
module.exports=(target,options,image,record)=>{
  const headers=new Headers(options.headers);
  const token=headers.get('Authorization');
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
