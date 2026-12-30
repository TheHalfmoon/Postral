'use strict';

// Only invoked by the disposable console-test.cjs lab. The controller uses
// concurrent Prisma calls for the two competing owner decisions.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

async function expectStatus(status, run) {
  await assert.rejects(run, error => {
    assert.equal(error.getStatus?.(), status, 'Unexpected review response status');
    return true;
  });
}

module.exports = async function reviewChecks(db, routes, org, owner, member, spaceId) {
  const draft = 'cr00000000000000000000001';
  const channelId = 'cr00000000000000000000002';
  const otherChannel = 'cr00000000000000000000003';
  const otherSpace = randomUUID();
  const otherBrand = randomUUID();
  const text = 'راجع <b>مرحبا</b> · release notes';
  const channels = [channelId, otherChannel, 'review-disabled', 'review-refresh'];
  const fixture = 'review-fixture';
  const list = () => routes.reviews(org, owner);
  const decide = (body, actor = owner, action = 'review') =>
    routes.review(org, actor, action, body);

  assert.equal(await db.post.count({ where: { organizationId: org.id } }), 0);
  // The existing trial has exactly one brand, so each target starts bound to it.
  await db.$executeRaw`
    INSERT INTO "Integration"(id,"internalId","organizationId",name,"providerIdentifier",
      type,token,"additionalSettings",disabled,"refreshNeeded")
    SELECT target,target,${org.id},'Fixture channel','threads','social','review-private-token',
           '{"private":"review-private-settings"}',target='review-disabled',target='review-refresh'
    FROM unnest(ARRAY[${channelId},${otherChannel},'review-disabled','review-refresh']::text[]) target`;
  await db.$executeRaw`INSERT INTO postral.space(org,id,name)
    VALUES(${org.id},${otherSpace}::uuid,'Restricted workspace')`;
  await db.$executeRaw`INSERT INTO postral.brand(org,space,id,name)
    VALUES(${org.id},${otherSpace}::uuid,${otherBrand}::uuid,'Restricted brand')`;
  assert.equal(await db.$executeRaw`UPDATE postral.channel_brand
    SET space=${otherSpace}::uuid, brand=${otherBrand}::uuid
    WHERE channel=${otherChannel} AND org=${org.id}`, 1);

  await db.$executeRaw`INSERT INTO "Post"(id,"organizationId","integrationId",state,
       "publishDate",content,"group","updatedAt",image)
    VALUES(${draft},${org.id},${channelId},'DRAFT','2030-02-01 08:15:00',${text},
           ${fixture},clock_timestamp(),'[]')`;
  // Unsupported rows are deliberately newer than the eligible row, so the
  // page limit cannot hide a missing scope or media check.
  await db.$executeRaw`INSERT INTO "Post"(id,"organizationId","integrationId",state,
       "publishDate",content,"group","updatedAt",image,"intervalInDays")
    SELECT id,${org.id},target,'DRAFT',now(),'review-private-content',id,
      clock_timestamp()+interval '1 minute',media,repeat_days
    FROM (VALUES
      ('review-hidden',${otherChannel},NULL,NULL),
      ('review-unavailable','review-disabled',NULL,NULL),
      ('review-reconnect','review-refresh',NULL,NULL),
      ('review-media',${channelId},'[{"id":"fixture-media"}]',NULL),
      ('review-repeat',${channelId},NULL,7),
      ('review-settings',${channelId},NULL,NULL),
      ('review-thread',${channelId},NULL,NULL)
    ) AS fixtures(id,target,media,repeat_days)`;
  await db.$executeRaw`UPDATE "Post" SET settings='{"private":"review-private-settings"}'
    WHERE id='review-settings' AND "organizationId"=${org.id}`;
  await db.$executeRaw`INSERT INTO "Post"(id,"organizationId","integrationId",state,
      "publishDate",content,"group","updatedAt","parentPostId")
    VALUES('review-reply',${org.id},${channelId},'DRAFT',now(),'review-private-content',
           'review-thread',clock_timestamp(),'review-thread')`;

  const visible = await list();
  assert.equal(visible.orgId, org.id);
  assert.equal(visible.items.length, 1, 'Only the eligible target should be listed');
  const [item] = visible.items;
  assert.deepEqual(Object.keys(item).sort(), [
    'id', 'revision', 'channelId', 'channel', 'provider', 'spaceId', 'space',
    'brandId', 'brand', 'content', 'publishDate', 'decision',
  ].sort());
  assert.equal(item.id, draft);
  assert.equal(item.channelId, channelId);
  assert.equal(item.provider, 'threads');
  assert.equal(item.spaceId, spaceId);
  assert.equal(item.decision, null);
  assert.ok(item.content === text, 'Preserve rich text as inert data');
  assert.ok(typeof item.revision === 'string' && item.revision.length);
  assert.equal(item.publishDate, '2030-02-01T08:15:00.000Z');
  assert.ok(!/review-private-|Restricted /.test(JSON.stringify(visible)), 'Unexpected private fields');
  const input = {
    expectedOrg: org.id, postId: draft, spaceId, brandId: item.brandId,
    channelId, revision: item.revision, approve: true,
  };
  await expectStatus(403, () => routes.reviews(org, member));
  await expectStatus(403, () => routes.reviews({ id: 'a' }, owner));
  await expectStatus(403, () => decide(input, owner, 'trial'));
  await expectStatus(403, () => decide(input, member));
  await expectStatus(403, () => decide({ ...input, spaceId: otherSpace, brandId: otherBrand,
    channelId: otherChannel, postId: 'review-hidden' }));
  await expectStatus(400, () => decide({ ...input, approve: 'yes' }));
  await expectStatus(400, () => decide({ ...input, state: 'QUEUE' }));
  await expectStatus(409, () => decide({ ...input, expectedOrg: 'console-other' }));
  await expectStatus(409, () => decide({ ...input, brandId: randomUUID() }));
  await expectStatus(409, () => decide({ ...input, channelId: otherChannel }));
  // Submit the correct revision so a stale timestamp cannot mask a scope failure.
  const excluded = await db.$queryRaw`SELECT id, "updatedAt" FROM "Post"
    WHERE "organizationId"=${org.id} AND "integrationId"=${channelId} AND id<>${draft}`;
  assert.equal(excluded.length, 5);
  for (const row of excluded) {
    await expectStatus(409, () => decide({ ...input, postId: row.id, revision: row.updatedAt.toISOString() }));
  }
  assert.equal(await db.$executeRaw`UPDATE postral.member SET level='reader'
    WHERE org=${org.id} AND actor=${owner.id} AND space=${spaceId}::uuid`, 1);
  assert.equal((await list()).items.length, 0);
  await expectStatus(403, () => decide(input));
  await db.$executeRaw`UPDATE postral.member SET level='owner'
    WHERE org=${org.id} AND actor=${owner.id} AND space=${spaceId}::uuid`;
  await db.userOrganization.updateMany({
    where: { organizationId: org.id, userId: owner.id }, data: { disabled: true },
  });
  await expectStatus(403, list);
  await expectStatus(403, () => decide(input));
  await db.userOrganization.updateMany({
    where: { organizationId: org.id, userId: owner.id }, data: { disabled: false },
  });
  assert.equal((await list()).items[0].decision, null);

  const attempts = await Promise.allSettled([decide(input), decide(input)]);
  assert.equal(attempts.filter(r => r.status === 'fulfilled' && r.value.decision === true).length, 1);
  assert.equal(attempts.filter(r => r.status === 'rejected' && r.reason.getStatus?.() === 409).length, 1);
  assert.equal((await list()).items[0].decision, true);
  await expectStatus(409, () => decide({ ...input, approve: false }));
  await db.$executeRaw`UPDATE "Post" SET content='Edited · تعديل'
    WHERE id=${draft} AND "organizationId"=${org.id}`;
  const [edited] = (await list()).items;
  assert.notEqual(edited.revision, input.revision);
  assert.equal(edited.decision, null);
  await expectStatus(409, () => decide(input));
  assert.deepEqual(await decide({ ...input, revision: edited.revision, approve: false }), { decision: false });
  assert.equal((await list()).items[0].decision, false);
  const [history] = await db.$queryRaw`SELECT count(*)::int AS total,
    count(*) FILTER(WHERE decision)::int AS approvals
    FROM postral.review WHERE org=${org.id} AND post=${draft} AND reviewer=${owner.id}`;
  assert.deepEqual(history, { total: 2, approvals: 1 });

  await db.$executeRaw`INSERT INTO "Post"(id,"organizationId","integrationId",state,
      "publishDate",content,"group","updatedAt")
    SELECT 'review-page-'||i,${org.id},${channelId},'DRAFT',now(),'page fixture',
      'review-page-'||i,clock_timestamp()-i*interval '1 minute' FROM generate_series(1,31) i`;
  const page = await list();
  assert.equal(page.items.length, 30);
  assert.deepEqual(page.items.map(row => row.id), [draft, ...Array.from({ length: 29 }, (_, i) => 'review-page-' + (i+1))]);
  const snapshot = await db.post.count({ where: {
    organizationId: org.id, state: 'DRAFT', releaseId: null, releaseURL: null, publishedAt: null,
  } });
  assert.equal(snapshot, 40);
  assert.equal(await db.post.count({ where: { organizationId: org.id } }), snapshot);

  // Preserve the following console count fixtures and remove only our records.
  await db.post.deleteMany({ where: { organizationId: org.id, id: 'review-reply' } });
  await db.post.deleteMany({ where: { organizationId: org.id, integrationId: { in: channels } } });
  await db.integration.deleteMany({ where: { organizationId: org.id, id: { in: channels } } });
  await db.$executeRaw`DELETE FROM postral.space WHERE org=${org.id} AND id=${otherSpace}::uuid`;
  console.log('PASS review controller + Prisma · scoped latest 30, owner revocation, duplicate race, stale edit, return and no queue or receipts');
};
