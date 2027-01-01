'use strict';

// Disposable PostgreSQL only. No credentials, account lookups or provider calls.
const assert = require('node:assert/strict');
const { createHash, randomUUID } = require('node:crypto');
const { setTimeout: wait } = require('node:timers/promises');

async function denied(operation, sqlstate = 'P0001') {
  await assert.rejects(operation, error => {
    assert.equal(error.meta?.code, sqlstate, error.code);
    return true;
  });
}

module.exports = async function deliveryChecks(db, routes, org, owner, member, spaceId, finalize) {
  assert.equal(org.id, 'console-org');
  assert.equal(process.env.POSTRAL_CLOUD_PREVIEW, '1');
  const [{ dir }] = await db.$queryRaw`SELECT current_setting('data_directory') AS dir`;
  assert.match(dir, /^\/dev\/shm\/(?:cloud-contract|postral-browser)\.[a-zA-Z0-9]{8}\/db$/);
  const account = '104000000000000003';
  const token = 'syntheticMastodonTokenForOfflineChecksOnly1';
  const scopes = JSON.stringify(['write:statuses', 'profile', 'write:media']);
  const primary = randomUUID(), revoked = randomUUID(), other = randomUUID();
  const channels = [primary, revoked, other];
  const channel = (id, internalId, providerIdentifier) => ({
    id, internalId, rootInternalId: internalId, providerIdentifier,
    organizationId: org.id, name: 'Offline delivery check', token, scopes, type: 'social',
  });
  await db.integration.createMany({ data: [
    channel(primary, account, 'mastodon'),
    channel(revoked, '104000000000000004', 'mastodon'),
    channel(other, '104000000000000005', 'threads'),
  ] });
  const { items } = await routes.targets(org, owner);
  const target = items.find(row => row.channelId === primary);
  assert.equal(target.spaceId, spaceId);
  const { brandId } = target;
  const grant = id => db.$executeRaw`INSERT INTO postral.mastodon_grant(
    org,channel,account,origin,scopes,token_hash,stored_hash)
    SELECT "organizationId",id,"internalId",'https://mastodon.social',scopes,
      sha256(convert_to(token,'UTF8')),sha256(convert_to(token,'UTF8'))
    FROM "Integration" WHERE id=${id} AND "organizationId"=${org.id}`;
  async function hold(content, channelId, publishDate) {
    const selected = { expectedOrg: org.id, spaceId, brandId, channelId };
    const { id } = await routes.createDraft(org, owner, 'draft', {
      ...selected, content, publishDate, requestId: randomUUID(),
    });
    const draft = (await routes.reviews(org, owner)).items.find(row => row.id === id);
    assert.ok(draft);
    const identity = { ...selected, postId: id, revision: draft.revision };
    await routes.review(org, owner, 'review', { ...identity, approve: true });
    await routes.schedule(org, owner, 'schedule', { ...identity, publishDate });
    return { id, revision: draft.revision, content };
  }
  const consent = async (record, actor = owner) => {
    const [{ job }] = await db.$queryRaw`SELECT postral.consent_text(
      ${org.id},${actor.id},${record.id},${record.revision}) AS job`;
    return job;
  };
  const take = () => db.$queryRaw`SELECT * FROM postral.take_text()`;
  const finish = async (job, outcome, receipt = null) => {
    const [{ done }] = await db.$queryRaw`SELECT postral.finish_text(
      ${job}::uuid,${outcome},${receipt}) AS done`;
    return done;
  };
  const status = async job => (await db.$queryRaw`SELECT status FROM postral.delivery
    WHERE job=${job}::uuid`)[0]?.status;
  const archived = async job => {
    assert.equal(await status(job), undefined);
    return (await db.$queryRaw`SELECT status FROM postral.delivery_archive
      WHERE org=${org.id} AND job=${job}::uuid`)[0]?.status;
  };
  const update = data => db.integration.update({ where: { id: primary }, data, select: { id: true } });
  const next = async delta => {
    const [{ stamp }] = await db.$queryRaw`SELECT clock_timestamp() AS stamp`;
    return new Date(Math.max(stamp.getTime(), Date.now()) + delta).toISOString();
  };
  const due = async date => {
    const [{ ms }] = await db.$queryRaw`SELECT ceil(extract(epoch FROM
      (${date}::timestamptz-clock_timestamp()))*1000)::int AS ms`;
    assert.ok(ms < 30000);
    if (ms > 0) await wait(ms + 20);
  };

  const unschedule = (record,publishDate,expectedStatus,changes={},actor=owner,action='unschedule') =>
    routes.unschedule(org,actor,action,{
      expectedOrg:org.id,spaceId,brandId,channelId:primary,postId:record.id,
      revision:record.revision,publishDate,expectedStatus,...changes,
    });
  const refused = (code,attempt) => assert.rejects(attempt,e=>e.getStatus?.()===code);
  const future = await next(60000);
  const recalled = await hold('Recall a held post',primary,future);
  const recall = (changes,actor,action)=>unschedule(recalled,future,'held',changes,actor,action);
  await refused(403,recall({},member));
  await refused(403,recall({},owner,'schedule'));
  await refused(400,recall({expectedStatus:undefined}));
  await refused(400,recall({expectedStatus:'sending'}));
  await refused(400,recall({actor:owner.id}));
  await refused(403,recall({spaceId:randomUUID()}));
  for (const changed of [{expectedStatus:'consented'},{expectedOrg:'wrong'},{channelId:revoked},
    {revision:'stale'},{brandId:randomUUID()},{publishDate:new Date(Date.parse(future)+1).toISOString()}]) {
    await refused(409,recall(changed));
  }
  const competing = await Promise.allSettled([recall(),recall()]);
  assert.deepEqual(competing.filter(r=>r.status==='fulfilled').map(r=>r.value),[{withdrawn:true}]);
  assert.equal(competing.find(r=>r.status==='rejected').reason.getStatus(),409);
  const draftAfterRecall=await db.post.findUniqueOrThrow({where:{id:recalled.id}});
  assert.equal(draftAfterRecall.state,'DRAFT');
  assert.equal(draftAfterRecall.content,recalled.content);
  assert.notEqual(draftAfterRecall.updatedAt.toISOString(),recalled.revision);
  assert.deepEqual(await db.$queryRaw`SELECT action FROM postral.audit
    WHERE org=${org.id} AND actor=${owner.id} AND target=${recalled.id} AND action='unscheduled'`,
    [{action:'unscheduled'}]);
  await refused(409,routes.schedule(org,owner,'schedule',{expectedOrg:org.id,spaceId,brandId,
    channelId:primary,postId:recalled.id,revision:draftAfterRecall.updatedAt.toISOString(),publishDate:future}));
  await db.post.delete({where:{id:recalled.id}});

  // A single real deadline for these fixtures. No clock override or trigger bypass.
  const date = await next(8000);
  const one = await hold('Opted-in status · مرحبا', primary, date);
  const two = await hold('Uncertain delivery', primary, date);
  const three = await hold('Explicit rejection', primary, date);
  const four = await hold('Revoked authorization', revoked, date);
  const five = await hold('Withdraw before claim', primary, date);
  const restored = await hold('Consent from a previous database', primary, date);
  const late = await hold('Overdue after worker downtime', primary, date);
  const held = await hold('Never consented', primary, date);
  const threads = await hold('Other network', other, date);
  const over = await hold('x'.repeat(501), primary, date);
  await denied(() => consent(one, member), '42501');
  await denied(() => consent(one)); // Requested scopes alone do not establish a grant.
  assert.equal(await grant(primary), 1);
  assert.equal(await grant(revoked), 1);
  await update({ token: 'offlineReplacement' });
  await update({ token });
  await denied(() => consent(one));
  assert.equal(await grant(primary), 1);
  await denied(() => consent({ ...one, revision: 'stale' }));
  await denied(() => consent(threads));
  await denied(() => consent(over));
  for (const bad of [null, 'not JSON', '{}', '["profile"]', '["write:statuses"]']) {
    await update({ scopes: bad });
    await denied(() => consent(one));
  }
  await update({ scopes, tokenExpiration: new Date(0) });
  assert.equal(await grant(primary), 1);
  await denied(() => consent(one));
  await update({ tokenExpiration: null, customInstanceDetails: 'custom' });
  await denied(() => consent(one));
  await update({ customInstanceDetails: null, refreshNeeded: true });
  assert.equal(await grant(primary), 1);
  await denied(() => consent(one));
  await update({ refreshNeeded: false });
  await db.$executeRaw`UPDATE postral.contract SET ends=starts WHERE org=${org.id}`;
  await denied(() => consent(one));
  await db.$executeRaw`UPDATE postral.contract SET ends=trial_end WHERE org=${org.id}`;

  const [first, replay] = await Promise.all([consent(one), consent(one)]);
  assert.equal(first, replay);
  assert.equal(await finish(first, 'confirmed', '123456'), false);
  const second = await consent(two);
  const third = await consent(three);
  const fourth = await consent(four);
  const withdrawn = await consent(five);
  const armed=(await routes.calendar(org,owner)).deliveries.find(row=>row.id===five.id);
  assert.equal(armed.status,'consented');
  assert.deepEqual([armed.spaceId,armed.brandId,armed.channelId,armed.revision,armed.publishDate],
    [spaceId,brandId,primary,five.revision,date]);
  await refused(409,unschedule(five,date,'held'));
  assert.equal(await status(withdrawn),'consented');
  assert.deepEqual(await unschedule(five,date,'consented'),{withdrawn:true});
  await refused(409,unschedule(five,date,'consented'));
  assert.equal(await archived(withdrawn), 'withdrawn');
  await db.post.update({ where: { id: five.id }, data: { content: 'Editable after withdrawal' } });
  await db.post.delete({ where: { id: five.id } });
  assert.equal(await archived(withdrawn), 'withdrawn');
  // Test operator totals in a transaction rolled back after each reading.
  // Neither the temporary role nor the inspection pollutes the other tests.
  async function observeQueue() {
    const rollback=new Error('end aggregate check');
    let report;
    await assert.rejects(db.$transaction(async tx=>{
      await tx.user.update({where:owner,data:{isSuperAdmin:true}});
      report=await new routes.constructor(tx).operations(owner);
      throw rollback;
    }),error=>error===rollback);
    return report;
  }
  const oldJob = await consent(restored);
  const lateJob = await consent(late);
  await db.$executeRaw`UPDATE postral.delivery SET instance='old-cluster' WHERE job=${oldJob}::uuid`;
  await refused(409,unschedule(restored,date,'consented'));
  await denied(() => consent(restored));
  await denied(() => db.$executeRaw`UPDATE "Post" SET state='DRAFT' WHERE id=${restored.id}`,'23514');
  const beforePoll = (await routes.history(org,owner)).items.find(row => row.id===oldJob);
  assert.equal(beforePoll.status,'restore_review');
  assert.equal(beforePoll.attemptedAt,null);
  await db.$executeRaw`UPDATE postral.delivery SET publish_at=clock_timestamp()-interval '16 minutes'
    WHERE job=${lateJob}::uuid`;
  const pending=await observeQueue();
  assert(pending.overdue>=1);
  assert(pending.queue.authorized>=4);
  assert.equal(pending.queue.restored,1);
  await db.integration.update({ where: { id: revoked }, data: { scopes: null }, select: { id: true } });
  await db.$executeRaw`INSERT INTO postral.delivery_pause(account,resume_at)
    SELECT account,now()+interval '2 days' FROM postral.delivery WHERE job=${lateJob}::uuid`;
  assert.equal((await take()).length, 0);
  assert.equal(await archived(lateJob), 'blocked');
  assert.equal(await db.$executeRaw`DELETE FROM postral.delivery_pause
    WHERE account=(SELECT account FROM postral.delivery WHERE job=${first}::uuid)`,1);
  assert.equal((await db.$queryRaw`SELECT id FROM postral.audit WHERE org=${org.id}
    AND target=${late.id} AND action='publication-late'`).length, 1);
  await due(date);
  await denied(() => consent(held));
  // Shrink a single fixture limit after authorization, then roll back every
  // claim, audit and catalog edit before exercising normal competition.
  for (const resource of ['channels','scheduled']) {
    const rollback=new Error('end downgrade check');
    await assert.rejects(db.$transaction(async tx=>{
      const [usage]=await tx.$queryRaw`SELECT
        (SELECT count(*)::int FROM "Integration" WHERE "organizationId"=${org.id}
          AND NOT disabled AND "deletedAt" IS NULL) AS channels,
        (SELECT count(*)::int FROM "Post" WHERE "organizationId"=${org.id}
          AND state='QUEUE' AND "parentPostId" IS NULL AND "deletedAt" IS NULL) AS scheduled`;
      assert(usage[resource]>1);
      const limit=value=>tx.$executeRaw`UPDATE postral.catalog c SET body=jsonb_set(c.body,
        ARRAY['plans',s.plan,'limits',${resource}::text],to_jsonb(${value}::int),false)
        FROM postral.contract s WHERE s.version=c.version AND s.org=${org.id}`;
      const eligible=()=>tx.$queryRaw`SELECT 1 AS ok FROM postral.checked_text(
        ${org.id},${owner.id},${one.id},${one.revision})`;
      assert.equal(await limit(usage[resource]),1);
      assert.deepEqual(await eligible(),[{ok:1}]);
      assert.equal(await limit(1),1);
      assert.deepEqual(await eligible(),[]);
      assert.deepEqual(await tx.$queryRaw`SELECT job FROM postral.take_text()`,[]);
      assert.deepEqual(await tx.$queryRaw`SELECT status FROM postral.delivery_archive
        WHERE job=${first}::uuid`,[{status:'blocked'}]);
      assert.equal((await tx.post.findUniqueOrThrow({where:{id:one.id},select:{state:true}})).state,'DRAFT');
      throw rollback;
    }),e=>e===rollback);
  }
  console.log('PASS worker downgrade checks for channels and scheduled slots, exact limits and blocked returns to draft');
  const batches = await Promise.all(Array.from({ length: 6 }, take));
  assert.ok(batches.every(batch => batch.length <= 1));
  const jobs = batches.flat();
  assert.deepEqual(jobs.map(j => j.job).sort(), [first, second, third].sort());
  assert.equal(await archived(fourth), 'blocked');
  assert.equal(await status(oldJob), 'restore_review');
  await refused(409,unschedule(restored,date,'consented'));
  await refused(409,unschedule(one,date,'consented'));
  assert.equal(await finish(oldJob,'uncertain'),false);
  for (const [job, record] of [[first, one], [second, two], [third, three]]) {
    const claim = jobs.find(entry => entry.job === job);
    assert.ok(claim.token === token && claim.account === account && claim.content === record.content);
    assert.equal(claim.token_digest, createHash('sha256').update(token).digest('hex'));
    assert.equal(await status(job), 'sending');
  }
  assert.equal((await observeQueue()).queue.sending,3);
  // Even after a crash there is no second automatic claim.
  assert.equal((await take()).length, 0);
  await denied(() => db.$executeRaw`DELETE FROM "Post" WHERE id=${one.id}`, '23514');
  await denied(() => db.$executeRaw`UPDATE "Post" SET state='DRAFT' WHERE id=${one.id}`, '23514');
  await denied(() => db.$executeRaw`UPDATE postral.review SET decision=false WHERE post=${one.id}`, '23514');
  await denied(() => db.$executeRaw`UPDATE "Post" SET state='PUBLISHED' WHERE id=${one.id}`, '23514');
  assert.equal(await finish(first, 'confirmed', 'invalid'), false);
  assert.equal(await finish(first, 'confirmed'), false);
  assert.equal(await finish(first, 'uncertain', '777'), false);
  assert.equal(await finish(randomUUID(), 'confirmed', '777'), false);
  const receipt = '112000000000000001';
  assert.equal(await finish(first, 'confirmed', receipt), true);
  await refused(409,unschedule(one,date,'consented'));
  assert.equal(await finish(first, 'confirmed', receipt), true);
  assert.equal(await finish(first, 'confirmed', '112000000000000002'), false);
  assert.equal(await finish(second, 'confirmed', receipt), false);
  assert.equal(await finish(second, 'uncertain'), true);
  await refused(409,unschedule(two,date,'consented'));
  console.log('PASS owner withdrawal, stale consent, competing cancellation, fresh review, claimed and restored job protection');
  assert.equal((await observeQueue()).queue.uncertain,1);
  assert.equal(await finish(third, 'rejected'), true);
  assert.equal(await finish(third, 'rejected'), true);
  assert.equal(await archived(third), 'rejected');
  assert.equal(await finish(third, 'confirmed', '112000000000000003'), false);
  assert.equal(await finish(second, 'confirmed', '112000000000000002'), false);
  for (const locked of [one, two, restored]) {
    await denied(() => db.$executeRaw`DELETE FROM "Post" WHERE id=${locked.id}`, '23514');
    await denied(() => db.$executeRaw`UPDATE "Post" SET state='DRAFT' WHERE id=${locked.id}`, '23514');
    await denied(() => db.$executeRaw`UPDATE "Post" SET "deletedAt"=now() WHERE id=${locked.id}`, '23514');
  }
  assert.equal((await take()).length, 0);
  assert.equal(await db.post.count({ where: {
    id: one.id, state: 'PUBLISHED', publishedAt: { not: null }, releaseId: receipt,
    releaseURL: 'https://mastodon.social/statuses/' + receipt,
  } }), 1);
  assert.equal(await db.post.count({ where: {
    id: { in: [two.id, held.id, threads.id, over.id] },
    state: 'QUEUE', publishedAt: null, releaseId: null, releaseURL: null,
  } }), 4);
  for (const record of [three, four, late]) {
    const post = await db.post.findUniqueOrThrow({ where: { id: record.id } });
    assert.equal(post.state, 'DRAFT');
    assert.equal(post.content, record.content);
    assert.notEqual(post.updatedAt.toISOString(), record.revision);
    assert.equal(post.publishedAt, null);
    assert.equal(post.releaseId, null);
    assert.equal(post.releaseURL, null);
    await denied(() => consent(record));
  }
  await db.post.update({ where: { id: four.id }, data: { content: 'Editable after blocked claim' } });
  await db.post.delete({ where: { id: four.id } });
  assert.equal(await archived(fourth), 'blocked');
  const rescheduleAt = await next(10000);
  await db.post.update({ where: { id: three.id }, data: {
    content: 'New revision for a new decision', publishDate: new Date(rescheduleAt),
  } });
  await denied(() => db.$executeRaw`UPDATE "Post" SET state='QUEUE' WHERE id=${three.id}`, '23514');
  const draft = (await routes.reviews(org, owner)).items.find(row => row.id === three.id);
  assert.ok(draft && draft.revision !== three.revision && draft.decision === null);
  const identity = {
    expectedOrg: org.id, spaceId, brandId, channelId: primary, postId: draft.id, revision: draft.revision,
  };
  await routes.review(org, owner, 'review', { ...identity, approve: true });
  await routes.schedule(org, owner, 'schedule', { ...identity, publishDate: rescheduleAt });
  await denied(() => consent(three));
  const fresh = await consent(draft);
  assert.notEqual(fresh, third);
  assert.equal(await status(fresh), 'consented');
  assert.equal(await archived(third), 'rejected');
  await db.post.update({ where: { id: draft.id }, data: { deletedAt: new Date() } });
  assert.equal(await archived(fresh), 'withdrawn');
  await db.post.delete({ where: { id: draft.id } });
  assert.equal(await archived(third), 'rejected');
  assert.equal(await archived(fresh), 'withdrawn');
  assert.deepEqual(await db.$queryRaw`SELECT column_name FROM information_schema.columns
    WHERE table_schema='postral' AND table_name='delivery_archive'
      AND column_name IN ('content','body_hash','account','credential','token','token_digest')`, []);
  console.log('PASS known-unsent recovery · grant revocation, late holds, ambiguous restore fenced, draft edits, fresh review and consent, deletion-safe audit');
  console.log('PASS opt-in Mastodon delivery · current owner and grants, future-only consent, concurrent claims, withdrawal, receipt binding, no automatic retry');

  if (finalize) {
    // Remove the first synthetic receipt so the worker reads its own metrics.
    await db.$executeRaw`DELETE FROM postral.delivery WHERE org=${org.id} AND job=${first}::uuid`;
    // Simulate process loss after the durable claim and before the HTTP call.
    const crashDue=await next(1800);
    const crash=await hold('Interrupted worker claim',primary,crashDue);
    const abandoned=await consent(crash);
    await due(crashDue);
    assert.equal((await take())[0].job,abandoned);
    await db.$executeRaw`UPDATE postral.delivery SET sending_at=clock_timestamp()-interval '11 minutes'
      WHERE job=${abandoned}::uuid`;
    for (const lost of [true,false]) {
      const at = await next(2400);
      const fixture = await hold('Offline worker transport check', primary, at);
      process.env.POSTRAL_MASTODON_DELIVERY='mastodon.social';
      const body={expectedOrg:org.id,postId:fixture.id,revision:fixture.revision,spaceId,brandId,
        channelId:primary,accountId:account,publishDate:at,content:'Offline worker transport check'};
      try {
        const row=(await routes.calendar(org,owner)).items.find(i=>i.id===fixture.id);
        assert.equal(row.canPublish,true);
        assert.equal(row.accountId,account);
        for(const changed of [{spaceId:randomUUID()},{brandId:randomUUID()},{channelId:revoked},
          {content:'other client'},{accountId:'104000000000000004'},{publishDate:new Date(Date.parse(at)+1).toISOString()}]){
          await assert.rejects(routes.consent(org,owner,'consent',{...body,...changed}),e=>e.getStatus()===409);
        }
        assert.deepEqual(await db.$queryRaw`SELECT job FROM postral.delivery WHERE post=${fixture.id}`,[]);
        assert.deepEqual(await db.$queryRaw`SELECT actor FROM postral.audit
          WHERE action='publication-consented' AND target=${fixture.id}`,[]);
        await assert.rejects(routes.consent(org,member,'consent',body),e=>e.getStatus()===403);
        await assert.rejects(routes.consent(org,owner,'consent',{...body,revision:'old'}),e=>e.getStatus()===409);
        assert.deepEqual(await routes.consent(org,owner,'consent',body),{accepted:true});
      } finally {
        delete process.env.POSTRAL_MASTODON_DELIVERY;
      }
      const job = await consent(fixture);
      await due(at);
      await finalize(account, token, fixture.content, fixture.id, job, lost);
    }
    assert.equal(await status(abandoned),'uncertain');
    await require('./trace-test.cjs')(db,routes,org,owner);
  }

  // Remove only this run's synthetic records in the verified disposable database.
  for (const id of channels) {
    await db.$executeRaw`DELETE FROM postral.audit a USING "Post" p
      WHERE a.org=${org.id} AND p.id=a.target AND p."integrationId"=${id}`;
    await db.$executeRaw`DELETE FROM postral.delivery d USING "Post" p
      WHERE d.org=${org.id} AND p.id=d.post AND p."integrationId"=${id}`;
  }
  await db.post.deleteMany({ where: { organizationId: org.id, integrationId: { in: channels } } });
  await db.integration.deleteMany({ where: { organizationId: org.id, id: { in: channels } } });
};
