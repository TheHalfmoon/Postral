'use strict';

const assert = require('node:assert/strict');
const sharp = require('sharp');
const { buffer } = require('node:stream/consumers');
const { createHash, randomUUID } = require('node:crypto');

// Provision two clients within one disposable Cloud organization. Use real
// media, teams, approval controllers and access decisions for all actions.
module.exports = async function clients(db,api,images,owner) {
  const org={id:'lab-agency'};
  const clients=['North','South'].map(name=>({
    name, guest:{id:'guest-'+name},home:{id:'home-'+name},
  }));
  const deny=(status,call)=>assert.rejects(call,error=>error.getStatus?.()===status);
  await db.organization.create({data:{...org,name:'Agency'}});
  await db.userOrganization.create({data:{organizationId:org.id,userId:owner.id,role:'SUPERADMIN'}});
  const {spaceId}=await api.trial(org,owner,'trial',clients[0].name,org.id);
  clients[0].spaceId=spaceId;
  await db.$executeRaw`UPDATE postral.contract SET plan='agency' WHERE org=${org.id}`;
  const [second]=await db.$queryRaw`INSERT INTO postral.space(org,name) VALUES(${org.id},${clients[1].name}) RETURNING id`;
  clients[1].spaceId=second.id;
  await db.$executeRaw`INSERT INTO postral.brand(org,space,name) VALUES(${org.id},${second.id}::uuid,${clients[1].name})`;
  await db.$executeRaw`INSERT INTO postral.member VALUES(${org.id},${second.id}::uuid,${owner.id},'owner')`;

  for (const c of clients) {
    const {home,guest,spaceId,name}=c;
    await db.organization.create({data:{...home,name}});
    await db.user.create({data:{...guest,email:guest.id+'@example.invalid',providerName:'LOCAL',timezone:0}});
    await db.userOrganization.create({data:{organizationId:home.id,userId:guest.id,role:'SUPERADMIN'}});
    const {address}=await api.team(home,guest);
    const {id}=await api.changeTeam(org,owner,'team',{expectedOrg:org.id,action:'invite',spaceId,address,label:name});
    c.id=id;
    c.audit=async()=>db.$queryRaw`SELECT actor,action,target FROM postral.audit
      WHERE org=${org.id} AND target IN (${c.id},${c.reference.briefId}) ORDER BY id`;
    await api.changeTeam(home,guest,'team',{expectedOrg:home.id,action:'accept',id});
    const png=await sharp({create:{width:32,height:16,channels:3,background:c===clients[0]?'#1248ac':'#ab2338'}}).png().toBuffer();
    c.file=await images.upload(org,owner,'media',{expectedOrg:org.id,spaceId},{
      buffer:png,mimetype:'image/png',size:png.length,originalname:name+'.png',
    });
    c.owner=(action,opts={})=>()=>api.contribution(org,owner,'contribution',{expectedOrg:org.id,inviteId:id,action,...opts});
    c.send=(action,opts={})=>()=>api.contribution(home,guest,'contribution',{expectedOrg:home.id,inviteId:id,action,...opts});
    c.inbox=async()=>(await api.team(home,guest)).inbox;
    c.revoke=()=>api.changeTeam(org,owner,'team',{expectedOrg:org.id,action:'revoke',id});
  }
  for (const c of clients) {
    const other=clients.find(v=>v!==c);
    assert.deepEqual(await c.inbox(),[{id:c.id,space:c.name,state:'accepted',brands:[c.name]}]);
    assert.deepEqual((await c.owner('view')()).images,[{id:c.file.id,name:c.file.name}]);
    await deny(409,c.owner('assign',{mediaId:other.file.id}));
    await deny(403,c.send('view',{inviteId:other.id}));
    await deny(404,()=>images.bytes(c.home,c.guest,other.file.id));
    await c.owner('assign',{mediaId:c.file.id})();
    const {brief}=await c.send('view')();
    c.reference={briefId:brief.id,digest:brief.digest};
    const bytes=await buffer((await c.send('preview',c.reference)()).getStream());
    assert.equal(createHash('sha256').update(bytes).digest('hex'),brief.digest);
    await c.send('submit',{...c.reference,text:c.name})();
  }
  const [north,south]=clients;
  assert.notEqual(north.reference.digest,south.reference.digest);
  await deny(403,north.send('preview',{inviteId:south.id,...south.reference}));
  const before=await south.send('view')();
  const expected=c=>[
    {actor:owner.id,action:'team.invite',target:c.id},
    {actor:c.guest.id,action:'team.accept',target:c.id},
    {actor:owner.id,action:'contribution.assign',target:c.reference.briefId},
    {actor:c.guest.id,action:'contribution.submit',target:c.reference.briefId},
  ];
  for (const c of clients) assert.deepEqual(await c.audit(),expected(c));
  await north.revoke();
  assert.deepEqual(await north.inbox(),[]);
  await deny(403,north.send('preview',north.reference));
  assert.deepEqual(await south.send('view')(),before);
  assert.deepEqual(await south.audit(),expected(south));
  const revoked=[...expected(north),{actor:owner.id,action:'team.revoke',target:north.id}];
  assert.deepEqual(await north.audit(),revoked);
  await south.owner('approve',{...south.reference,expectedText:south.name})();
  const after=await south.send('view')();
  assert.deepEqual(after.brief,{...before.brief,state:'approved'});
  assert.deepEqual(await north.audit(),revoked);
  assert.deepEqual(await south.audit(),[...expected(south),{
    actor:owner.id,action:'contribution.approve',target:south.reference.briefId,
  }]);
  for (const c of clients) {
    const other=c===north?south:north;
    const download=(actor=owner,opts={},action='workspace-export')=>()=>api.workspaceExport(org,actor,action,
      {expectedOrg:org.id,spaceId:c.spaceId,...opts});
    await deny(403,download(c.guest));
    await deny(403,download(other.guest));
    await deny(403,download({id:org.id}));
    await deny(403,download(owner,{},'wrong'));
    await deny(409,download(owner,{expectedOrg:other.home.id}));
    await deny(400,download(owner,{extra:'bad'}));
    const exported=await download()();
    assert.equal(exported.schema,1);
    assert.equal(exported.orgId,org.id);
    assert.equal(exported.spaceId,c.spaceId);
    assert.deepEqual(exported.media.map(m=>m.digest),[c.reference.digest]);
    assert.deepEqual(exported.contributions.map(r=>r.text),[c.name]);
    assert.deepEqual(exported.invitations.map(r=>r.label),[c.name]);
    assert.equal(exported.contributions[0].decision,c===north?null:true);
    // Check the customer-visible chronology, independently of the raw audit rows.
    const [invite]=exported.invitations;
    const [work]=exported.contributions;
    assert.equal(invite.id,c.id);
    assert.equal(work.invite,c.id);
    assert.equal(work.id,c.reference.briefId);
    assert.equal(invite.revoked===null,c===south);
    assert.equal(work.decidedAt===null,c===north);
    const times=[invite.accepted,work.assignedAt,work.submittedAt,
      c===north?invite.revoked:work.decidedAt].map(value=>Date.parse(value));
    assert(times.every(Number.isFinite));
    assert.deepEqual(times,[...times].sort((a,b)=>a-b));
    for(const foreign of [other.id,other.reference.briefId]) assert(!JSON.stringify(exported).includes(foreign));
    for(const marker of [other.name,other.reference.digest,other.spaceId,other.file.id,c.guest.id,'@example.invalid']){
      assert(!JSON.stringify(exported).includes(marker));
    }
    const suspension=disabled=>db.userOrganization.updateMany({
      where:{organizationId:org.id,userId:owner.id},data:{disabled},
    });
    assert.equal((await suspension(true)).count,1);
    await deny(403,download());
    await deny(404,()=>images.bytes(org,owner,c.file.id));
    await deny(403,()=>api.clientReport(org,owner,'client-report',{expectedOrg:org.id,spaceId:c.spaceId,days:7}));
    assert.equal((await suspension(false)).count,1);
    const events=await db.$queryRaw`SELECT actor FROM postral.audit WHERE action='export-manifest'
      AND org=${org.id} AND target=${c.spaceId}`;
    assert.deepEqual(events,[{actor:owner.id}]);
  }
  console.log('PASS workspace export · private digest, editorial content, scoped audit and foreign data denial');
  console.log('PASS CP-17-10 isolated activity histories from invitation to revocation or approval in owner exports');
  assert.equal(await db.post.count({where:{organizationId:org.id}}),0);
  console.log('PASS two clients in one organization · separate brands, workspaces, media, submissions, audit and approval after independent revocation');
  // Two legitimate destinations belonging to the same owner. Only one
  // matches the successful Studio reservation. There is no model transport.
  const destinations=[];
  for(const c of clients){
    const channelId='studio-'+c.name;
    await db.integration.create({data:{
      id:channelId,internalId:channelId,organizationId:org.id,type:'social',
      name:c.name,providerIdentifier:'threads',token:'',
    }});
    const [{brandId}]=await db.$queryRaw`SELECT id AS "brandId" FROM postral.brand
      WHERE org=${org.id} AND space=${c.spaceId}::uuid`;
    await db.$executeRaw`INSERT INTO postral.channel_brand(channel,org,space,brand)
      VALUES(${channelId},${org.id},${c.spaceId}::uuid,${brandId}::uuid) ON CONFLICT DO NOTHING`;
    destinations.push({channelId,brandId,spaceId:c.spaceId});
  }
  const requestId=randomUUID();
  const data={...destinations[0],expectedOrg:org.id,requestId,studioAttempt:requestId,
    publishDate:new Date(Date.now()+86400000).toISOString(),content:'Edited campaign'};
  const save=(changes={},actor=owner)=>()=>api.createDraft(org,actor,'draft',{...data,...changes});
  await deny(403,save());
  await db.$queryRaw`SELECT postral.reserve_draft(${org.id},${owner.id},${spaceId}::uuid,${requestId}::uuid)`;
  await deny(403,save());
  await db.$queryRaw`SELECT postral.finish_draft(${org.id},${owner.id},${requestId}::uuid,'completed')`;
  await deny(403,save(destinations[1]));
  await deny(403,save({studioAttempt:undefined}));
  await deny(403,save({studioAttempt:randomUUID()}));
  await deny(403,save({},south.guest));
  const [one,two]=await Promise.all([save()(),save()()]);
  assert.deepEqual(one,two);
  await deny(409,save({content:'Other version'}));
  const [draft]=await db.post.findMany({where:{organizationId:org.id}});
  assert.equal(draft.id,one.id);
  assert.equal(draft.state,'DRAFT');
  assert.equal(await db.post.count({where:{organizationId:org.id}}),1);
  const [effects]=await db.$queryRaw`SELECT
      (SELECT count(*)::int FROM postral.review WHERE org=${org.id}) AS reviews,
      (SELECT count(*)::int FROM postral.dispatch WHERE org=${org.id}) AS dispatches,
      (SELECT count(*)::int FROM postral.audit WHERE org=${org.id} AND action='draft-created') AS saves`;
  assert.deepEqual(effects,{reviews:0,dispatches:0,saves:1});
  console.log('PASS Studio handoff · completed attempt, single draft, tenant and client scope, no approval or dispatch');
  const approved=(await api.reviews(org,owner)).items.find(r=>r.id===draft.id);
  const identity={expectedOrg:org.id,...destinations[0],postId:draft.id,revision:approved.revision};
  await api.review(org,owner,'review',{...identity,approve:true});
  const hold=change=>()=>api.schedule(org,owner,'schedule',{...identity,publishDate:data.publishDate,...change});
  const foreign=destinations[1];
  for(const mismatch of [{spaceId:foreign.spaceId},{brandId:foreign.brandId},
    {channelId:foreign.channelId},foreign]){
    await deny(409,hold(mismatch));
  }
  assert.equal((await api.calendar(org,owner)).items.length,0);
  assert.equal((await db.post.findUniqueOrThrow({where:{id:draft.id}})).state,'DRAFT');
  const accepted=await hold({})();
  assert.equal(accepted.id,draft.id);
  assert.equal(accepted.spaceId,spaceId);
  assert.equal(accepted.channelId,destinations[0].channelId);
  assert.equal((await api.calendar(org,owner)).items.length,1);
  assert.deepEqual(await db.$queryRaw`SELECT job FROM postral.delivery WHERE org=${org.id}`,[]);
  console.log('PASS approved Studio draft refused for second client and admitted only to its reviewed hold');
};
