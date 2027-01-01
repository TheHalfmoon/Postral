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
  let seen=0,reference,openedAt;
  const transition=(to,id=reference)=>routes.incident(owner,'incident',{
    reference:failure.id,status:'rejected',transition:{id,to}
  });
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
    assert.deepEqual(Object.keys(a).sort(),['id','openedAt','phase']);
    assert.deepEqual(await db.$queryRaw`SELECT action FROM postral.audit WHERE org=${org.id}
      AND actor=${owner.id} AND target=${a.id}::text ORDER BY action`,
      [{action:'incident-opened'},{action:'incident-read'}]);
    reference=a.id;
    openedAt=a.openedAt;
    assert.equal(a.phase,'open');
    await denied(409,()=>transition('closed'));
    await denied(409,()=>transition('reviewing',randomUUID()));
    await denied(400,()=>transition('reopened'));
    const payload={reference:failure.id,status:'rejected',agreement:'hold-and-check-provider',retryAuthorized:false};
    const agree=()=>routes.incidentAgreement(org,owner,'incident-agreement',payload);
    await denied(409,agree);
    await denied(403,()=>routes.incidentAgreement(org,owner,'incident',payload));
    await denied(400,()=>routes.incidentAgreement(org,owner,'incident-agreement',{...payload,retryAuthorized:true}));
    await denied(400,()=>routes.incidentAgreement(org,owner,'incident-agreement',{...payload,notes:'private'}));
    await denied(400,()=>routes.incidentAgreement(org,owner,'incident-agreement',{...payload,status:'uncertain'}));
    await denied(404,()=>routes.incidentAgreement(org,{id:'console-member'},'incident-agreement',payload));
    await denied(404,()=>routes.incidentAgreement({id:'console-other'},owner,'incident-agreement',payload));
    for(const phase of ['reviewing','closed']){
      if(phase==='closed'){
        const result={...payload,support:'reviewing'};
        assert.deepEqual(await Promise.all([agree(),agree()]),[result,result]);
        // The fixture combines owner and operator roles. Self-confirmation cannot
        // be reported as a second person's agreement. Ordinary closure remains available.
        await denied(409,()=>routes.incident(owner,'incident',{reference:failure.id,status:'rejected',
          transition:{to:phase,id:a.id,requireAgreement:true}}));
      }
      const attempts=await Promise.allSettled([transition(phase),transition(phase)]);
      assert.equal(attempts.filter(r=>r.status==='fulfilled').length,1);
      assert.equal(attempts.find(r=>r.status==='rejected').reason.getStatus(),409);
      assert.equal((await incident()).phase,phase);
      const visible=(await history()).items.find(r=>r.id===failure.id);
      assert.equal(visible.support,phase);
      assert.deepEqual(await db.$queryRaw`SELECT action FROM postral.audit WHERE org=${org.id}
        AND actor=${owner.id} AND target=${a.id}::text AND action=${'incident-'+phase}`,
        [{action:'incident-'+phase}]);
    }
    await denied(409,()=>transition('reviewing'));
    await denied(409,agree);
  } finally {
    await db.user.update({where:owner,data:{isSuperAdmin:false}});
  }
  await denied(404,()=>inspect(failure.id));
  assert.equal(await count(),seen);
  await denied(404,incident);
  await denied(404,()=>transition('closed'));
  // Read committed decisions through a new connection after operator access is gone.
  await db.$disconnect();
  await db.$connect();
  const [record]=await db.$queryRaw`SELECT * FROM postral.publication_incident WHERE job=${failure.id}::uuid`;
  assert.deepEqual(Object.keys(record).sort(),['actor','id','job','observed','opened_at','org','phase']);
  assert.deepEqual(record,{
    id:reference,job:failure.id,org:org.id,actor:owner.id,observed:'rejected',
    opened_at:openedAt,phase:'closed',
  });
  assert(Number.isFinite(record.opened_at.getTime()));
  assert.deepEqual(await db.$queryRaw`SELECT action FROM postral.audit
    WHERE org=${org.id} AND actor=${owner.id} AND target=${reference}
    AND action<>'incident-read' ORDER BY id`,[
      {action:'incident-opened'},{action:'incident-reviewing'},{action:'owner-hold-agreed'},{action:'incident-closed'},
    ]);
  await denied(404,incident);
  assert.deepEqual((await routes.history({id:'console-other'},owner)).items,[]);
  assert.deepEqual((await history()).items,items.map(r=>r.id===failure.id?{...r,support:'closed'}:r));
  console.log('PASS CP-18-11 scoped closed incident and operator audit survive reconnect without exposing content');
  console.log('PASS publication incident, concurrent open, inspection requirement, redacted audit and revocation');
  console.log('PASS scoped history, redacted per-reference diagnosis, grant revocation and audit with no job changes');
};
