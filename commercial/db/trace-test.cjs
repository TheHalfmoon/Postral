'use strict';

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

module.exports = async function traceChecks(db,routes,org,owner) {
  const history = () => routes.history(org,owner);
  const {items} = await history();
  const all = await db.$queryRaw`SELECT job::text,status FROM postral.delivery WHERE org=${org.id}
    UNION ALL SELECT job::text,status FROM postral.delivery_archive WHERE org=${org.id}`;
  assert(all.length > 0 && all.length < 30);
  assert.equal(items.length,new Set(items.map(item=>item.id)).size);
  for(const {job,status} of all) {
    const record = items.find(item=>item.id===job);
    assert(record);
    assert.equal(record.status,status==='consented'?'armed':status);
    assert.equal(record.confirmedAt!==null,status==='confirmed');
    assert.deepEqual(Object.keys(record).sort(),[
      'attemptedAt','brand','channel','confirmedAt','id','provider','publishDate','space','status',
    ]);
  }
  const denied = (expected,request) => assert.rejects(request,e=>e.getStatus?.()===expected);
  await denied(403,()=>routes.history(org,{id:'console-member'}));
  assert.deepEqual((await routes.history({id:'console-other'},owner)).items,[]);
  const inspect = reference=>routes.diagnosis(owner,'diagnosis',{reference});
  const count = async () => (await db.$queryRaw`SELECT count(*)::int AS n FROM postral.audit
    WHERE org=${org.id} AND actor=${owner.id} AND action='inspect-publication'`)[0].n;
  const failure = items.find(item=>item.status==='rejected');
  assert(failure);
  await denied(404,()=>inspect(failure.id));
  await denied(400,()=>inspect('invalid'));
  await denied(403,()=>routes.diagnosis(owner,'review',{reference:failure.id}));
  assert.equal(await count(),0);
  const incident=()=>routes.incident(owner,'incident',{reference:failure.id,status:'rejected'});
  await denied(404,incident);
  let seen=0;
  await db.user.update({where:owner,data:{isSuperAdmin:true}});
  try {
    await denied(404,incident); // Review is mandatory even for an operator.
    await denied(404,()=>inspect(randomUUID()));
    for(const {id,status} of items) {
      if(['rejected','blocked','uncertain','restore_review'].includes(status)){
        const result=await inspect(id);
        assert.equal(result.reference,id);
        assert.equal(result.status,status);
        assert.equal(result.retryAllowed,false);
        assert(Number.isFinite(Date.parse(result.recordedAt)));
        assert.deepEqual(Object.keys(result).sort(),['publishDate','recordedAt','reference','retryAllowed','status']);
        seen++;
      } else if(status!=='held') await denied(404,()=>inspect(id));
    }
    assert(seen>0);
    assert.equal(await count(),seen);
    await denied(404,()=>routes.incident(owner,'incident',{reference:failure.id,status:'uncertain'}));
    await denied(400,()=>routes.incident(owner,'incident',{reference:failure.id,status:'rejected',org:org.id}));
    const [a,b]=await Promise.all([incident(),incident()]);
    assert.deepEqual(a,b);
    assert.deepEqual(Object.keys(a).sort(),['id','openedAt']);
    assert.deepEqual(await db.$queryRaw`SELECT action FROM postral.audit WHERE org=${org.id}
      AND actor=${owner.id} AND target=${a.id}::text ORDER BY action`,
      [{action:'incident-opened'},{action:'incident-read'}]);
  } finally {
    await db.user.update({where:owner,data:{isSuperAdmin:false}});
  }
  await denied(404,()=>inspect(failure.id));
  assert.equal(await count(),seen);
  await denied(404,incident);
  assert.deepEqual((await history()).items,items);
  console.log('PASS publication incident, concurrent open, inspection requirement, redacted audit and revocation');
  console.log('PASS scoped history, redacted per-reference diagnosis, grant revocation and audit with no job changes');
};
