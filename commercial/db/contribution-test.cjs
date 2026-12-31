'use strict';
const assert = require('node:assert/strict');
const {createHash,randomUUID} = require('node:crypto');
const {buffer} = require('node:stream/consumers');

module.exports = async function contributions(db,api,org,other,owner,member,spaceId) {
  const guest={id:'guest-author'};
  await db.user.create({data:{...guest,email:'contributor@example.invalid',providerName:'LOCAL',timezone:0}});
  await db.userOrganization.create({data:{organizationId:other.id,userId:guest.id,role:'USER'}});
  const {address}=await api.team(other,guest);
  const denied=(status,call)=>assert.rejects(call,e=>e.getStatus?.()===status);
  await db.$executeRaw`UPDATE postral.contract SET plan='professional' WHERE org=${org.id}`;
  for (const decision of ['approve','return']) {
    const {id:inviteId}=await api.changeTeam(org,owner,'team',{action:'invite',expectedOrg:org.id,spaceId,address,label:'Writer'});
    const send=(actor,action,opts={})=>()=>{
      const home=actor===guest?other:org;
      return api.contribution(home,actor,'contribution',{action,inviteId,expectedOrg:home.id,...opts});
    };
    await denied(403,send(guest,'view'));
    await api.changeTeam(other,guest,'team',{action:'accept',id:inviteId,expectedOrg:other.id});
    await denied(403,send(member,'view'));
    const images=(await send(owner,'view')()).images;
    const mediaId=images[0].id;
    assert.deepEqual(await send(guest,'view')(),{inviteId,owner:false,images:[],brief:null});
    await denied(403,send(guest,'assign',{mediaId}));
    await denied(409,send(owner,'assign',{mediaId:randomUUID()}));
    const {id}=await send(owner,'assign',{mediaId})();
    const {brief}=await send(guest,'view')();
    assert.equal(brief.id,id);
    assert.equal(brief.state,'assigned');
    assert.equal(brief.text,null);
    const ref={briefId:id,digest:brief.digest};
    const bad={...ref,digest:'f'.repeat(64)};
    await denied(409,send(guest,'preview',bad));
    const file=await send(guest,'preview',ref)();
    assert.equal(createHash('sha256').update(await buffer(file.getStream())).digest('hex'),brief.digest);
    const text='مراجعة · Review';
    const toggle=disabled=>db.userOrganization.updateMany({
      where:{organizationId:other.id,userId:guest.id},data:{disabled},
    });
    const actions=async()=> (await db.$queryRaw`SELECT action FROM postral.audit WHERE target=${id} ORDER BY id`).map(r=>r.action);
    assert.equal((await toggle(true)).count,1);
    await denied(403,send(guest,'view'));
    await denied(403,send(guest,'preview',ref));
    await denied(403,send(guest,'submit',{...ref,text}));
    assert.equal((await toggle(false)).count,1);
    assert.deepEqual((await send(guest,'view')()).brief,brief);
    assert.deepEqual(await actions(),['contribution.assign']);
    await denied(403,send(owner,'submit',{...ref,text}));
    await denied(409,send(guest,'submit',{...bad,text}));
    await denied(409,send(owner,decision,{...ref,expectedText:text}));
    await denied(400,send(guest,'submit',{...ref,text,mediaId}));
    const race=async fn=>{
      const settled=await Promise.allSettled([fn(),fn()]);
      assert.deepEqual(settled.map(r=>r.status==='fulfilled'?201:r.reason.getStatus()).sort(),[201,409]);
    };
    await race(send(guest,'submit',{...ref,text}));
    await denied(409,send(owner,'assign',{mediaId}));
    await denied(409,send(guest,'submit',{...ref,text:'altered'}));
    await denied(403,send(guest,'approve',{...ref,expectedText:text}));
    await denied(400,send(owner,'approve',ref));
    await denied(409,send(owner,'approve',{...ref,expectedText:text+' changed'}));
    await denied(409,send(owner,'approve',{...bad,expectedText:text}));
    await assert.rejects(db.$executeRaw`UPDATE postral.contribution SET body='changed' WHERE id=${id}::uuid`,
      e=>e.meta?.code==='23514');
    await race(send(owner,decision,{...ref,expectedText:text}));
    const read=await send(guest,'view')();
    assert.deepEqual(read.brief,{...brief,text,state:decision==='approve'?'approved':'returned'});
    await api.changeTeam(org,owner,'team',{expectedOrg:org.id,action:'revoke',id:inviteId});
    await denied(403,send(guest,'preview',ref));
    await denied(403,send(guest,'view'));
    assert.deepEqual(await actions(),
      ['contribution.assign','contribution.submit','contribution.'+decision]);
  }
  await db.$executeRaw`UPDATE postral.contract SET plan='creator' WHERE org=${org.id}`;
  assert.equal(await db.post.count({where:{organizationId:org.id}}),0);
  console.log('PASS contributor · workspace image permission, disabled contributor denial, digest, immutable revision, competing decisions, return, revocation and zero posts');
};
