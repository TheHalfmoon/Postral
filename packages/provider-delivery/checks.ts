import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createMastodonClient } from './index.ts';
import type { Approval, Publication, Transport } from './index.ts';
import { referenceAdapter } from './reference.ts';

const localFetch = globalThis.fetch;
let unexpectedRequests = 0;
globalThis.fetch = async () => {
  unexpectedRequests++;
  throw new Error('Network disabled in tests');
};
after(() => {
  globalThis.fetch = localFetch;
  assert.equal(unexpectedRequests, 0);
});

const epoch = Date.parse('2026-01-03T12:00:00Z');
const origin = 'https://mastodon.invalid';
const statuses = origin + '/api/v1/statuses';
const profile = origin + '/api/v1/accounts/verify_credentials';
const token = 'synthetic-test-only';
const ref = { brand: 'studio', account: '123', draftId: 'draft-1', revision: 1 };
const post: Publication = { ...ref, message: 'Hello مرحبا 🌻', visibility: 'public', attempt: 1 };
const status = {
  id: '119000000000000123',
  account: { id: ref.account },
  visibility: 'public',
  favourites_count: 7, reblogs_count: 0, replies_count: 3, quotes_count: 1,
};

function options(t: { after(cleanup: () => void): void }, transport: Transport) {
  const folder = mkdtempSync(fileURLToPath(new URL('./.mock-', import.meta.url)));
  const ledger = join(folder, 'receipts.sqlite');
  t.after(() => {
    if (existsSync(ledger)) unlinkSync(ledger);
    rmdirSync(folder);
  });
  return {
    mode: 'mock' as const, brand: ref.brand, account: ref.account, ledger,
    now: () => epoch, approve: (_request: Approval) => true,
    accessToken: () => token, transport,
  };
}

function withProfile(transport: Transport): Transport {
  return request => request.url === profile
    ? Promise.resolve(Response.json(status.account))
    : transport(request);
}

test('synthetic workflow over loopback HTTP matches inherited Mastodon text and analytics', async t => {
  const received: Request[] = [];
  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk);
    const request = new Request(origin + req.url, {
      method: req.method, headers: req.headers as HeadersInit,
      body: chunks.length ? Buffer.concat(chunks) : undefined,
    });
    received.push(request);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(request.url === profile ? status.account : status));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  const address = server.address();
  assert(address && typeof address === 'object');
  const decisions: Approval[] = [];
  let tokenReads = 0;
  const config = options(t, async req => {
    assert.equal(new URL(req.url).origin, origin);
    assert.equal(req.redirect, 'manual');
    assert.equal(req.credentials, 'omit');
    // No injected input may choose the host or enable redirects.
    return localFetch('http://127.0.0.1:' + address.port + new URL(req.url).pathname, {
      method: req.method, headers: req.headers, redirect: 'manual', signal: req.signal,
      body: req.body ? await req.arrayBuffer() : undefined,
    });
  });
  config.approve = decision => { decisions.push(decision); return true; };
  config.accessToken = () => { tokenReads++; return token; };
  const client = createMastodonClient(config);
  const receipt = await client.publish(post);
  assert.equal(receipt.status, 'completed');
  assert.deepEqual(createMastodonClient(config).receipt(ref), receipt);
  const snapshot = await client.analytics(ref);
  assert.equal(snapshot.status, 'completed');
  assert.deepEqual(decisions.map(item => item.operation), ['publish', 'analytics']);
  assert(decisions.every(item => Object.isFrozen(item) && item.version === 1 && item.origin === origin));
  assert.equal(tokenReads, 1);
  assert.deepEqual(received.map(item => [item.method, item.url]), [
    ['GET', profile], ['POST', statuses], ['GET', statuses + '/' + status.id],
  ]);
  assert.equal(received[0].headers.get('authorization'), 'Bearer ' + token);
  assert.equal(received[2].headers.get('authorization'), null);
  assert.equal(received[2].headers.get('idempotency-key'), null);
  assert.match(received[1].headers.get('content-type')!, /^multipart\/form-data; boundary=/);
  assert.match(received[1].headers.get('idempotency-key')!, /^[a-f0-9]{64}$/);

  const baseline: Request[] = [];
  const inherited = referenceAdapter('2026-01-03', async (url, init) => {
    baseline.push(new Request(url, init));
    return Response.json(status);
  });
  assert.equal(inherited.maxLength(), 500);
  const [{ pendingData }] = await inherited.dynamicPostPending(ref.account, token, origin, [
    { id: ref.draftId, message: post.message },
  ]);
  assert.equal((await inherited.checkPostStatus(token, pendingData, {})).status, 'ready');
  const completed = await inherited.finalizePost(token, pendingData, {});
  const metrics = await inherited.dynamicPostAnalytics(origin, status.id);
  assert.deepEqual(receipt, { ...completed, attempt: 1 });
  assert.deepEqual(snapshot.metrics, JSON.parse(JSON.stringify(metrics)));
  assert(snapshot.metrics.every(metric => !('percentageChange' in metric)));
  assert.equal(snapshot.aggregation, 'latest');
  assert.equal(snapshot.observedAt, '2026-01-03T12:00:00.000Z');
  assert.equal(baseline.length, 2);
  assert(baseline[0].headers.has('idempotency-key'));
  for (let index = 0; index < 2; index++) {
    const actual = received[index + 1];
    assert.equal(actual.method, baseline[index].method);
    assert.equal(actual.url, baseline[index].url);
    assert.equal(actual.headers.get('authorization'), baseline[index].headers.get('authorization'));
  }
  assert.deepEqual([...(await received[1].formData())], [...(await baseline[0].formData())]);
  const bytes = readFileSync(config.ledger);
  for (const secret of [token, post.message, ref.brand, ref.draftId]) assert(!bytes.includes(secret));
});

