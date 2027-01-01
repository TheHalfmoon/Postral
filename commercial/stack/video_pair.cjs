'use strict';
// The exact 48-frame H.264 processed in delivery_pair.py, not arbitrary local files.
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {homedir}=require('node:os');
const youtube='https://www.googleapis.com/upload/youtube/v3/videos';
const session=youtube+'?upload_id=local-fixture';
const tiktok='https://open.tiktokapis.com/v2/post/publish/';
const upload='https://upload.tiktokapis.com/local-fixture';
const business='https://business-api.tiktok.com/open_api/v1.3/business/';
let awaitingStatus=true;

module.exports=async function video(target,options,record){
  const bytes=readFileSync(join(homedir(),'synthetic.mp4'));
  const path=readFileSync(join(homedir(),'paired-channel-video'),'utf8');
  assert.match(path,/^http:\/\/127\.0\.0\.1:4200\/uploads\/.+\.mp4$/);
  const length=bytes.length;
  const headers=new Headers(options.headers);
  const method=options.method||'GET';
  const url=target.href;
  if(target.hostname==='127.0.0.1'){
    assert.equal(url,path);
    assert.equal(headers.get('accept-encoding'),'identity');
    assert(!headers.has('authorization'));
    if(method==='HEAD')return new Response(null,{headers:{'Content-Length':String(length)}});
    assert.equal(method,'GET');
    assert.equal(headers.get('Range'),'bytes=0-'+(length-1));
    return new Response(bytes,{status:206,headers:{'Content-Length':String(length),
      'Content-Range':'bytes 0-'+(length-1)+'/'+length}});
  }

  const bearer=provider=>assert.equal(headers.get('Authorization'),'Bearer recording-'+provider);
  const transfer=async()=>{
    assert.equal(method,'PUT');
    assert.equal(headers.get('Content-Length'),String(length));
    assert.equal(headers.get('Content-Type'),'video/mp4');
    assert.equal(headers.get('Content-Range'),'bytes 0-'+(length-1)+'/'+length);
    assert.deepEqual(Buffer.from(await new Response(options.body).arrayBuffer()),bytes);
  };
  if(url===youtube+'?uploadType=resumable&part=id,snippet,status&notifySubscribers=true'){
    record('youtube:session');
    bearer('youtube');
    assert.equal(method,'POST');
    assert.equal(headers.get('X-Upload-Content-Length'),String(length));
    assert.equal(headers.get('X-Upload-Content-Type'),'video/mp4');
    assert.deepEqual(JSON.parse(options.body),{snippet:{title:'Local news',description:'Recording 515 اختبار'},
      status:{privacyStatus:'private',selfDeclaredMadeForKids:false}});
    return new Response(null,{headers:{location:session}});
  }
  if(url===session){
    bearer('youtube');
    assert.equal(method,'PUT');
    if(headers.get('Content-Range')==='bytes */'+length){
      record('youtube:probe');
      assert(!options.body);
      return new Response(null,{status:308});
    }
    record('youtube:upload');
    await transfer();
    return Response.json({id:'example6015'},{status:201});
  }
  if(url===tiktok+'video/init/'){
    record('tiktok:init');
    bearer('tiktok');
    assert.equal(method,'POST');
    const {post_info,source_info}=JSON.parse(options.body);
    assert.deepEqual(source_info,{source:'FILE_UPLOAD',video_size:length,chunk_size:length,total_chunk_count:1});
    assert.equal(post_info.title,'Recording 516 اختبار');
    assert.equal(post_info.privacy_level,'SELF_ONLY');
    assert.equal(post_info.disable_comment,true);
    return Response.json({error:{code:'ok'},data:{publish_id:'v_local',upload_url:upload}});
  }
  if(url===upload){
    record('tiktok:upload');
    assert(!headers.has('Authorization'));
    await transfer();
    return new Response(null,{status:201});
  }
  if(url===tiktok+'status/fetch/'){
    record('tiktok:check');
    bearer('tiktok');
    assert.equal(method,'POST');
    assert.deepEqual(JSON.parse(options.body),{publish_id:'v_local'});
    // Use an unquoted identifier beyond JavaScript integer precision.
    return new Response('{"error":{"code":"ok"},"data":{"status":"PUBLISH_COMPLETE","publicaly_available_post_id":[9007199254741017]}}');
  }
  if(url===business+'video/publish/'){
    record('tiktok-business:create');
    assert.equal(headers.get('Access-Token'),'recording-tiktok-business');
    assert.equal(method,'POST');
    const body=JSON.parse(options.body);
    assert.equal(body.business_id,'517');
    assert.equal(body.video_url,path);
    assert.equal(body.post_info.caption,'Recording 517 اختبار');
    assert.equal(body.post_info.disable_comment,true);
    return Response.json({code:0,data:{share_id:'v_business'}});
  }
  if(url===business+'publish/status/?business_id=517&publish_id=v_business'){
    record('tiktok-business:check');
    assert.equal(headers.get('Access-Token'),'recording-tiktok-business');
    assert.equal(method,'GET');
    if(awaitingStatus){
      awaitingStatus=false;
      return Response.json({code:0,data:{status:'PROCESSING_DOWNLOAD'}});
    }
    return new Response('{"code":0,"data":{"status":"PUBLISH_COMPLETE","post_ids":[9007199254741019]}}');
  }
  record('unexpected-video');
  throw Error('Unrecognized video request');
};
