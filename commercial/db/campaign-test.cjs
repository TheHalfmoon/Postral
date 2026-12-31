'use strict';
// Runs only in the console test's disposable Unix-socket PostgreSQL cluster.
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');

module.exports=async function campaignChecks(db,routes,controllerClass,rejected) {
  const org={id:'campaign-org'},owner={id:'campaign-owner'},channelId='campaign-local';
  await db.organization.create({data:{...org,name:'Campaign'}});
  await db.user.create({data:{...owner,email:'campaign@example.invalid',providerName:'LOCAL',
    password:'fixture',timezone:0,activated:true}});
  await db.userOrganization.create({data:{organizationId:org.id,userId:owner.id,role:'SUPERADMIN'}});
  const {spaceId}=await routes.trial(org,owner,'trial','Campaign',org.id);
  await db.integration.create({data:{id:channelId,internalId:channelId,organizationId:org.id,
    name:'Local only',type:'social',providerIdentifier:'threads',token:''}});
  const [{brandId}]=(await routes.targets(org,owner)).items;
  const props=['First','Second','الثالثة'];
  let output=props.join('\n\n');
  const Studio=controllerClass('studio',async(url,init)=>{
    assert.equal(url,'http://127.0.0.1:11434/api/chat');
    const request=JSON.parse(init.body);
    assert.equal(request.stream,false);
    if (request.messages[0].content.includes('campaign drafts')) {
      assert.match(request.messages[0].content,/separated by one blank line/);
    }
    return Response.json({done:true,message:{role:'assistant',content:output}});
  });
  const studio=new Studio(db);
  const generate=async(task='campaign')=>{
    const requestId=randomUUID();
    const result=await studio.draft(org,owner,'draft',{expectedOrg:org.id,spaceId,requestId,
      task,text:'Plan',language:'en',consent:true,voice:'',platform:''});
    return {requestId,result};
  };
  const {requestId:studioAttempt,result}=await generate();
  assert.deepEqual(result.proposals,props);
  const target={expectedOrg:org.id,spaceId,brandId,channelId};
  const items=props.map((content,i)=>({content:content+' edited',
    publishDate:new Date(Date.now()+(i+1)*86400000).toISOString()}));
  const body={...target,studioAttempt,items};
  const save=(changes={},actor=owner)=>()=>routes.campaign(org,actor,'campaign',{...body,...changes});
  const single=requestId=>()=>routes.createDraft(org,owner,'draft',{...target,...items[0],requestId,studioAttempt:requestId});
  await rejected(403,save({}, {id:'console-owner'}));
  await rejected(403,save({studioAttempt:randomUUID()}));
  await rejected(403,save({spaceId:randomUUID()}));
  await rejected(409,save({expectedOrg:'stale'}));
  await rejected(400,save({approve:true}));
  await rejected(400,save({items:items.slice(1)}));
  await rejected(400,save({items:[...items].reverse()}));
  await rejected(400,save({items:[items[0],items[1],{...items[2],content:'<script>'}]}));
  const other=await generate('post');
  assert.equal(other.result.proposals,undefined);
  await rejected(403,save({studioAttempt:other.requestId}));
  const used=await generate();
  await single(used.requestId)();
  await rejected(409,save({studioAttempt:used.requestId}));
  output='One paragraph';
  const fallback=await generate();
  assert.equal(fallback.result.proposals,undefined);
  await rejected(403,save({studioAttempt:fallback.requestId}));
  assert.equal(await db.post.count({where:{organizationId:org.id}}),1);
  // Fail the third link after two full inserts in the real transaction.
  await db.$executeRaw`ALTER TABLE postral.draft_request ADD CONSTRAINT fail_last
    CHECK (org<>'campaign-org' OR campaign_index<>3)`;
  try {
    await assert.rejects(save(),e=>e.meta?.code==='23514');
  } finally {
    await db.$executeRaw`ALTER TABLE postral.draft_request DROP CONSTRAINT fail_last`;
  }
  assert.equal(await db.post.count({where:{organizationId:org.id}}),1);
  const [created,replayed]=await Promise.all([save()(),save()()]);
  assert.deepEqual(created,replayed);
  assert.equal(created.campaignId,studioAttempt);
  assert.equal(new Set(created.ids).size,3);
  await rejected(409,single(studioAttempt));
  const list=async()=> (await routes.reviews(org,owner)).items
    .filter(row=>row.campaignId===studioAttempt).sort((a,b)=>a.campaignIndex-b.campaignIndex);
  const drafts=await list();
  assert.deepEqual(drafts.map(row=>row.id),created.ids);
  assert.deepEqual(drafts.map(row=>row.campaignIndex),[1,2,3]);
  const identities=drafts.map(({id,revision})=>({...target,postId:id,revision}));
  const hold=i=>()=>routes.schedule(org,owner,'schedule',{...identities[i],publishDate:items[i].publishDate});
  for(const [i,row] of drafts.entries()){
    assert.equal(row.content,items[i].content);
    assert.equal(row.decision,null);
    await rejected(409,hold(i));
  }
  await routes.review(org,owner,'review',{...identities[0],approve:true});
  await rejected(409,hold(1));
  assert.deepEqual((await list()).map(row=>row.decision),[true,null,null]);
  await routes.edit(org,owner,'edit',{...identities[0],group:drafts[0].group,content:'Revised'});
  await rejected(409,hold(0));
  assert.equal((await list())[0].decision,null);
  await rejected(409,save());
  const [proof]=await db.$queryRaw`SELECT
    (SELECT count(*)::int FROM postral.dispatch WHERE org=${org.id}) AS holds,
    (SELECT count(*)::int FROM postral.audit WHERE org=${org.id} AND action='campaign-created') AS saves`;
  assert.deepEqual(proof,{holds:0,saves:1});
  output=props.join('\n\n');
  const race=await generate();
  const attempts=await Promise.allSettled([single(race.requestId)(),save({studioAttempt:race.requestId})()]);
  const loser=attempts.filter(x=>x.status==='rejected');
  assert.equal(loser.length,1);
  assert.equal(loser[0].reason.getStatus(),409);
  assert.equal(await db.post.count({where:{organizationId:org.id}}),attempts[0].status==='fulfilled'?5:7);
  const [closed]=await db.$queryRaw`SELECT postral.close_trial(${org.id},${owner.id}) AS ok`;
  assert.equal(closed.ok,true);
  assert.deepEqual(await db.$queryRaw`SELECT 1 FROM postral.campaign_proposal WHERE org=${org.id}`,[]);
  console.log('PASS campaign proposals, rollback, competing single and batch saves, scoped and independent approvals, edit invalidation, no dispatch and closure');
};