test('explicit mode, approval and immutable brand/account binding gate every operation', async t => {
  let network = 0;
  let tokens = 0;
  const config = options(t, async req => {
    network++;
    return Response.json(req.url === profile ? status.account : status);
  });
  config.accessToken = () => { tokens++; return token; };
  assert.throws(() => createMastodonClient({ ...config, mode: undefined } as never));
  assert.throws(() => createMastodonClient({ ...config, transport: undefined } as never));
  assert.throws(() => createMastodonClient({ ...config, mode: 'live' } as never));
  let destination = '';
  const noGrant = createMastodonClient({
    mode: 'live', brand: ref.brand, account: ref.account, ledger: config.ledger,
    approve: request => { destination = request.origin; return false; },
  });
  assert.equal((await noGrant.publish(post)).status, 'denied');
  assert.equal(destination, 'https://mastodon.social');
  const blocked = createMastodonClient({ ...config, approve: () => false });
  assert.equal((await blocked.publish(post)).status, 'denied');
  const denied = createMastodonClient({ ...config, approve: () => { throw new Error('Denied'); } });
  assert.equal((await denied.publish(post)).status, 'denied');
  assert.equal(blocked.receipt(ref), null);
  assert.equal((await blocked.analytics(ref)).status, 'conflict');
  const client = createMastodonClient(config);
  for (const changes of [
    { brand: 'other' }, { account: '999' }, { account: '123/../../' }, { revision: 0 },
    { message: ' ' }, { message: '🌻'.repeat(250) + 'a' }, { message: '\ud800' },
    { media: ['x'] }, { visibility: 'private' }, { origin: 'https://elsewhere.invalid' },
    { attempt: 0 }, { draftId: '' }, { scheduled_at: 'later' },
  ]) {
    assert.equal((await client.publish({ ...post, ...changes } as Publication)).status, 'invalid');
  }
  assert.equal((await client.publish({ ...post, attempt: 3 })).status, 'conflict');
  assert.equal(network, 0);
  assert.equal(tokens, 0);
  const input = { ...post, message: '🌻'.repeat(250) };
  const sending = client.publish(input);
  input.message = 'changed';
  assert.equal((await sending).status, 'completed');
  assert.equal((await client.publish(input)).status, 'conflict');
  assert.equal((await blocked.analytics(ref)).status, 'denied');
  assert.equal((await client.analytics({ ...ref, brand: 'other' })).status, 'invalid');
  assert.equal(createMastodonClient({ ...config, brand: 'other' }).receipt({ ...ref, brand: 'other' }), null);
  assert.equal(network, 2);
  assert.equal(tokens, 1);
});

