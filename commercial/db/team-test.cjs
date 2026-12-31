'use strict';
const assert = require('node:assert/strict');

module.exports = async function teamChecks(db, api, org, other, owner, member, spaceId, rejected) {
  const guests = [{id:'team-one'}, {id:'team-two'}];
  for (const guest of guests) {
    await db.user.create({data:{...guest,email:guest.id+'@example.invalid',providerName:'LOCAL',timezone:0}});
    await db.userOrganization.create({data:{userId:guest.id,organizationId:other.id,role:'USER'}});
  }
  const profiles = await Promise.all(guests.map(g => api.team(other,g)));
  const base = {expectedOrg:org.id, action:'invite', spaceId, label:'اسم خاص'};
  const invite = (i,opts={},actor=owner) => () => api.changeTeam(org,actor,'team',{
    ...base,address:profiles[i].address,...opts,
  });
  const accept = (actor,id) => () => api.changeTeam(other, actor, 'team', {expectedOrg:other.id, action:'accept', id});
  const revoke = (id,actor=owner) => () => api.changeTeam(org,actor,'team',{expectedOrg:org.id,action:'revoke',id});
  assert.notEqual(profiles[0].address, profiles[1].address);
  assert.deepEqual(profiles[0].spaces, []);
  assert.deepEqual((await api.team(org,member)).spaces, []);
  await rejected(403, () => api.team(org, guests[0]));
  await rejected(403, () => api.changeTeam(org,owner,'wrong',base));
  await rejected(400, invite(0,{role:'SUPERADMIN'}));
  await rejected(400, invite(0,{label:'<x>'}));
  await rejected(403, invite(0,{},member));
  await rejected(409, invite(0,{expectedOrg:other.id}));
  await rejected(409, invite(0));
  await db.$executeRaw`UPDATE postral.contract SET plan='professional' WHERE org=${org.id}`;
  const [{limit,used}] = (await api.team(org,owner)).spaces;
  assert.equal(limit-used,1);
  await rejected(409, invite(0,{address:(await api.team(org,owner)).address}));
  const race = async calls => {
    const results=await Promise.allSettled(calls.map(fn=>fn()));
    assert.deepEqual(results.map(r=>r.status==='fulfilled'?201:r.reason.getStatus()).sort(),[201,409]);
    return results.findIndex(r=>r.status==='fulfilled');
  };
  const winner=await race([invite(0),invite(1)]);
  const recipient=guests[winner], outsider=guests[1-winner];
  const inbox=async()=> (await api.team(other,recipient)).inbox;
  const [pending]=await inbox();
  assert.equal(pending.state,'pending');
  assert.deepEqual(pending.brands,[]);
  assert.equal(pending.label,undefined);
  assert.deepEqual((await api.team(other,outsider)).inbox,[]);
  assert.equal((await api.team(org,owner)).spaces[0].used,limit);
  await rejected(409,accept(outsider,pending.id));
  await rejected(403,revoke(pending.id,member));
  await revoke(pending.id)();
  await rejected(409,accept(recipient,pending.id));
  const expired=await invite(winner)();
  await db.$executeRaw`UPDATE postral.workspace_invite SET expires=now() WHERE id=${expired.id}::uuid`;
  await rejected(409,accept(recipient,expired.id));
  assert.deepEqual(await inbox(),[]);
  const {id}=await invite(winner)();
  await db.$executeRaw`UPDATE postral.contract SET plan='creator' WHERE org=${org.id}`;
  await rejected(409,accept(recipient,id));
  await db.$executeRaw`UPDATE postral.contract SET plan='professional' WHERE org=${org.id}`;
  await race([accept(recipient,id),accept(recipient,id)]);
  const [entry]=await inbox();
  assert.equal(entry.state,'accepted');
  assert.deepEqual(entry.brands,['منصة · Studio']);
  await rejected(403,()=>api.overview(org,recipient));
  await rejected(403,()=>api.targets(org,recipient));
  assert.equal(await db.userOrganization.count({where:{userId:recipient.id,organizationId:org.id}}),0);
  const audits=await db.$queryRaw`SELECT action FROM postral.audit WHERE target=${id} ORDER BY id`;
  assert.deepEqual(audits.map(r=>r.action),['team.invite','team.accept']);
  await db.$executeRaw`UPDATE "UserOrganization" SET disabled=true WHERE "userId"=${owner.id} AND "organizationId"=${org.id}`;
  assert.deepEqual(await inbox(),[]);
  await rejected(403,()=>api.team(org,owner));
  await rejected(403,revoke(id));
  assert.deepEqual(await db.$queryRaw`SELECT action FROM postral.audit WHERE target=${id} ORDER BY id`,audits);
  await db.$executeRaw`UPDATE "UserOrganization" SET disabled=false WHERE "userId"=${owner.id} AND "organizationId"=${org.id}`;
  assert.deepEqual(await inbox(),[entry]);
  await db.$executeRaw`UPDATE postral.contract SET plan='creator' WHERE org=${org.id}`;
  assert.deepEqual(await inbox(),[]);
  await revoke(id)();
  await rejected(409,accept(recipient,id));
  await rejected(409,revoke(id));
  assert.deepEqual((await api.team(org,owner)).spaces[0].invites,[]);
  assert.deepEqual(await db.$queryRaw`SELECT action,actor FROM postral.audit WHERE target=${id} ORDER BY id`,[
    {action:'team.invite',actor:owner.id},{action:'team.accept',actor:recipient.id},{action:'team.revoke',actor:owner.id},
  ]);
  await db.$executeRaw`UPDATE postral.contract SET plan='professional' WHERE org=${org.id}`;
  const replacement=await invite(winner)();
  await accept(recipient,replacement.id)();
  const role=await db.userOrganization.create({data:{organizationId:org.id,userId:recipient.id,role:'USER'}});
  await db.userOrganization.delete({where:{id:role.id}});
  assert.deepEqual(await inbox(),[]);
  await db.$executeRaw`UPDATE postral.contract SET plan='creator' WHERE org=${org.id}`;
  console.log('PASS team controller + Prisma · final seat, activation, expiry, revoke, replay, issuer suspension, scoped brands and no organization grant');
};
