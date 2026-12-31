'use strict';

const assert = require('node:assert/strict');

// Never forward a Request. Test the real account check, form encoding,
// receipt validation, idempotency key, subsequent GET and storage.
module.exports = ({ controller, verifyMedia, CloudDelivery, db, routes, org, owner, member, deliverNext, refreshSnapshot, mastodonEnabled, pg }) =>
  async function verify(account, token, content, postId, job, lost) {
    const requests = [];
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
          const [scope]=await restored.$queryRaw`SELECT space FROM postral.dispatch WHERE post=${postId}`;
          const backup=await copied.workspaceExport(org,owner,'workspace-export',{expectedOrg:org.id,spaceId:scope.space});
          assert.equal(backup.deliveries.find(d=>d.post===postId).status,'restore_review');
          const state=async()=> (await copied.history(org,owner)).items.find(r=>r.id===job);
          assert.equal((await state()).status,'restore_review');
          const [original]=await restored.$queryRaw`SELECT
            to_char(revision,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS revision FROM postral.delivery WHERE job=${job}::uuid`;
          const consent=()=>copied.consent(org,owner,'consent',{
            expectedOrg:org.id,postId,revision:original.revision,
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
      await assert.rejects(report(routes,owner,{expectedOrg:'foreign'}),e=>e.getStatus()===409);
      await assert.rejects(report(routes,owner,{spaceId:require('node:crypto').randomUUID()}),e=>e.getStatus()===403);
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
          assert.deepEqual(exported.deliveries.find(d=>d.post===postId).counts,view.posts.find(p=>p.id===postId).counts);
          check(view.posts.find(p=>p.id===postId),view.totals);
          throw rollback;
        }),e=>{if(e!==rollback) throw e;return true;});
      };
      await probe(tx=>tx.$executeRaw`UPDATE postral.delivery_snapshot SET counts='{"unrelated":1,"Boosts":-2,"Quotes":0.5,"Replies":"3"}'::jsonb WHERE job=${job}::uuid`,
        (p,t)=>{assert.deepEqual(p.counts,{});assert.deepEqual(t,{});});
      const hidden=(p,t)=>{assert.equal(p.counts,null);assert.equal(p.observedAt,null);assert.deepEqual(t,{});};
      await probe(tx=>tx.$executeRaw`UPDATE "Integration" SET "tokenExpiration"=(now() AT TIME ZONE 'UTC')-interval '1 hour' WHERE id=${stored.integrationId}`,hidden);
      await probe(tx=>tx.$executeRaw`UPDATE postral.contract SET ends=starts WHERE org=${org.id}`,hidden);
      assert(!JSON.stringify(scoped).includes(token));
      assert.deepEqual(Object.keys(entry).sort(),['brand','channel','counts','id','observedAt','publishedAt']);
      const manifest=api=>api.workspaceExport(org,owner,'workspace-export',{expectedOrg:org.id,spaceId:space});
      const exported=await manifest(routes);
      assert(!JSON.stringify(exported).includes(token));
      assert.equal(exported.posts.find(p=>p.id===postId).content,content);
      assert.deepEqual(exported.deliveries.find(d=>d.post===postId).counts,entry.counts);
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