test('two verified accounts isolate credentials, receipts, metrics and uncertain writes on the same draft', async t => {
  const other = { ...ref, account: '456' };
  const grants = new Map([
    ['Bearer ' + token, ref.account],
    ['Bearer synthetic-second-account', other.account],
  ]);
  const verified: string[] = [];
  const writes: string[] = [];
  const keys = new Set<string>();
  const reads: [string, string | null][] = [];
  const published = new Map<string, object>();
  const config = options(t, async request => {
    const auth = request.headers.get('authorization');
    const account = grants.get(auth ?? '');
    if (request.method === 'GET' && request.url.startsWith(statuses + '/')) {
      reads.push([request.url, auth]);
      const item = published.get(request.url);
      return item ? Response.json(item) : new Response(null, { status: 404 });
    }
    if (!account) return new Response(null, { status: 401 });
    if (request.method === 'GET' && request.url === profile) {
      verified.push(account);
      return Response.json({ id: account });
    }
    if (request.method !== 'POST' || request.url !== statuses) return new Response(null, { status: 404 });
    writes.push(account);
    keys.add(request.headers.get('idempotency-key')!);
    const sequence = writes.filter(id => id === account).length;
    const id = account + sequence;
    const item = { id, account: { id: account }, visibility: 'public', favourites_count: Number(id) };
    published.set(statuses + '/' + id, item);
    // The first account's second post was accepted, but its reply was lost.
    if (account === ref.account && sequence === 2) throw new Error('Synthetic disconnect');
    return Response.json(item);
  });
  const first = createMastodonClient(config);
  const second = createMastodonClient({
    ...config, account: other.account, accessToken: () => 'synthetic-second-account',
  });
  const a = await first.publish(post);
  assert.equal(a.status, 'completed');
  assert.equal(a.postId, '1231');
  assert.equal(second.receipt(other), null);
  const b = await second.publish({ ...post, ...other });
  assert.equal(b.status, 'completed');
  assert.equal(b.postId, '4561');
  assert.equal(first.receipt(other), null);
  assert.equal(second.receipt(ref), null);
  assert.equal((await first.analytics(other)).status, 'invalid');
  assert.equal((await second.analytics(ref)).status, 'invalid');
  assert.deepEqual(reads, []);

  const edited = { ...ref, revision: 2 };
  const otherEdit = { ...other, revision: 2 };
  const unknown = { status: 'unknown', attempt: 1 };
  assert.deepEqual(await first.publish({ ...post, ...edited }), unknown);
  const restarted = createMastodonClient(config);
  assert.deepEqual(await restarted.publish({ ...post, revision: 3 }), { status: 'conflict' });
  assert.equal((await restarted.analytics(edited)).status, 'conflict');
  assert.equal(second.receipt(otherEdit), null);
  const delivered = await second.publish({ ...post, ...otherEdit });
  assert.equal(delivered.status, 'completed');
  assert.equal(delivered.postId, '4562');
  assert.deepEqual(restarted.receipt(edited), unknown);
  assert.deepEqual(second.receipt(otherEdit), delivered);
  assert.deepEqual(restarted.receipt(ref), a);
  assert.deepEqual(second.receipt(other), b);
  for (const [client, revision, id] of [
    [restarted, ref, '1231'], [second, other, '4561'], [second, otherEdit, '4562'],
  ] as const) {
    const result = await client.analytics(revision);
    assert.equal(result.status, 'completed');
    assert.equal(result.postId, id);
    assert.equal(result.metrics[0].data[0].total, id);
  }
  assert.deepEqual(verified, ['123', '456', '123', '456']);
  assert.deepEqual(writes, verified);
  assert.equal(keys.size, 4);
  assert.deepEqual(reads, ['1231', '4561', '4562'].map(id => [statuses + '/' + id, null]));
});

