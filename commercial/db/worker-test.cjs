'use strict';

const assert = require('node:assert/strict');

// Never forward a Request. Test the real account check, form encoding,
// receipt validation, idempotency key, subsequent GET and storage.
module.exports = ({ CloudDelivery, db, routes, org, owner, member, deliverNext, refreshSnapshot, mastodonEnabled, pg }) =>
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
        console.log('PASS lost acknowledgement · uncertain after PostgreSQL restart with zero retransmissions');
        return;
      }
      assert.equal(stored.state,'PUBLISHED');
      assert.equal(stored.releaseId,remote);
      assert.equal(stored.releaseURL,origin+'/statuses/'+remote);
      assert(stored.publishedAt instanceof Date);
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
      console.log('PASS isolated Mastodon worker · synthetic HTTP, one POST, receipt and zero/missing counts after restart, no network');
    } finally {
      delete process.env.POSTRAL_MASTODON_DELIVERY;
    }
  };
