'use strict';

const assert = require('node:assert/strict');

// Never forward a Request. Test the real account check, form encoding,
// receipt validation, idempotency key, subsequent GET and storage.
module.exports = ({ controller, verifyMedia, CloudDelivery, db, routes, org, owner, member, deliverNext, refreshSnapshot, mastodonEnabled, pg }) =>
  async function verify(account, token, content, postId, job, lost) {
    const requests = [];
    let witnessed = false;
    const independentPoll = expected => pg.independent(async reader => {
      const event=(await controller(reader).history(org,owner)).items.find(r=>r.id===job);
      assert.equal(event.status,expected);
      assert.equal(event.confirmedAt !== null,expected==='confirmed');
      let attempts=0;
      const deny=async()=>{attempts++; throw Error('Unexpected second attempt');};
      assert.equal(await deliverNext(reader,deny,deny),false);
      assert.equal(attempts,0);
    });
    const remote = '8765432100123456789';
    const origin = 'https://mastodon.social';
    const unlock = async value => {
      assert.equal(value,token);
      return token;
    };
    const send = async req => {
      assert.equal(new URL(req.url).origin,origin);
      assert.equal(req.redirect,'manual');
      const path = new URL(req.url).pathname;
      requests.push(req.method+' '+path);
      const receipt = { id:remote,account:{id:account},visibility:'public' };
      if (path==='/api/v1/statuses/'+remote) {
        assert.equal(req.headers.has('Authorization'),false);
        return Response.json({...receipt,favourites_count:0,reblogs_count:2,quotes_count:null});
      }
      assert.equal(req.headers.get('Authorization'),'Bearer '+token);
      if (path==='/api/v1/accounts/verify_credentials') return Response.json({id:account});
      assert.equal(path,'/api/v1/statuses');
      assert.equal(req.headers.get('Idempotency-Key'),job);
      assert.deepEqual(Object.fromEntries(await req.formData()),{status:content,visibility:'public'});
      // Hold the response until a new connection has read the committed
      // claim and polled the real dispatcher without another provider call.
      await independentPoll('sending');
      witnessed = true;
      if (lost) throw Error('Synthetic loss of acknowledgement after request');
      return Response.json(receipt,{status:201});
    };
    const tick = () => deliverNext(db,unlock,send);
    assert.equal(await tick(),false);
    assert.equal(await refreshSnapshot(db,send),false);
    await assert.rejects(routes.consent(org,owner,'consent',{}),e=>e.getStatus()===404);
    process.env.POSTRAL_MASTODON_DELIVERY='mastodon.social';
    try {
      process.env.MASTODON_URL='https://other.invalid';
      assert.equal(await tick(),false);
      delete process.env.MASTODON_URL;
      process.env.EXCLUDE_QUEUE='threads,mastodon';
      assert.equal(await tick(),false);
      delete process.env.EXCLUDE_QUEUE;
      assert.deepEqual(requests,[]);
      assert(mastodonEnabled());
      if (!lost) {
        const {integrationId}=await db.post.findUniqueOrThrow({where:{id:postId}});
        await require('./provider-loopback.cjs')({
          db, controller, org, owner, deliverNext, unlock, integrationId, job, postId, account, token, content,
        });
        const rollbackLimit=new Error('discard rate limit');
        await assert.rejects(db.$transaction(async tx=>{
          await tx.$executeRaw`INSERT INTO postral.delivery_pause VALUES(${account},now()+interval '1 hour')`;
          assert.equal(await deliverNext(tx,unlock,send),false);
          assert.deepEqual(requests,[]);
          await tx.$executeRaw`UPDATE postral.delivery_pause SET resume_at=now()-interval '1 second'`;
          let calls=0;
          assert.equal(await deliverNext(tx,unlock,async req=>{
            calls++;
            assert.equal(req.method,'GET');
            return new Response(null,{status:429,headers:{'retry-after':'300'}});
          }),true);
          assert.equal(calls,1);
          const [pause]=await tx.$queryRaw`SELECT resume_at>now()+interval '4 minutes' AS held
            FROM postral.delivery_pause WHERE account=${account}`;
          assert.equal(pause.held,true);
          assert.equal((await tx.post.findUniqueOrThrow({where:{id:postId}})).state,'DRAFT');
          throw rollbackLimit;
        }),error=>error===rollbackLimit);
        const batch=new CloudDelivery({$executeRaw:async()=>0},{decrypt:unlock});
        let pending=35, observations=0, finish;
        batch.publishOne=async()=>pending>0 && --pending>=0;
        batch.observeOne=()=>new Promise(resolve=>{ observations++;finish=resolve; });
        for (const expected of [25,15,5,0]) {
          assert.equal(await batch.tick(),expected!==0);
          assert.equal(pending,expected);
          batch.observeAfter=0;
        }
        assert.equal(observations,1);
        finish(false);
        await batch.onModuleDestroy();
        console.log('PASS bounded 35-job drain during delayed analytics and persistent account backoff');
        // Each change happens after take_text and before the successful
        // credentials response. Roll back to exercise the same job normally.
        for (const [change, mutate] of [
          ['pause',tx=>tx.$executeRaw`INSERT INTO postral.delivery_pause VALUES(${account},now()+interval '1 day')`],
          ['expired',tx=>tx.$executeRaw`UPDATE "Integration" SET "tokenExpiration"=now()-interval '1 hour' WHERE id=${integrationId}`],
          ['disconnected',tx=>tx.$executeRaw`UPDATE "Integration" SET disabled=true WHERE id=${integrationId}`],
          ['scopes',tx=>tx.$executeRaw`UPDATE "Integration" SET scopes=NULL WHERE id=${integrationId}`],
          ['token',tx=>tx.$executeRaw`UPDATE postral.mastodon_grant SET token_hash=sha256('replacement'::bytea)
             WHERE channel=${integrationId}`],
          ['plan',tx=>tx.$executeRaw`UPDATE postral.contract SET ends=starts WHERE org=${org.id}`],
          ['instance',tx=>tx.$executeRaw`UPDATE postral.delivery SET instance='restored' WHERE job=${job}::uuid`],
        ]) {
          const rollback=new Error('discard '+change);
          await assert.rejects(db.$transaction(async tx=>{
            const observed=[];
            let changed=0;
            const local=async req=>{
              observed.push(req.method+' '+new URL(req.url).pathname);
              if (req.method!=='GET') throw new Error('Unexpected delivery');
              changed=await mutate(tx);
              return Response.json({id:account});
            };
            assert.equal(await deliverNext(tx,unlock,local),true);
            assert.equal(changed,1);
            assert.equal(await deliverNext(tx,unlock,local),false);
            assert.deepEqual(observed,['GET /api/v1/accounts/verify_credentials'],change);
            const result=await tx.post.findUniqueOrThrow({where:{id:postId}});
            assert.equal(result.releaseId,null);
            assert.equal(result.state,change==='instance'?'QUEUE':'DRAFT');
            const states=await tx.$queryRaw`SELECT status FROM postral.delivery WHERE job=${job}::uuid
              UNION ALL SELECT status FROM postral.delivery_archive WHERE job=${job}::uuid`;
            assert.deepEqual(states,[{status:change==='instance'?'uncertain':'rejected'}]);
            throw rollback;
          }),error=>error===rollback);
        }
        console.log('PASS authorization changes during account GET: pause, scopes, token, plan and restore fenced before POST');
      }
      if (lost) {
        // No browser or calling client remains. Bootstrap the actual timer
        // after restart, with every Request contained in this process.
        // Capture the due consent before the original worker transmits.
        await pg.capture('snapshot');
        await pg.restart();
        const saved=global.fetch;
        const worker=new CloudDelivery(db,{decrypt:unlock});
        try {
          global.fetch=send;
          worker.onApplicationBootstrap();
          const deadline=Date.now()+20000;
          while (Date.now()<deadline) {
            const [item]=await db.$queryRaw`SELECT status FROM postral.delivery WHERE job=${job}::uuid`;
            if (item.status==='uncertain') break;
            await new Promise(resolve=>setTimeout(resolve,150));
          }
        } finally {
          await worker.onModuleDestroy();
          global.fetch=saved;
        }
        console.log('PASS worker bootstrap, due dispatch after restart and abandoned claim recovery');
      } else {
        assert.deepEqual((await Promise.all([tick(),tick()])).sort(),[false,true]);
      }
      assert(witnessed);
      await pg.restart();
      await independentPoll(lost?'uncertain':'confirmed');
      console.log('PASS independent customer history and duplicate suppression before acknowledgement and after restart',lost?'lost':'confirmed');
      const stored=await db.post.findUniqueOrThrow({where:{id:postId}});
      if (lost) {
        assert.equal(stored.state,'QUEUE');
        assert.equal(stored.releaseId,null);
        await pg.restart();
        assert.equal(await tick(),false);
        assert.deepEqual(requests,['GET /api/v1/accounts/verify_credentials','POST /api/v1/statuses']);
        const uncertain=(await routes.calendar(org,owner)).deliveries.find(row=>row.id===postId);
        assert.equal(uncertain.status,'uncertain');
        assert.equal(uncertain.releaseURL,null);
        assert.equal(uncertain.metrics,null);
        await pg.restored('snapshot',async restored=>{
          const copied=controller(restored);
          const [scope]=await restored.$queryRaw`SELECT space,brand,channel,publish_at FROM postral.dispatch WHERE post=${postId}`;
          const backup=await copied.workspaceExport(org,owner,'workspace-export',{expectedOrg:org.id,spaceId:scope.space});
          assert.equal(backup.deliveries.find(d=>d.post===postId).status,'restore_review');
          const state=async()=> (await copied.history(org,owner)).items.find(r=>r.id===job);
          assert.equal((await state()).status,'restore_review');
          const [original]=await restored.$queryRaw`SELECT
            to_char(revision,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS revision FROM postral.delivery WHERE job=${job}::uuid`;
          const consent=()=>copied.consent(org,owner,'consent',{
            expectedOrg:org.id,postId,revision:original.revision,content,accountId:account,
            spaceId:scope.space,brandId:scope.brand,channelId:scope.channel,publishDate:scope.publish_at.toISOString(),
          });
          await assert.rejects(consent,e=>e.getStatus?.()===409);
          // Both pre-poll withdrawal and post-poll reclaim must fail.
          await assert.rejects(restored.$executeRaw`UPDATE "Post" SET state='DRAFT' WHERE id=${postId}`,
            e=>e.meta?.code==='23514');
          assert.deepEqual(await Promise.all([deliverNext(restored,unlock,send),
            deliverNext(restored,unlock,send)]),[false,false]);
          assert.equal((await state()).status,'restore_review');
          assert.equal((await state()).attemptedAt,null);
          assert.deepEqual(await restored.$queryRaw`SELECT status,sending_at,remote_id FROM postral.delivery
            WHERE job=${job}::uuid`,[{status:'restore_review',sending_at:null,remote_id:null}]);
          await assert.rejects(restored.$executeRaw`UPDATE "Post" SET state='DRAFT' WHERE id=${postId}`,
            e=>e.meta?.code==='23514');
          await assert.rejects(consent,e=>e.getStatus?.()===409);
          assert.equal(await deliverNext(restored,unlock,send),false);
          assert.equal(await restored.post.count({where:{id:postId,state:'QUEUE',releaseId:null}}),1);
          await verifyMedia(restored);
        });
        assert.deepEqual(requests,['GET /api/v1/accounts/verify_credentials','POST /api/v1/statuses']);
        console.log('PASS restored pre-send backup after acknowledgement loss: no replay, withdrawal or receipt');
        console.log('PASS lost acknowledgement · uncertain after PostgreSQL restart with zero retransmissions');
        return;
      }
      assert.equal(stored.state,'PUBLISHED');
      assert.equal(stored.releaseId,remote);
      assert.equal(stored.releaseURL,origin+'/statuses/'+remote);
      assert(stored.publishedAt instanceof Date);
      const [{space}]=await db.$queryRaw`SELECT space FROM postral.dispatch WHERE post=${postId}`;
      const report=(api=routes,actor=owner,options={})=>api.clientReport(org,actor,'client-report',{
        expectedOrg:org.id,spaceId:space,days:7,...options,
      });
      assert.equal((await report()).posts.find(p=>p.id===postId).counts,null);
      await assert.rejects(report(routes,member),e=>e.getStatus()===403);
      await assert.rejects(report(routes,owner,{days:0}),e=>e.getStatus()===400);
      await assert.rejects(report(routes,owner,{sortBy:'Private'}),e=>e.getStatus()===400);
      await assert.rejects(report(routes,member,{sortBy:'Favorites'}),e=>e.getStatus()===403);
      await assert.rejects(report(routes,owner,{expectedOrg:'foreign'}),e=>e.getStatus()===409);
      await assert.rejects(report(routes,owner,{spaceId:require('node:crypto').randomUUID()}),e=>e.getStatus()===403);
      // Lose access before the read or while the GET is in flight. In both
      // cases the original receipt survives and no observation is written.
      for(const during of [false,true]){
        const rollback=new Error('discard grant change');
        await assert.rejects(db.$transaction(async tx=>{
          const revoke=()=>tx.$executeRaw`UPDATE "Integration" SET "refreshNeeded"=true WHERE id=${stored.integrationId}`;
          if (!during) await revoke();
          let reads=0;
          const observed=await refreshSnapshot(tx,async req=>{
            reads++;
            assert.equal(req.method,'GET');
            await revoke();
            return Response.json({id:remote,account:{id:account},visibility:'public',favourites_count:8});
          });
          assert.equal(reads,Number(during));
          assert.equal(observed,false);
          assert.deepEqual(await tx.$queryRaw`SELECT job FROM postral.delivery_snapshot WHERE job=${job}::uuid`,[]);
          throw rollback;
        }),error=>error===rollback);
      }
      assert.equal(await refreshSnapshot(db,send),true);
      await pg.restart();
      assert.equal(await tick(),false);
      assert.equal(await refreshSnapshot(db,send),false);
      assert.deepEqual(requests,[
        'GET /api/v1/accounts/verify_credentials','POST /api/v1/statuses','GET /api/v1/statuses/'+remote
      ]);
      const calendar=await routes.calendar(org,owner);
      assert(!calendar.items.some(row=>row.id===postId));
      const published=calendar.deliveries.find(row=>row.id===postId);
      assert.equal(published.status,'confirmed');
      assert.equal(published.releaseURL,stored.releaseURL);
      assert.deepEqual(published.metrics.counts,{Favorites:0,Boosts:2});
      assert(!JSON.stringify(calendar).includes(token));
      await assert.rejects(routes.calendar(org,member),e=>e.getStatus()===403);
      const scoped=await report();
      assert.equal(Date.parse(scoped.to)-Date.parse(scoped.from),7*86400000);
      const entry=scoped.posts.find(p=>p.id===postId);
      assert.deepEqual(entry.counts,{Favorites:0,Boosts:2});
      assert.equal(entry.observedAt,published.metrics.observedAt);
      assert.deepEqual(scoped.totals,{Favorites:{sum:'0',observed:1},Boosts:{sum:'2',observed:1}});
      const probe=async(change,check)=>{
        const rollback=new Error('report probe');
        await assert.rejects(db.$transaction(async tx=>{
          await change(tx);
          const view=await report(controller(tx));
          const exported=await controller(tx).workspaceExport(org,owner,'workspace-export',{expectedOrg:org.id,spaceId:space});
          const saved=exported.deliveries.find(d=>d.post===postId);
          const item=(await controller(tx).calendar(org,owner)).deliveries.find(d=>d.id===postId);
          const receipt=view.posts.find(p=>p.id===postId);
          assert.deepEqual(saved.counts,receipt.counts);
          assert.equal(saved.observedAt,receipt.observedAt);
          assert.deepEqual(item.metrics,receipt.counts===null ? null :
            {counts:receipt.counts,observedAt:receipt.observedAt});
          check(view.posts.find(p=>p.id===postId),view.totals);
          throw rollback;
        }),e=>{if(e!==rollback) throw e;return true;});
      };
      await probe(tx=>tx.$executeRaw`UPDATE postral.delivery_snapshot SET counts='{"unrelated":1,"Boosts":-2,"Quotes":0.5,"Replies":"3"}'::jsonb WHERE job=${job}::uuid`,
        (p,t)=>{assert.deepEqual(p.counts,{});assert.deepEqual(t,{});});
      const hidden=(p,t)=>{assert.equal(p.counts,null);assert.equal(p.observedAt,null);assert.deepEqual(t,{});};
      await probe(tx=>tx.$executeRaw`UPDATE "Integration" SET "tokenExpiration"=(now() AT TIME ZONE 'UTC')-interval '1 hour' WHERE id=${stored.integrationId}`,hidden);
      await probe(tx=>tx.$executeRaw`UPDATE postral.contract SET ends=starts WHERE org=${org.id}`,hidden);
      await probe(tx=>tx.$executeRaw`UPDATE "Integration" SET disabled=true WHERE id=${stored.integrationId}`,hidden);
      await probe(tx=>tx.$executeRaw`UPDATE postral.delivery_snapshot SET observed_at=now()+interval '1 day' WHERE job=${job}::uuid`,hidden);
      assert(!JSON.stringify(scoped).includes(token));
      assert.deepEqual(Object.keys(entry).sort(),['brand','channel','counts','id','observedAt','publishedAt']);
      const manifest=api=>api.workspaceExport(org,owner,'workspace-export',{expectedOrg:org.id,spaceId:space});
      const exported=await manifest(routes);
      assert(!JSON.stringify(exported).includes(token));
      assert.equal(exported.posts.find(p=>p.id===postId).content,content);
      assert.deepEqual(exported.deliveries.find(d=>d.post===postId).counts,entry.counts);
      // The UI page is bounded. Totals, coverage and archives must not be.
      const rollback=new Error('discard synthetic history');
      await assert.rejects(db.$transaction(async tx=>{
        await tx.$executeRaw`CREATE TEMP TABLE samples ON COMMIT DROP AS
          SELECT d.org,d.space,d.brand,d.channel,d.actor,a.account,'bulk-'||n AS post,
            (7000000000000000000::bigint+n)::text AS remote,n,
            now()-(CASE WHEN n=101 THEN 14 WHEN n=102 THEN 31 ELSE 1 END)*interval '24 hours' AS stamp
          FROM postral.dispatch d JOIN postral.delivery a USING(org,post,revision)
          CROSS JOIN generate_series(1,102) n WHERE a.job=${job}::uuid`;
        await tx.$executeRaw`INSERT INTO "Post"(id,state,"publishDate","organizationId","integrationId",content,"group",
            "updatedAt","releaseId","releaseURL","publishedAt")
            SELECT post,'PUBLISHED',stamp,org,channel,'Synthetic history',post,stamp,remote,
              'https://mastodon.social/statuses/'||remote,stamp FROM samples`;
        await tx.$executeRaw`INSERT INTO postral.review(org,space,brand,post,channel,revision,reviewer,decision,at)
            SELECT org,space,brand,post,channel,stamp-interval '1 hour',actor,true,stamp-interval '45 minutes'
            FROM samples`;
        await tx.$executeRaw`INSERT INTO postral.dispatch(org,space,brand,channel,post,revision,actor,publish_at,created_at)
            SELECT org,space,brand,channel,post,stamp-interval '1 hour',actor,stamp,stamp-interval '30 minutes'
            FROM samples`;
        await tx.$executeRaw`INSERT INTO postral.delivery(org,post,revision,actor,account,publish_at,body_hash,
            status,consented_at,sending_at,finished_at,remote_id)
            SELECT org,post,stamp-interval '1 hour',actor,account,stamp,
              sha256((CASE WHEN n=99 THEN 'Other version' ELSE 'Synthetic history' END)::bytea),
              'confirmed',stamp-interval '15 minutes',stamp,stamp,remote FROM samples`;
        await tx.$executeRaw`INSERT INTO postral.delivery_snapshot(job,observed_at,counts)
          SELECT job,stamp+interval '1 hour',jsonb_build_object('Favorites',9007199254740991::bigint,
            'Replies',CASE WHEN n=101 THEN 5000 WHEN n=102 THEN 9000 ELSE n END)
          FROM samples JOIN postral.delivery USING(org,post) WHERE n<>2`;
        const view=controller(tx);
        for(const days of [7,30]){
          const period=await report(view,owner,{days});
          const observed=days===7?100:101;
          assert.equal(period.totalPosts,observed+1);
          assert.equal(period.frequency.length,days);
          assert.equal(Date.parse(period.frequency[0].from),Date.parse(period.from));
          assert.equal(Date.parse(period.frequency.at(-1).to),Date.parse(period.to));
          for(const [idx,bucket] of period.frequency.entries()){
            assert.equal(Date.parse(bucket.to)-Date.parse(bucket.from),86400000);
            if(idx) assert.equal(bucket.from,period.frequency[idx-1].to);
            const age=days-idx-1;
            assert.equal(bucket.posts,age===1?100:age===0||age===14?1:0);
          }
          assert.equal(period.posts.length,100);
          assert.equal(period.postsTruncated,true);
          assert(!period.posts.some(post=>post.id==='bulk-101'||'excerpt' in post));
          const ranked=await report(view,owner,{days,sortBy:'Replies'});
          assert.equal(ranked.sortBy,'Replies');
          assert.equal(ranked.posts.length,100);
          assert.equal(ranked.posts[0].id,days===7?'bulk-100':'bulk-101');
          assert.equal(ranked.posts[0].excerpt,'Synthetic history');
          assert.equal(ranked.posts.find(post=>post.id==='bulk-99').excerpt,null);
          assert(!ranked.posts.some(p=>p.id==='bulk-102'||'score' in p));
          assert.deepEqual(ranked.totals,period.totals);
          const scores=ranked.posts.map(p=>p.counts?.Replies??-1);
          assert.deepEqual(scores,[...scores].sort((a,b)=>b-a));
          assert.deepEqual(period.totals.Favorites,{sum:String(BigInt(observed-1)*9007199254740991n),observed});
          assert.deepEqual(period.totals.Boosts,{sum:'2',observed:1});
        }
        const all=await manifest(view);
        for(const records of [all.posts.map(p=>p.id),all.deliveries.map(d=>d.post)]){
          assert.equal(records.filter(id=>id.startsWith('bulk-')).length,102);
          assert(records.includes('bulk-102'));
        }
        throw rollback;
      },{timeout:20000}),e=>{if(e!==rollback)throw e;return true;});
      console.log('PASS workspace ranking before pagination, missing values last and stale text excluded by digest check');
      console.log('PASS 7/30-day coverage, exact totals above MAX_SAFE_INTEGER, full export past 100 rows');
      await pg.capture('receipt');
      await pg.restored('receipt',async restored=>{
        const copied=controller(restored);
        assert.equal(await deliverNext(restored,unlock,send),false);
        const restoredExport=await manifest(copied);
        assert.deepEqual(restoredExport.media,exported.media);
        assert.deepEqual(restoredExport.posts,exported.posts);
        assert.deepEqual(restoredExport.deliveries,exported.deliveries);
        const preserved=(await copied.calendar(org,owner)).deliveries.find(row=>row.id===postId);
        assert.deepEqual(preserved,published);
        assert.deepEqual((await report(copied,owner,{days:30})).posts.find(p=>p.id===postId),entry);
        console.log('PASS scoped report: owner, missing observation, measured zero, denial and restored public snapshot');
        const history=(await copied.history(org,owner)).items;
        assert.equal(history.filter(r=>r.status==='confirmed' && r.id===job).length,1);
        await verifyMedia(restored);
      });
      assert.equal(requests.length,3);
      console.log('PASS restored confirmed publication, zero and missing metrics, no further network attempts');
      console.log('PASS isolated Mastodon worker · synthetic HTTP, one POST, receipt and zero/missing counts after restart, no network');
    } finally {
      delete process.env.POSTRAL_MASTODON_DELIVERY;
    }
  };