test('token failures, wrong accounts and redirected verification never send text', async t => {
  let clock = epoch;
  const calls: Request[] = [];
  const config = options(t, async request => {
    calls.push(request);
    return calls.length === 1
      ? Response.json({ id: '999' })
      : Response.redirect('https://elsewhere.invalid', 307);
  });
  const noToken = createMastodonClient({ ...config, accessToken: () => { throw new Error(token); } });
  assert.deepEqual(await noToken.publish(post), { status: 'reconnect', attempt: 1, retryAt: epoch + 5_000 });
  config.now = () => clock;
  clock += 5_000;
  assert.deepEqual(await createMastodonClient(config).publish({ ...post, attempt: 2 }),
    { status: 'reconnect', attempt: 2, retryAt: clock + 10_000 });
  clock += 10_000;
  assert.deepEqual(await createMastodonClient(config).publish({ ...post, attempt: 3 }),
    { status: 'unavailable', attempt: 3, retryAt: clock + 20_000 });
  assert.deepEqual(calls.map(req => [req.url, req.redirect, req.body]), [
    [profile, 'manual', null], [profile, 'manual', null],
  ]);
});

test('rate limit survives restart and requires a new approved attempt with the same key', async t => {
  let clock = epoch;
  const keys: string[] = [];
  const config = options(t, withProfile(async request => {
    keys.push(request.headers.get('idempotency-key')!);
    if (keys.length === 1) return new Response(null, { status: 429, headers: { 'Retry-After': '30' } });
    if (keys.length === 2) return new Response(null, { status: 429,
      headers: { 'X-RateLimit-Reset': new Date(epoch + 90_000).toISOString() } });
    if (keys.length === 3) return new Response(token, { status: 401 });
    return Response.json(status);
  }));
  config.now = () => clock;
  const first = await createMastodonClient(config).publish(post);
  assert.deepEqual(first, { status: 'rate-limited', retryAt: epoch + 30_000, attempt: 1 });
  const client = createMastodonClient(config);
  assert.deepEqual(await client.publish({ ...post, attempt: 2 }), first);
  assert.deepEqual(await client.publish({ ...post, revision: 2 }), { status: 'conflict' });
  clock += 30_000;
  assert.deepEqual(await client.publish(post), first);
  assert.deepEqual(await client.publish({ ...post, attempt: 2 }),
    { status: 'rate-limited', retryAt: epoch + 90_000, attempt: 2 });
  clock += 60_000;
  const reconnect = { status: 'reconnect', attempt: 3, retryAt: clock + 20_000 };
  assert.deepEqual(await client.publish({ ...post, attempt: 3 }), reconnect);
  assert.deepEqual(await client.publish({ ...post, attempt: 4 }), reconnect);
  clock += 20_000;
  const done = await client.publish({ ...post, attempt: 4 });
  assert.equal(done.status, 'completed');
  assert.deepEqual(await client.publish({ ...post, attempt: 5 }), done);
  assert.equal(keys.length, 4);
  assert.equal(new Set(keys).size, 1);
  assert.equal((await client.publish({ ...post, revision: 2 })).status, 'completed');
  assert.notEqual(keys[4], keys[0]);
  assert.deepEqual(await client.publish(post), { status: 'conflict' });
  assert.deepEqual(client.receipt(ref), done);
});

