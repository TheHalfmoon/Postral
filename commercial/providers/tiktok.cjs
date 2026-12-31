'use strict';
const assert = require('node:assert/strict');

// Real adapter methods, with synthetic range markers in place of media bytes.
module.exports = async function tiktok({
  check, fake, profile, item, reply, eq, metrics, day, route, bearer, prepare, BadBody, RefreshToken, message,
}) {
  const test = (...args)=>check('tiktok',...args);
  const api='https://open.tiktokapis.com/v2/';
  const publish=api+'post/publish/';
  const upload='https://open-upload.tiktokapis.com/upload/?upload_id=synthetic';
  const photo='https://media.invalid/photo.jpg?size=1080&v=3&preview=a.mp4';
  const clip='https://media.invalid/clip.MP4';
  const image=(settings={})=>item({media:[{path:photo}],settings});
  const video=(settings={})=>item({media:[{path:clip,thumbnailTimestamp:0}],settings});
  const pid='p_pub_url~v2.51';
  const vid='v_pub_file~v2.35';
  const draft='v_inbox_file~v2.12';
  const id='7381216453029151234';
  const url='https://www.tiktok.com/@fixture/';
  const init=(publish_id,upload_url)=>reply({data:{publish_id,upload_url},error:{code:'ok'}});
  const state=(status,ids)=>reply({data:{status,publicaly_available_post_id:ids},error:{code:'ok'}});
  const done=state('PUBLISH_COMPLETE',[id]);
  const poll=(p,publishId=pid)=>p.checkPostStatus(fake,{publishId},profile);
  const query=(p)=>p.postAnalytics('104',fake,id,7);
  const stream={
    mediaSize:async()=>12,
    tiktokChunkStream:async(path,start,end)=>({body:{path,start,end},release() {}}),
  };
  const rejected=err=>err instanceof BadBody && /receipt/.test(err.message) &&
    !JSON.stringify(err.details).includes('synthetic-detail');

  await test('empty selection, mixed uppercase MP4 and oversized image blocked before init',[],async p=>{
    assert.notEqual(await p.checkValidity([[]]),true);
    assert.notEqual(await p.checkValidity([[{path:clip},{path:photo}]]),true);
    assert.match(await p.checkValidity([[{path:photo}]]),/1080/);
    await assert.rejects(prepare(p),BadBody);
    await assert.rejects(prepare(p,item({media:[{path:photo},{path:clip}]})),BadBody);
  },{getImageDimensions:async()=>({width:1090,height:1200})});
  await test('photo defaults to direct posting and preserves signed URLs and bilingual copy',
    [init(pid),state('PROCESSING_DOWNLOAD'),done],async(p,calls)=>{
      const pending=await prepare(p,image({title:'T'.repeat(98),comment:'true',autoAddMusic:'yes'}));
      eq(pending,{publishId:pid});
      route(calls[0],'POST',publish+'content/init/');
      bearer(calls[0]);
      eq(JSON.parse(calls[0].body),{
        post_info:{title:'T'.repeat(90),description:message,privacy_level:'PUBLIC_TO_EVERYONE',
          disable_comment:false,brand_content_toggle:false,brand_organic_toggle:false,auto_add_music:true},
        post_mode:'DIRECT_POST',media_type:'PHOTO',
        source_info:{source:'PULL_FROM_URL',photo_cover_index:0,photo_images:[photo]},
      });
      eq(await poll(p),{status:'pending',pendingData:pending});
      eq(await poll(p),{status:'completed',postId:id,releaseURL:url+'photo/'+id});
      for(const call of calls.slice(1)){
        route(call,'POST',publish+'status/fetch/');
        bearer(call);
        eq(JSON.parse(call.body),{publish_id:pid});
      }
    });
  await test('explicit photo inbox ignores direct-only settings',[init('p_inbox_url~v2.1')],async(p,calls)=>{
    await prepare(p,image({content_posting_method:'UPLOAD',title:'Example',comment:true,autoAddMusic:'yes'}));
    const body=JSON.parse(calls[0].body);
    eq(body.post_info,{title:'Example',description:message});
    assert.equal(body.post_mode,'MEDIA_UPLOAD');
  });
  await test('video streams a single range and preserves creator settings',[init(vid,upload),reply({},201),done],
    async(p,calls)=>{
      await prepare(p,video({duet:true,video_made_with_ai:'true',privacy_level:'SELF_ONLY'}));
      route(calls[0],'POST',publish+'video/init/');
      bearer(calls[0]);
      eq(JSON.parse(calls[0].body),{post_info:{
        title:message,privacy_level:'SELF_ONLY',disable_duet:false,disable_comment:true,disable_stitch:true,
        is_aigc:true,brand_content_toggle:false,brand_organic_toggle:false,video_cover_timestamp_ms:0,
      },source_info:{source:'FILE_UPLOAD',video_size:12,chunk_size:12,total_chunk_count:1}});
      assert.equal(calls[1].url.href,upload);
      assert.equal(calls[1].method,'PUT');
      assert.equal(calls[1].redirect,'error');
      eq(calls[1].headers,{'Content-Type':'video/mp4','Content-Length':'12','Content-Range':'bytes 0-11/12'});
      eq(await poll(p,vid),{status:'completed',postId:id,releaseURL:url+'video/'+id});
    },stream);
  await test('inbox submission stays unresolved until published in the app',
    [init(draft,upload),reply({},201),state('SEND_TO_USER_INBOX'),state('SEND_TO_USER_INBOX'),done],
    async(p,calls)=>{
      await prepare(p,video({content_posting_method:'UPLOAD'}));
      route(calls[0],'POST',publish+'inbox/video/init/');
      const record=await poll(p,draft);
      eq(record,{status:'completed',postId:'missing',releaseURL:'https://www.tiktok.com/messages?lang=en#'+draft});
      const resolve=()=>p.resolveReleaseId(fake,'missing',profile,{},record.releaseURL);
      assert.equal(await resolve(),undefined);
      eq(await resolve(),{postId:id,releaseURL:url+'video/'+id});
    },stream);
  await test('legacy blocking path waits and does not initialize twice',
    [init(pid),state('PROCESSING_UPLOAD'),done],async(p,calls,delays)=>{
      eq(await p.post('104',fake,image(),profile),[{id:'draft-a',postId:id,status:'success',releaseURL:url+'photo/'+id}]);
      eq(delays,[20000]);
    });
  await test('large video final range absorbs remainder; only throttled chunk reopens',
    [reply({},429),...Array(5).fill(reply({},206)),reply({},201)],async(p,calls,delays)=>{
      const size=65*1024*1024, chunk=10*1024*1024;
      const ranges=[];
      let released=0;
      p.tiktokChunkStream=async(_,start,end)=>{
        ranges.push([start,end]);
        return {body:'range',release(){released++;}};
      };
      await p.uploadTikTokVideoBytes(upload,clip,size,'video/mp4');
      assert.equal(released,1);
      eq(delays,[5000]);
      eq(ranges[0],ranges[1]);
      for(let n=0;n<6;n++){
        const start=n*chunk, end=n===5?size-1:start+chunk-1;
        eq(ranges[n+1],[start,end]);
        assert.equal(calls[n+1].headers['Content-Range'],'bytes '+start+'-'+end+'/'+size);
      }
    });
  await test('lost chunk response retains original publish ID for polling',
    [init(vid,upload),{error:true},done],async p=>{
      eq(await prepare(p,video()),{publishId:vid});
      assert.equal((await poll(p,vid)).postId,id);
    },stream);
  await test('explicit upload rejection stops immediately',[init(vid,upload),reply({},400)],
    async p=>assert.rejects(prepare(p,video()),BadBody),stream);
  await test('zero size never starts a video upload',[],async p=>assert.rejects(prepare(p,video()),BadBody),
    {mediaSize:async()=>0});
  for(const [name,response,posts] of [
    ['missing ID',reply({private:'synthetic-detail'}),image()],
    ['invalid ID',init('  '),image()],
    ['lost init response',{error:true},image()],
    ['conflicting envelope',reply({data:{publish_id:pid},error:{code:'internal'}}),image()],
    ['missing video upload URL',init(vid),video()],
    ['unrecognized video upload host',init(vid,'https://example.invalid/upload'),video()],
    ['embedded credentials',init(vid,'https://user@open-upload.tiktokapis.com/upload'),video()],
    ['insecure video upload URL',init(vid,'http://example.invalid/upload'),video()],
  ]) await test(name+' blocks unconfirmed submission',[response],async p=>assert.rejects(prepare(p,posts),rejected),stream);
  await test('unquoted 64-bit receipt is exact and nested diagnostic IDs ignored',[],async p=>{
    const parsed=p.parsePublishStatus('{"detail":{"publicaly_available_post_id":[123]},"data":{"publicaly_available_post_id":['+id+']}}');
    assert.equal(parsed.publicPostId,id);
  });
  await test('moderation preserves publish ID until a confirmed public ID appears',
    [state('PUBLISH_COMPLETE'),state('PROCESSING_DOWNLOAD',[id]),done],async p=>{
      eq(await poll(p),{status:'completed',postId:pid,releaseURL:'https://www.tiktok.com/@fixture'});
      const resolve=()=>p.resolveReleaseId(fake,pid,profile,{},'');
      eq(await resolve(),{pending:true});
      eq(await resolve(),{postId:id,releaseURL:url+'photo/'+id});
    });
  await test('private post never requests a public ID',[],async p=>{
    eq(await p.resolveReleaseId(fake,vid,profile,{privacy_level:'SELF_ONLY'},''),{unavailable:true});
  });
  for(const [name,response] of [
    ['partial digit prefix',state('PUBLISH_COMPLETE',[id+'garbage'])],
    ['overflowing int64',state('PUBLISH_COMPLETE',['9223372036854775808'])],
    ['zero ID',state('PUBLISH_COMPLETE',['0'])],
    ['conflicting status',reply({data:{status:'PUBLISH_COMPLETE'},error:{code:'internal'}})],
    ['temporary transport failure',{error:true}],
  ]) await test(name+' cannot confirm publication',[response],async p=>eq(await poll(p),{status:'pending',pendingData:{publishId:pid}}));
  await test('terminal processing failure cannot supply a public receipt',[state('FAILED',[id])],
    async p=>assert.rejects(poll(p),BadBody));
  await test('expired token on status lookup remains refreshable',[reply({error:{code:'access_token_invalid'}})],
    async p=>assert.rejects(poll(p),RefreshToken));

  const grant={access_token:fake,refresh_token:'rotated',expires_in:86400};
  const refresh=p=>p.exchangeRefresh('prior','fixture-app','fixture-secret');
  await test('refresh rotates the token and caps the next refresh interval',
    [reply(grant),reply({data:{user:{open_id:'a-b',display_name:'Demo',username:'tester'}}})],async(p,calls)=>{
      eq(await refresh(p),{accessToken:fake,refreshToken:'rotated',expiresIn:7200,id:'ab',name:'Demo',picture:'',username:'tester'});
      route(calls[0],'POST',api+'oauth/token/');
      eq(Object.fromEntries(new URLSearchParams(calls[0].body)),{client_key:'fixture-app',client_secret:'fixture-secret',
        grant_type:'refresh_token',refresh_token:'prior'});
      bearer(calls[1]);
    });
  for(const [name,response] of [['expired grant',reply({...grant,expires_in:0})],
    ['missing token',reply({...grant,access_token:''})],['denied refresh',reply(grant,403)]]){
    await test(name+' never reaches profile fetch',[response],async p=>assert.rejects(refresh(p)));
  }
  const videos=(...videos)=>reply({data:{videos}});
  const row={id,view_count:19,like_count:0,comment_count:2,share_count:1};
  await test('post observations bind to requested ID and preserve zeros',[videos(row)],async(p,calls)=>{
    const result=await query(p);
    eq(metrics(result),{Views:'19',Likes:'0',Comments:'2',Shares:'1'});
    assert(result.every(r=>r.data[0].date===day));
    eq(JSON.parse(calls[0].body),{filters:{video_ids:[id]}});
    bearer(calls[0]);
  });
  await test('malformed counts excluded from post observations',[videos({...row,comment_count:null,share_count:-1,view_count:'19'})],
    async p=>eq(metrics(await query(p)),{Likes:'0'}));
  await test('another video cannot supply observations or a release link',
    [videos({...row,id:'42'}),videos({id:'42',share_url:url+'video/42'})],async p=>{
      eq(await query(p),[]);
      assert.equal(await p.releaseUrl(fake,id),undefined);
    });
  await test('release links omit client tracking parameters',[videos({id,share_url:url+'video/'+id+'?key=private'})],
    async p=>assert.equal(await p.releaseUrl(fake,id),url+'video/'+id));
  const account=reply({data:{user:{follower_count:5,likes_count:0,video_count:null}}});
  const recent=videos({id},{id:'42'});
  await test('recent totals include only fully observed counters',[account,recent,videos(row,{id:'42',view_count:2,like_count:0})],
    async p=>{
      const rows=await p.analytics('104',fake,7);
      eq(metrics(rows),{Followers:'5','Total Likes':'0',Views:'21','Recent Likes':'0'});
      assert(rows.every(r=>r.aggregation==='latest'));
    });
  await test('incomplete recent video lookup keeps only observed profile stats',[account,recent,videos(row)],
    async p=>eq(metrics(await p.analytics('104',fake,7)),{Followers:'5','Total Likes':'0'}));
  await test('legacy polling after acceptance never refreshes by replaying init',
    [init(pid),reply({error:{code:'access_token_invalid'}})],async p=>{
      await assert.rejects(p.post('104',fake,image(),profile),BadBody);
    });
  await test('refresh cannot bind a different TikTok account',
    [reply({...grant,open_id:'owner'}),reply({data:{user:{open_id:'other'}}})],
    async p=>assert.rejects(refresh(p)));
  await test('share URL must identify the same video as the receipt',
    [videos({id,share_url:url+'video/42'})],
    async p=>assert.equal(await p.releaseUrl(fake,id),undefined));
};
