'use strict';

// Executed by console-test.cjs against its disposable PostgreSQL cluster.
// No workflow, provider credentials or transport are involved.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

async function denied(status, run) {
  await assert.rejects(run, error => {
    assert.equal(error.getStatus?.(), status, error.stack);
    return true;
  });
}

module.exports = async function scheduleChecks(db, routes, org, owner, member, spaceId) {
  const channelId = 'schedule-local';
  const postId = 'schedule-draft';
  const other = { id: 'console-other' };
  const content = 'مرحبا · Team update';
  const future = new Date(Date.now() + 86400000);
  future.setUTCMilliseconds(123);
  const targets = () => routes.targets(org, owner);
  const calendar = () => routes.calendar(org, owner);
  const schedule = (body, actor = owner, action = 'schedule') =>
    routes.schedule(org, actor, action, body);
  const review = ({publishDate, ...identity}, approve = true) =>
    routes.review(org, owner, 'review', {...identity, approve});
  async function current() {
    const {items} = await routes.reviews(org, owner);
    assert.equal(items.length, 1);
    const {id, revision, publishDate, brandId} = items[0];
    assert.equal(id, postId);
    return {expectedOrg: org.id, spaceId, brandId, channelId, postId, revision, publishDate};
  }

  assert.deepEqual(await targets(), {orgId: org.id, items: []});
  await db.integration.create({ data: {
    id: channelId, internalId: channelId, organizationId: org.id, type: 'social',
    name: 'Local only', providerIdentifier: 'threads', token: '', additionalSettings: 'private',
  } });
  const [{brandId, name}] = await db.$queryRaw`SELECT id AS "brandId",name FROM postral.brand
    WHERE org=${org.id} AND space=${spaceId}::uuid`;
  const target = {
    spaceId, space: name, brandId, brand: name, channelId, channel: 'Local only', provider: 'threads',
  };
  assert.deepEqual(await targets(), {orgId: org.id, items: [target]});
  await denied(403, () => routes.targets(org, member));
  await denied(403, () => routes.calendar(org, member));
  assert.deepEqual(await routes.targets(other, owner), {orgId: other.id, items: []});
  await db.post.create({ data: {
    id: postId, organizationId: org.id, integrationId: channelId, state: 'DRAFT',
    group: postId, content, publishDate: new Date(Date.now() - 86400000),
    settings: '{"__type":"threads"}', image: '[]',
  } });
  const past = await current();
  await review(past);
  await denied(409, () => schedule(past));
  await db.post.update({where: {id: postId}, data: {publishDate: future}});
  const first = await current();
  assert.equal(first.publishDate, future.toISOString());
  await denied(409, () => schedule(first)); // old approval cannot follow a changed time
  await review(first, false);
  await denied(409, () => schedule(first));
  await db.post.update({where: {id: postId}, data: {content: 'revision'}});
  const previous = await current();
  await review(previous);
  await db.post.update({where: {id: postId}, data: {content}});
  const body = await current();
  await review(body);
  await denied(409, () => schedule(previous));
  await denied(403, () => schedule(body, member));
  await denied(403, () => schedule(body, owner, 'review'));
  await denied(403, () => schedule({...body, spaceId: randomUUID()}));
  await denied(400, () => schedule({...body, approve: true}));
  await denied(400, () => schedule({...body, publishDate: body.publishDate.slice(0,-1)}));
  for (const mismatch of [{expectedOrg: other.id}, {brandId: randomUUID()}, {channelId: 'other'},
    {postId: 'other'}, {publishDate: new Date(+future+1).toISOString()}]) {
    await denied(409, () => schedule({...body, ...mismatch}));
  }
  for (const field of ['disabled', 'inBetweenSteps', 'refreshNeeded']) {
    await db.integration.update({where: {id: channelId}, data: {[field]: true}});
    assert.deepEqual((await targets()).items, []);
    await denied(409, () => schedule(body));
    await db.integration.update({where: {id: channelId}, data: {[field]: false}});
  }
  await db.$executeRaw`UPDATE postral.contract SET ends=starts WHERE org=${org.id}`;
  assert.deepEqual((await targets()).items, []);
  await denied(409, () => schedule(body));
  await db.$executeRaw`UPDATE postral.contract SET ends=trial_end WHERE org=${org.id}`;
  const role = level => db.$executeRaw`UPDATE postral.member SET level=${level}
    WHERE org=${org.id} AND actor=${owner.id} AND space=${spaceId}::uuid`;
  assert.equal(await role('reader'), 1);
  assert.deepEqual((await targets()).items, []);
  await denied(403, () => schedule(body));
  assert.equal(await role('owner'), 1);
  const membership = disabled => db.userOrganization.updateMany({
    where: {organizationId: org.id, userId: owner.id}, data: {disabled},
  });
  await membership(true);
  await denied(403, targets);
  await denied(403, calendar);
  await denied(403, () => schedule(body));
  await membership(false);
  assert.deepEqual(await current(), body);
  assert.deepEqual(await calendar(), {orgId: org.id, items: []});
  assert.deepEqual(await db.$queryRaw`SELECT post FROM postral.dispatch WHERE org=${org.id}`, []);

  const result = {
    id: postId, revision: body.revision, channelId, spaceId, brandId,
    publishDate: future.toISOString(), state: 'QUEUE', dispatch: 'held',
  };
  const attempts = await Promise.allSettled([schedule(body), schedule(body)]);
  assert.deepEqual(attempts.filter(r => r.status === 'fulfilled').map(r => r.value), [result]);
  assert.deepEqual(attempts.filter(r => r.status === 'rejected').map(r => r.reason.getStatus?.()), [409]);
  await denied(409, () => schedule(body));
  assert.deepEqual((await routes.reviews(org, owner)).items, []);
  assert.deepEqual(await calendar(), {orgId: org.id, items: [{...target, ...result, content}]});
  assert.deepEqual(await routes.calendar(other, owner), {orgId: other.id, items: []});
  assert.equal(await role('reader'), 1);
  assert.deepEqual((await calendar()).items, []);
  assert.equal(await role('owner'), 1);
  assert.deepEqual(await db.$queryRaw`SELECT post,actor,status,publish_at FROM postral.dispatch
    WHERE org=${org.id}`, [{post: postId, actor: owner.id, status: 'held', publish_at: future}]);
  assert.deepEqual(await db.$queryRaw`SELECT actor,target FROM postral.audit
    WHERE org=${org.id} AND action='scheduled'`, [{actor: owner.id, target: postId}]);
  assert.equal(await db.post.count({where: {
    id: postId, organizationId: org.id, integrationId: channelId, publishDate: future,
    state: 'QUEUE', content, publishedAt: null, releaseId: null, releaseURL: null,
  }}), 1);

  // The post's FK cascade removes the associated reviews and held dispatch.
  await db.post.deleteMany({where: {id: postId, organizationId: org.id}});
  const edit = {
    expectedOrg: org.id, spaceId, brandId, channelId, requestId: randomUUID(),
    publishDate: future.toISOString(), content,
  };
  const create = (changes = {}, actor = owner) =>
    routes.createDraft(org, actor, 'draft', {...edit, ...changes});
  await denied(409, () => create({expectedOrg: other.id}));
  await denied(403, () => create({spaceId: randomUUID()}));
  await denied(403, () => create({}, member));
  await denied(400, () => create({content: '<p>draft</p>'}));
  await denied(400, () => create({publishDate: new Date(0).toISOString()}));
  const [draftCreated, draftReplay] = await Promise.all([create(), create()]);
  assert.deepEqual(draftCreated, draftReplay);
  await denied(409, () => create({content: 'changed'}));
  assert.deepEqual((await routes.reviews(org,owner)).items.map(row=>row.id), [draftCreated.id]);
  assert.equal(await db.post.count({where:{organizationId:org.id, group:edit.requestId,
    integrationId:channelId, content, state:'DRAFT', publishDate:future}}),1);
  const [source]=(await routes.reviews(org,owner)).items;
  assert.equal(source.group,edit.requestId);
  const key={expectedOrg:org.id,channelId,spaceId,brandId,postId:source.id,revision:source.revision};
  const change={...key,group:source.group,content:'Revised · مراجعة'};
  const save=(input=change,actor=owner)=>routes.edit(org,actor,'edit',input);
  await denied(409,()=>save({...change,expectedOrg:other.id}));
  await denied(409,()=>save({...change,group:randomUUID()}));
  await denied(400,()=>save({...change,content}));
  await denied(400,()=>save({...change,content:'<img>'}));
  await denied(403,()=>save(change,member));
  await membership(true);
  await denied(403,()=>save());
  await membership(false);
  await review(key);
  const race=await Promise.allSettled([save(),save()]);
  assert.equal(race.filter(r=>r.status==='fulfilled').length,1);
  assert.deepEqual(race.filter(r=>r.status==='rejected').map(r=>r.reason.getStatus?.()),[409]);
  const [fresh]=(await routes.reviews(org,owner)).items;
  assert(fresh.revision>source.revision);
  assert.deepEqual(fresh,{...source,revision:fresh.revision,content:change.content,decision:null});
  await denied(409,()=>review(key));
  assert.equal((await routes.reviews(org,owner)).items[0].decision,null);
  await review({...key,revision:fresh.revision});
  assert.equal((await routes.reviews(org,owner)).items[0].decision,true);
  const approvals=(await routes.history(org,owner)).reviews.filter(r=>r.post===source.id);
  assert.deepEqual(approvals.map(r=>r.revision),[fresh.revision,source.revision]);
  assert(approvals.every(r=>r.decision));
  assert.deepEqual((await routes.history(other,owner)).reviews,[]);
  console.log('PASS concurrent edit, stale review denial, fresh approval, revoked membership');
  await db.post.delete({where:{id:draftCreated.id}});
  await denied(409, () => create());
  await db.$executeRaw`DELETE FROM postral.audit WHERE org=${org.id} AND target=${draftCreated.id}`;
  console.log('PASS draft controller + Prisma · race, replay, deleted key, tenant, actor, workspace, content and date');
  const additional='second-target';
  const batch={requestId:randomUUID(),alsoChannelId:additional};
  await denied(400,()=>create({...batch,alsoChannelId:channelId}));
  await denied(403,()=>create(batch));
  assert.equal(await db.post.count({where:{group:batch.requestId}}),0);
  await db.integration.create({data:{
    id:additional,internalId:additional,organizationId:org.id,type:'social',
    name:'Second destination',providerIdentifier:'mastodon',token:'',
  }});
  const [pair,replayed]=await Promise.all([create(batch),create(batch)]);
  assert.deepEqual(pair,replayed);
  assert(pair.id && pair.alsoId && pair.id!==pair.alsoId);
  await denied(409,()=>create({requestId:batch.requestId}));
  await denied(409,()=>create({...batch,channelId:additional,alsoChannelId:channelId}));
  const both=(await routes.reviews(org,owner)).items;
  assert.equal(both.length,2);
  const primary=both.find(r=>r.id===pair.id), secondary=both.find(r=>r.id===pair.alsoId);
  assert.equal(secondary.channelId,additional);
  assert.notEqual(primary.group,secondary.group);
  await save({...change,postId:primary.id,group:primary.group,revision:primary.revision});
  await denied(409,()=>create(batch));
  assert.deepEqual((await routes.reviews(org,owner)).items.find(r=>r.id===pair.alsoId),secondary);
  await db.post.deleteMany({where:{organizationId:org.id,id:{in:[pair.id,pair.alsoId]}}});
  await db.integration.deleteMany({where:{organizationId:org.id,id:additional}});
  console.log('PASS paired draft · atomic scope, one concurrent replay, independent edits and changed payload denial');
  await db.integration.deleteMany({where: {id: channelId, organizationId: org.id}});
  await db.$executeRaw`DELETE FROM postral.audit WHERE org=${org.id} AND target=${postId}`;
  assert.deepEqual(await db.$queryRaw`SELECT post FROM postral.dispatch WHERE org=${org.id}`, []);
  console.log('PASS schedule controller + Prisma · owner targets, reviewed UTC instant, stale and revoked denial, concurrent single hold and no receipt');
};