test('temporary failures have persistent exponential delays and a ceiling across revisions', async t => {
  let clock = epoch;
  let calls = 0;
  const config = options(t, async () => {
    calls++;
    if (calls === 1) return new Response(null, { status: 429, headers: { 'Retry-After': '0' } });
    if (calls === 2) return new Response(null, { status: 401 });
    return new Response(null, { status: 503 });
  });
  config.now = () => clock;
  const delays = [5_000, 10_000, 20_000, 40_000];
  for (const [i, delay] of delays.entries()) {
    const input = { ...post, revision: i + 1 };
    const result = await createMastodonClient(config).publish(input);
    assert.deepEqual(result, {
      status: ['rate-limited', 'reconnect', 'unavailable', 'unavailable'][i],
      attempt: 1, retryAt: clock + delay,
    });
    clock += delay - 1;
    const restarted = createMastodonClient(config);
    assert.deepEqual(await restarted.publish({ ...input, attempt: 2 }), result);
    assert.deepEqual(await restarted.publish({ ...input, revision: i + 2 }), { status: 'conflict' });
    assert.equal(calls, i + 1);
    clock++;
  }
  const fifth = { ...post, revision: 5 };
  const exhausted = { status: 'exhausted', reason: 'unavailable', attempt: 1 };
  assert.deepEqual(await createMastodonClient(config).publish(fifth), exhausted);
  clock += 86_400_000;
  const restarted = createMastodonClient(config);
  assert.deepEqual(await restarted.publish({ ...fifth, attempt: 2 }), exhausted);
  assert.deepEqual(await restarted.publish({ ...post, revision: 6 }), { status: 'conflict' });
  assert.equal(calls, 5);
});

test('parallel calls observe a durable claim before the provider accepts the status', async t => {
  let release!: () => void;
  let accepted!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  const sent = new Promise<void>(resolve => { accepted = resolve; });
  let sends = 0;
  const config = options(t, withProfile(async () => {
    sends++;
    accepted();
    if (sends === 1) await wait;
    return Response.json(status);
  }));
  const original = createMastodonClient(config).publish(post);
  await sent;
  const reopened = createMastodonClient(config);
  assert.deepEqual(reopened.receipt(ref), { status: 'unknown', attempt: 1 });
  assert.deepEqual(await reopened.publish(post), { status: 'unknown', attempt: 1 });
  assert.deepEqual(await reopened.publish({ ...post, revision: 2, message: 'edit' }), { status: 'conflict' });
  assert.equal(reopened.receipt({ ...ref, revision: 2 }), null);
  release();
  assert.equal((await original).status, 'completed');
  assert.equal((await reopened.publish(post)).status, 'completed');
  assert.equal(sends, 1);
});

test('a process exit after synthetic acceptance leaves a durable unknown receipt', async t => {
  let calls = 0;
  const config = options(t, async () => { calls++; return Response.json(status); });
  const child = spawnSync(process.execPath, [
    '--experimental-strip-types', fileURLToPath(new URL('./crash-fixture.ts', import.meta.url)),
    config.ledger, JSON.stringify(post),
  ], { timeout: 10_000, windowsHide: true, env: {} });
  assert.equal(child.status, 72, child.stderr?.toString());
  const restarted = createMastodonClient(config);
  const expected = { status: 'unknown', attempt: 1 };
  assert.deepEqual(restarted.receipt(ref), expected);
  assert.deepEqual(await restarted.publish({ ...post, attempt: 2 }), expected);
  assert.deepEqual(await restarted.publish({ ...post, revision: 2 }), { status: 'conflict' });
  assert.deepEqual(await restarted.publish({ ...post, revision: 37 }), { status: 'conflict' });
  assert.equal(calls, 0);
});

test('earlier revisions and retries lose to the newest claim while distinct drafts remain independent', async t => {
  let calls = 0;
  let clock = epoch;
  const config = options(t, withProfile(async () => {
    calls++;
    if (calls === 1) return new Response(null, { status: 403 });
    if (calls === 2) return new Response(null, { status: 503 });
    return Response.json(status);
  }));
  config.now = () => clock;
  const client = createMastodonClient(config);
  assert.equal((await client.publish(post)).status, 'reconnect');
  clock += 5_000;
  assert.equal((await client.publish({ ...post, revision: 4 })).status, 'unknown');
  const restarted = createMastodonClient(config);
  assert.deepEqual(await restarted.publish({ ...post, attempt: 2 }), { status: 'conflict' });
  assert.deepEqual(await restarted.publish({ ...post, revision: 3 }), { status: 'conflict' });
  assert.equal(calls, 2);
  assert.equal((await restarted.publish({ ...post, draftId: 'other' })).status, 'completed');
  const other = createMastodonClient({ ...config, brand: 'other' });
  assert.equal((await other.publish({ ...post, brand: 'other' })).status, 'completed');
  assert.equal(calls, 4);
});

