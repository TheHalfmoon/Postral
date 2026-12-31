'use strict';
const assert = require('node:assert/strict');

module.exports = async function youtube({check,fake,profile,item,reply,eq,metrics,day,route,
  bearer,prepare,BadBody,RefreshToken,message}) {
  const test=(...args)=>check('youtube',...args);
  const videoId='abcD_-01234';
  const completed={status:'completed',postId:videoId,releaseURL:'https://www.youtube.com/watch?v='+videoId};
  const uploadUri='https://www.googleapis.com/upload/youtube/v3/videos?upload_id=opaque';
  const path='https://storage.invalid/video.mp4';
  const thumbnail='https://storage.invalid/poster.jpg';
  const session={uploadUri,path,thumbnail:'',videoSize:32,uploadedBytes:0,postDbId:'draft-a'};
  const opened=reply({},200,{location:uploadUri});
  const ack=range=>reply({},308,range?{range}:{});
  const probe=(p,data=session)=>p.checkPostStatus(fake,data,profile);
  const finalize=(p,data=session)=>p.finalizePost(fake,data,profile);
  const validatePut=(call,range)=>{
    route(call,'PUT','https://www.googleapis.com/upload/youtube/v3/videos',{upload_id:'opaque'});
    bearer(call);
    assert.equal(call.redirect,'manual');
    assert.equal(call.headers['Content-Range'],range);
  };
  // File access and the media store stay outside the extracted methods.
  const start=(p,size=32)=>{
    p.youtubeMediaSize=async media=>{assert.equal(media,path);return size;};
    return prepare(p,item({media:[{path,thumbnail:'fallback'}],settings:{
      thumbnail:{path:thumbnail},title:'A guide',tags:[{label:'help'}],
      type:'private',selfDeclaredMadeForKids:'yes',made_with_ai:true,
    }}));
  };
  const rangeStub=p=>{
    const reads=[];
    p.youtubeChunkStream=async (file,start,end)=>{
      reads.push([file,start,end]);
      return 'memory-only';
    };
    return reads;
  };

  await test('accept exactly one MP4 and ignore query suffixes',[],async p=>{
    assert.equal(await p.checkValidity([[{path:path+'?format=png'}]]),true);
    for(const files of [[],[{path},{path}],[{path:'https://storage.invalid/a.jpg?x=.mp4'}]]){
      assert.equal(typeof await p.checkValidity([files]),'string');
    }
  });
  await test('resumable initiation preserves privacy, disclosure, title, tags and thumbnail priority',
    [opened],async(p,calls)=>{
      eq(await start(p),{...session,thumbnail});
      const call=calls[0];
      route(call,'POST','https://www.googleapis.com/upload/youtube/v3/videos',
        {uploadType:'resumable',part:'id,snippet,status',notifySubscribers:'true'});
      bearer(call);
      assert.equal(call.redirect,'error');
      assert.equal(call.headers['X-Upload-Content-Length'],'32');
      assert.equal(call.headers['X-Upload-Content-Type'],'video/mp4');
      eq(JSON.parse(call.body),{snippet:{title:'A guide',description:message,tags:['help']},
        status:{privacyStatus:'private',selfDeclaredMadeForKids:true,containsSyntheticMedia:true}});
    });
  await test('invalid media length refuses session creation',[],async p=>{
    for(const size of [0,-1,NaN,3.5]) await assert.rejects(start(p,size),BadBody);
  });
  await test('missing session location refuses upload',[reply({})],async p=>assert.rejects(start(p),BadBody));
  await test('off-origin location rejected before sending any video bytes',
    [reply({},200,{location:'https://media.invalid/upload?upload_id=opaque'})],
    async p=>assert.rejects(start(p),BadBody));
  await test('restored sessions require an HTTPS YouTube upload endpoint',[],async p=>{
    for(const uri of [uploadUri.replace('https:','http:'),uploadUri.replace('www.','other.'),
      uploadUri.replace('/upload/','/other/'),uploadUri.split('?')[0]]){
      await assert.rejects(finalize(p,{...session,uploadUri:uri}),BadBody);
    }
  });
  await test('probe redirect never forwards bearer',[reply({},307,{location:'https://media.invalid'})],
    async(p,calls)=>{
      await assert.rejects(probe(p),BadBody);
      validatePut(calls[0],'bytes */32');
    });
  await test('resume uses the new server offset, including a second probe before reading',
    [ack('bytes=0-3'),ack('bytes=0-7'),reply({id:videoId},201)],async(p,calls)=>{
      const reads=rangeStub(p);
      const ready=await probe(p);
      eq(ready,{status:'ready',pendingData:{...session,uploadedBytes:4}});
      eq(await finalize(p,ready.pendingData),completed);
      eq(reads,[[path,8,31]]);
      validatePut(calls[0],'bytes */32');
      validatePut(calls[1],'bytes */32');
      validatePut(calls[2],'bytes 8-31/32');
      assert.equal(calls[2].headers['Content-Length'],'24');
      assert.equal(calls[2].body,'memory-only');
    });
  await test('large upload advances in 8 MiB chunks without reading files',
    [ack(),ack('bytes=0-8388607'),reply({id:videoId})],async(p,calls)=>{
      const reads=rangeStub(p);
      eq(await finalize(p,{...session,videoSize:8388611}),completed);
      eq(reads,[[path,0,8388607],[path,8388608,8388610]]);
      validatePut(calls[2],'bytes 8388608-8388610/8388611');
    });
  await test('lost final acknowledgement recovers by probe without sending more bytes',
    [ack(),{error:true},reply({id:videoId})],async(p,calls)=>{
      const reads=rangeStub(p);
      await assert.rejects(finalize(p),/connection lost/);
      eq(await probe(p),completed);
      validatePut(calls[2],'bytes */32');
      eq(reads,[[path,0,31]]);
    });
  await test('stale chunk acknowledgement stops the batch without replay',
    [ack('bytes=0-7'),ack('bytes=0-7')],async p=>{
      const reads=rangeStub(p);
      eq(await finalize(p),{status:'pending',pendingData:{...session,uploadedBytes:8}});
      eq(reads,[[path,8,31]]);
    });
  for(const [name,response,expected] of [
    ['missing receipt',reply({}),BadBody],
    ['malformed receipt',reply({id:'undefined'}),BadBody],
    ['failed resource with ID',reply({id:videoId,status:{uploadStatus:'failed'}}),BadBody],
    ['noncontiguous prefix',ack('bytes=2-4'),BadBody],
    ['beyond source',ack('bytes=0-32'),BadBody],
    ['expired session',reply({},410),BadBody],
    ['expired access',reply({},401),RefreshToken],
  ]) await test('probe refuses '+name,[response],async p=>assert.rejects(probe(p),expected));
  await test('missing final chunk receipt cannot complete',[ack(),reply({},201)],async p=>{
    rangeStub(p);
    await assert.rejects(finalize(p),BadBody);
  });
  await test('server outage retains resumable state',[reply({},503)],async p=>{
    eq(await probe(p),{status:'pending',pendingData:session});
  });
  const processing=(processingStatus,id=videoId)=>reply({items:[{id,processingDetails:{processingStatus}}]});
  await test('thumbnail waits for matching completed processing',
    [reply({id:videoId}),processing('processing'),processing('succeeded','other'),processing('succeeded')],
    async(p,calls)=>{
      const first=await probe(p,{...session,thumbnail});
      assert.equal(first.status,'pending');
      assert.equal(first.pendingData.videoId,videoId);
      const second=await probe(p,first.pendingData);
      assert.equal(second.status,'pending');
      assert.equal((await probe(p,second.pendingData)).status,'ready');
      for(const call of calls.slice(1)){
        route(call,'GET','https://www.googleapis.com/youtube/v3/videos',{part:'processingDetails',id:videoId});
        bearer(call);
      }
    });
  await test('failed processing never authorizes thumbnail completion',[processing('failed')],
    async p=>assert.rejects(probe(p,{...session,thumbnail,videoId}),BadBody));

  await test('processing timeout cannot enable an unverified thumbnail',[],async p=>{
    await assert.rejects(probe(p,{...session,thumbnail,videoId,processingSince:1}),BadBody);
  });
  const legacy=p=>{
    p.youtubeMediaSize=async()=>32;
    return p.post(profile.internalId,fake,item({media:[{path}]}),profile);
  };
  await test('legacy upload recovers the lost receipt within the same session',
    [opened,ack(),{error:true},reply({id:videoId})],async(p,calls)=>{
      const reads=rangeStub(p);
      eq(await legacy(p),[{id:'draft-a',postId:videoId,releaseURL:completed.releaseURL,status:'success'}]);
      eq(reads,[[path,0,31]]);
      validatePut(calls[3],'bytes */32');
    });
  await test('legacy ambiguous outcome fails without another session',
    [opened,ack(),{error:true},{error:true}],async p=>{
      rangeStub(p);
      await assert.rejects(legacy(p),BadBody);
    });
  await test('legacy thumbnail waits for processing and stops on provider failure',
    [opened,ack(),reply({id:videoId}),processing('processing'),processing('failed')],async(p,calls,delays)=>{
      rangeStub(p);
      p.youtubeMediaSize=async()=>32;
      await assert.rejects(p.post(profile.internalId,fake,item({media:[{path,thumbnail}]}),profile),BadBody);
      eq(delays,[5000]);
    });

  // The SDK boundary has no imports, environment, transport or token refresh.
  // Check the exact auth and API calls outside provider catch blocks.
  const sdk=async(name,method,data,run)=>{
    const auth=[],queries=[];
    const client={setCredentials:input=>auth.push(input)};
    const invoke=async query=>{
      queries.push(query);
      if(data===401) throw {response:{status:401}};
      return {data};
    };
    await test(name,[],async p=>{
      await run(p,queries);
      eq(auth,[{access_token:fake}]);
      assert.equal(queries.length,1);
    },{clientAndYoutube:()=>({client,
      youtube:()=>({videos:{list:method==='video'?invoke:undefined}}),
      youtubeAnalytics:()=>({reports:{query:method==='report'?invoke:undefined}}),
    })});
  };
  const stats=p=>p.postAnalytics(profile.internalId,fake,videoId,7);
  const resource={id:videoId,snippet:{channelId:profile.internalId},statistics:{
    viewCount:'9007199254740993',likeCount:'0',commentCount:null,favoriteCount:'-1'}};
  await sdk('video counts preserve exact integers, zero and missing values','video',{items:[resource]},async(p,q)=>{
    const rows=await stats(p);
    eq(q,[{part:['statistics','snippet'],id:[videoId]}]);
    eq(metrics(rows),{Views:'9007199254740993',Likes:'0'});
    assert(rows.every(row=>row.data[0].date===day));
  });
  for(const [name,change] of [['video',{id:'other'}],['channel',{snippet:{channelId:'other'}}]]){
    await sdk('ignore unrelated '+name+' statistics','video',{items:[{...resource,...change}]},
      async p=>eq(await stats(p),[]));
  }
  for(const offset of [0,7]){
    const startDate=offset?'2030-04-05':'2030-04-12';
    const endDate=offset?'2030-04-11':day;
    await sdk((offset?'previous':'current')+' seven inclusive days preserve observed channel metrics',
      'report',{columnHeaders:['views','day','averageViewDuration','likes'].map(name=>({name})),
        rows:[[0,startDate,12,null],[3,endDate,10,null],[5,'2029-01-01',20,2]]},async(p,q)=>{
        eq(p.analyticsDays(),[7,30,90]);
        const result=await p.analytics(profile.internalId,fake,7,offset);
        eq(q,[{ids:'channel==MINE',startDate,endDate,dimensions:'day',sort:'day',
          metrics:'views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,subscribersGained,likes,subscribersLost'}]);
        eq(result,[{label:'Views',aggregation:'sum',data:[{total:'0',date:startDate},{total:'3',date:endDate}]},
          {label:'Average View Duration',aggregation:'average',data:[{total:'12',date:startDate},{total:'10',date:endDate}]}]);
      });
  }
  await sdk('empty report has no invented series','report',{},async p=>eq(await p.analytics(profile.internalId,fake,7),[]));
  await sdk('video access expiry requests refresh','video',401,async p=>assert.rejects(stats(p),RefreshToken));
  await sdk('report access expiry requests refresh','report',401,
    async p=>assert.rejects(p.analytics(profile.internalId,fake,7),RefreshToken));
};