function seedLegacyReceipts(ledger: string, rows: [number, number, object][]) {
  const db = new DatabaseSync(ledger);
  const hash = (value: string) => createHash('sha256').update(value).digest('hex');
  try {
    db.exec(`CREATE TABLE mastodon_v1 (
      job TEXT PRIMARY KEY, body_hash TEXT NOT NULL, attempt INTEGER NOT NULL, outcome TEXT NOT NULL
    ) STRICT`);
    for (const [revision, attempt, outcome] of rows) {
      const key = hash(JSON.stringify(['mastodon', 1, 'mock', origin, ref.brand, ref.account, ref.draftId, revision]));
      db.prepare('INSERT INTO mastodon_v1 VALUES (?, ?, ?, ?)')
        .run(key, hash(post.message), attempt, JSON.stringify(outcome));
    }
  } finally {
    db.close();
  }
}

test('old receipts must be scoped before new sends, including a hidden earlier unknown', async t => {
  let calls = 0;
  const config = options(t, withProfile(async () => { calls++; return Response.json(status); }));
  seedLegacyReceipts(config.ledger, [
    [1, 1, { status: 'unknown' }],
    [2, 1, { status: 'completed', postId: status.id, releaseURL: origin + '/statuses/' + status.id }],
  ]);
  const client = createMastodonClient(config);
  const edit = { ...post, revision: 3 };
  assert.deepEqual(await client.publish(edit), { status: 'legacy-hold' });
  assert.equal(client.receipt({ ...ref, revision: 2 })?.status, 'completed');
  assert.deepEqual(await createMastodonClient(config).publish(edit), { status: 'legacy-hold' });
  assert.deepEqual(client.receipt(ref), { status: 'unknown', attempt: 1 });
  assert.deepEqual(await createMastodonClient(config).publish(edit), { status: 'conflict' });
  assert.equal(calls, 0);
  assert.equal((await client.publish({ ...post, draftId: 'other' })).status, 'completed');
  const outdated = new DatabaseSync(config.ledger);
  try {
    assert.throws(() => outdated.prepare(
      'INSERT INTO mastodon_v1(job, body_hash, attempt, outcome) VALUES (?, ?, ?, ?)'
    ).run('legacy', 'old', 1, '{"status":"unknown"}'), /Upgrade the delivery client/);
  } finally {
    outdated.close();
  }
});

test('legacy migration honors the longest deadline in either association order', async t => {
  for (const order of [[1, 2], [2, 1]]) {
    let calls = 0;
    let clock = epoch;
    const config = options(t, async () => { calls++; return new Response(null, { status: 503 }); });
    config.now = () => clock;
    const retryAt = epoch + 3_600_000;
    seedLegacyReceipts(config.ledger, [
      [1, 1, { status: 'rate-limited', retryAt }],
      [2, 1, { status: 'reconnect' }],
    ]);
    for (const revision of order) createMastodonClient(config).receipt({ ...ref, revision });
    const edit = { ...post, revision: 3 };
    const waiting = { status: 'reconnect', attempt: 1, retryAt };
    for (clock of [epoch + 5_000, retryAt - 1]) {
      const restarted = createMastodonClient(config);
      assert.deepEqual(restarted.receipt({ ...ref, revision: 2 }), waiting);
      assert.deepEqual(await restarted.publish({ ...post, revision: 2, attempt: 2 }), waiting);
      assert.deepEqual(await restarted.publish(edit), { status: 'conflict' });
      assert.equal(calls, 0);
    }
    clock = retryAt;
    assert.deepEqual(await createMastodonClient(config).publish(edit),
      { status: 'unavailable', attempt: 1, retryAt: clock + 20_000 });
    assert.equal(calls, 1);
  }
});

test('legacy attempts accumulate across revisions and exhaust the same draft budget', async t => {
  for (const attempts of [2, 3]) {
    let clock = epoch;
    let calls = 0;
    const config = options(t, async () => { calls++; return new Response(null, { status: 503 }); });
    config.now = () => clock;
    seedLegacyReceipts(config.ledger, [
      [1, 2, { status: 'unavailable' }],
      [2, attempts, { status: 'reconnect' }],
    ]);
    const edit = { ...post, revision: 3 };
    createMastodonClient(config).receipt({ ...ref, revision: 2 });
    createMastodonClient(config).receipt(ref);
    clock = epoch + 39_999;
    assert.deepEqual(await createMastodonClient(config).publish(edit), { status: 'conflict' });
    assert.equal(calls, 0);
    if (attempts === 2) {
      clock++;
      assert.deepEqual(await createMastodonClient(config).publish(edit),
        { status: 'exhausted', reason: 'unavailable', attempt: 1 });
    } else {
      assert.deepEqual(createMastodonClient(config).receipt({ ...ref, revision: 2 }),
        { status: 'exhausted', reason: 'reconnect', attempt: 3 });
    }
    clock += 86_400_000;
    assert.deepEqual(await createMastodonClient(config).publish({ ...post, revision: 4 }), { status: 'conflict' });
    assert.equal(calls, attempts === 2 ? 1 : 0);
  }
});

test('uncertain writes stay blocked after reopening, explicit rejections stay terminal', async t => {
  const cases = [
    () => { throw new Error(token); },
    () => new Response(null, { status: 503 }),
    () => new Response(null, { status: 202 }),
    () => Response.redirect('https://elsewhere.invalid', 307),
    () => new Response('{broken'),
    () => Response.json({ ...status, account: { id: '555' } }),
    () => Response.json({ ...status, id: '../redirect' }),
    () => Response.json({ ...status, content: 'z'.repeat(256 * 1024) }),
    () => new Response(token, { status: 422 }),
  ];
  for (const [i, reply] of cases.entries()) {
    let writes = 0;
    const config = options(t, withProfile(async request => {
      writes++;
      assert.equal(request.redirect, 'manual');
      return reply();
    }));
    const result = await createMastodonClient(config).publish(post);
    assert.deepEqual(result, i === cases.length - 1
      ? { status: 'rejected', code: 422, attempt: 1 }
      : { status: 'unknown', attempt: 1 });
    const restarted = createMastodonClient(config);
    assert.deepEqual(await restarted.publish({ ...post, attempt: 2 }), result);
    assert.equal((await restarted.analytics(ref)).status, 'conflict');
    assert.equal(writes, 1);
    assert(!readFileSync(config.ledger).includes(token));
  }
});

test('public analytics binds account and status, preserves zeros, never invents missing counts', async t => {
  const reads: Request[] = [];
  const replies = [
    Response.json({ ...status, id: '123' }),
    Response.json({ ...status, account: { id: '999' } }),
    Response.json({ ...status, visibility: 'private' }),
    Response.json({ ...status, favourites_count: -1 }),
    Response.redirect('https://elsewhere.invalid', 301),
    new Response(null, { status: 429, headers: { 'Retry-After': '10' } }),
    Response.json({ ...status, quotes_count: undefined, favourites_count: null }),
    Response.json({ id: status.id, account: status.account, visibility: status.visibility }),
  ];
  const config = options(t, withProfile(async request => {
    if (request.method === 'POST') return Response.json(status);
    reads.push(request);
    return replies.shift()!;
  }));
  const client = createMastodonClient(config);
  assert.equal((await client.publish(post)).status, 'completed');
  for (let i = 0; i < 5; i++) assert.deepEqual(await client.analytics(ref), { status: 'unavailable' });
  assert.deepEqual(await client.analytics(ref), { status: 'rate-limited', retryAt: epoch + 10_000 });
  assert.deepEqual(await client.analytics(ref), {
    status: 'completed', postId: status.id, observedAt: '2026-01-03T12:00:00.000Z', aggregation: 'latest',
    metrics: [
      { label: 'Boosts', data: [{ total: '0', date: '2026-01-03' }] },
      { label: 'Replies', data: [{ total: '3', date: '2026-01-03' }] },
    ],
  });
  assert.deepEqual(await client.analytics(ref), { status: 'unavailable' });
  assert.equal(reads.length, 8);
  assert(reads.every(req => !req.headers.has('authorization') && req.redirect === 'manual'));
});
