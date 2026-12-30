import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { test } from 'node:test';
import { AmbiguousTimeError, localClient, type Draft, type LocalOperation } from './index.ts';

const executable = process.env.POSTRAL_EXE ?? '';
assert(isAbsolute(executable), 'Set POSTRAL_EXE to the absolute path of the built CLI');

const draft: Draft = { id: 'one', account: 'threads', body: 'مرحبا 🌍' };
const overlap = { zone: 'America/New_York', wall: '2040-11-04T01:30' };
const at = Date.UTC(2040, 10, 4, 5, 30) / 1000;

function fixture(t: { after(fn: () => void): void }) {
  const root = mkdtempSync(join(tmpdir(), 'postral sdk '));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const database = join(root, 'test.db');
  function createBrand(name: string): string {
    const response = execFileSync(executable, ['--db', database, 'json'], {
      input: JSON.stringify({ op: 'brand', name }),
      encoding: 'utf8',
      windowsHide: true,
      timeout: 15_000,
    });
    return JSON.parse(response).id;
  }
  const options = { executable, database, brand: createBrand('Alpha') };
  const client = localClient({
    ...options,
    allowDraft: true,
    allowOperations: ['edit', 'approve', 'schedule', 'reschedule', 'cancel', 'reopen', 'bulk'],
  });
  return { options, client, createBrand };
}

test('read and draft clients retain their original scope', (t) => {
  const { options, createBrand } = fixture(t);
  const reader = localClient(options);
  const writer = localClient({ ...options, allowDraft: true });
  assert.throws(() => reader.draft(draft), /Drafts disabled/);
  const one = writer.draft(draft);
  assert.equal(one.body, draft.body);
  assert.deepEqual(writer.draft(draft), one);
  assert.equal(reader.history(one.id).length, 1);
  assert.throws(() => writer.draft({ ...draft, body: 'different' }), /conflict/);
  assert.throws(() => writer.edit(one), /edit disabled/);
  assert.throws(() => writer.approve(one), /approve disabled/);
  assert.throws(() => writer.schedule({ id: one.id, rev: one.rev, at }), /schedule disabled/);
  assert.throws(() => writer.reschedule({ id: one.id, rev: one.rev, at }), /reschedule disabled/);
  assert.throws(() => writer.cancel(one), /cancel disabled/);
  assert.throws(() => writer.reopen(one), /reopen disabled/);
  assert.throws(() => writer.bulk([{ op: 'draft', ...draft }]), /bulk disabled/);

  const other = localClient({ ...options, brand: createBrand('Beta'), allowDraft: true });
  assert.equal(other.snapshot().posts.length, 0);
  assert.throws(() => other.history(draft.id), /conflict/);
  assert.throws(() => other.draft(draft), /conflict/);
  assert.throws(() => other.draft(one), /Brand mismatch/);
});

test('approval is explicit, revision-bound and reset by edits', (t) => {
  const { client, options } = fixture(t);
  const grants: LocalOperation[] = ['approve'];
  const reviewer = localClient({ ...options, allowOperations: grants });
  grants.push('cancel');
  const one = client.draft(draft);
  assert.throws(() => reviewer.draft(draft), /Drafts disabled/);
  assert.throws(() => reviewer.cancel(one), /cancel disabled/);
  assert.throws(() => client.schedule({ id: one.id, rev: 1, at }), /conflict/);
  const approved = reviewer.approve(one);
  assert.equal(approved.state, 'approved');
  assert.throws(() => reviewer.approve(one), /conflict/);
  const edited = client.edit({ ...approved, body: 'updated' });
  assert.equal(edited.state, 'draft');
  assert.equal(edited.rev, 3);
  assert.deepEqual(client.draft(draft), edited);
  assert.throws(() => client.schedule({ id: one.id, rev: 3, at }), /conflict/);
  assert.deepEqual(
    client.history(one.id).map((e) => [e.event, e.rev]),
    [
      ['draft', 1],
      ['approved', 2],
      ['draft', 3],
    ]
  );
});

test('repeated hour, reschedule, cancellation and reopen persist across CLI invocations', (t) => {
  const { client } = fixture(t);
  const { id, rev } = client.approve(client.draft(draft));
  assert.throws(
    () => client.schedule({ id, rev, local: overlap }),
    (error) => {
      assert(error instanceof AmbiguousTimeError);
      assert.deepEqual(error.offsetChoices, [-14400, -18000]);
      return true;
    }
  );
  const first = client.schedule({ id, rev, local: { ...overlap, offsetSeconds: -14400 } });
  assert.equal(first.at, at);
  const local = { ...overlap, offsetSeconds: -18000 };
  assert.throws(
    () => client.reschedule({ id, rev: first.rev, local: overlap }),
    AmbiguousTimeError
  );
  const second = client.reschedule({ id, rev: first.rev, local });
  assert.equal(second.at, at + 3600);
  assert.deepEqual(second.local, local);
  assert.deepEqual(client.snapshot().posts, [second]);
  assert.throws(() => client.cancel(first), /conflict/);
  const canceled = client.cancel(second);
  assert.equal(canceled.state, 'canceled');
  assert.deepEqual(canceled.local, local);
  const reopened = client.reopen(canceled);
  assert.equal(reopened.state, 'draft');
  assert.equal(reopened.at, 0);
  assert(!('local' in reopened));
  assert.deepEqual(
    client.history(id).map((e) => e.event),
    ['draft', 'approved', 'scheduled', 'scheduled', 'canceled', 'draft']
  );
});

test('invalid times leave the revision available and UTC clears local fields', (t) => {
  const { client } = fixture(t);
  const { id, rev } = client.approve(client.draft(draft));
  const local = { zone: 'Asia/Riyadh', wall: '2040-01-20T17:00' };
  const gap = { ...overlap, wall: '2040-03-11T02:30', offsetSeconds: -18000 };
  assert.throws(() => client.schedule({ id, rev, local: gap }), /nonexistent local time/);
  assert.throws(
    () => client.schedule({ id, rev, local: { ...local, zone: 'Nowhere' } }),
    /invalid zone/
  );
  assert.throws(
    () => client.schedule({ id, rev, local: { ...local, wall: 'bad' } }),
    /invalid date/
  );
  assert.throws(
    () => client.schedule({ id, rev, local: { ...local, offsetSeconds: 0 } }),
    /offset mismatch/
  );
  assert.throws(() => client.schedule({ id, rev, at: 0 }), /invalid/);
  assert.throws(() => client.schedule({ id, rev, at: at * 1000 }), /invalid/);
  // @ts-expect-error JavaScript callers can still supply both representations.
  assert.throws(() => client.schedule({ id, rev, local, at }), /invalid/);
  const scheduled = client.schedule({ id, rev, local });
  assert.deepEqual(scheduled.local, { ...local, offsetSeconds: 10800 });
  assert.equal(scheduled.at, Date.UTC(2040, 0, 20, 14) / 1000);
  const moved = client.reschedule({ id, rev: scheduled.rev, at });
  assert.equal(moved.at, at);
  assert(!('local' in moved));
  assert.deepEqual(client.snapshot().posts, [moved]);
});

test('bulk requires each grant and enforces the client brand', (t) => {
  const { client, options, createBrand } = fixture(t);
  const bulk = localClient({ ...options, allowOperations: ['bulk'] });
  const item = { ...draft, op: 'draft' as const };
  assert.throws(() => bulk.bulk([item]), /Drafts disabled/);
  assert.throws(
    () => bulk.bulk([{ op: 'schedule', id: draft.id, rev: 1, at }]),
    /schedule disabled/
  );
  // @ts-expect-error Unsupported operations must also fail for JavaScript callers.
  assert.throws(() => client.bulk([{ op: 'approve', id: draft.id, rev: 1 }]), /invalid/);
  const foreign = { ...item, brand: createBrand('Beta') };
  assert.throws(() => client.bulk([foreign]), /Brand mismatch/);
  assert.throws(() => client.bulk([]), /invalid/);
  assert.throws(() => client.bulk(Array(501).fill(item)), /invalid/);
  assert.equal(client.snapshot().posts.length, 0);
});

test('mixed bulk rolls back post and audit changes together, then returns input order', (t) => {
  const { client } = fixture(t);
  const [one, two] = client
    .bulk([
      { op: 'draft', ...draft },
      { op: 'draft', ...draft, id: 'two' },
    ])
    .map(client.approve);
  const before = client.history(one.id);
  const utc = { op: 'schedule' as const, id: one.id, rev: one.rev, at };
  const third = { op: 'draft' as const, ...draft, id: 'three' };
  const local = { op: 'schedule' as const, id: two.id, rev: two.rev, local: overlap };
  assert.throws(() => client.bulk([utc, third, local]), AmbiguousTimeError);
  assert.throws(() => client.bulk([utc, third, { ...local, rev: 1 }]), /conflict/);
  assert.deepEqual(client.history(one.id), before);
  assert.deepEqual(client.snapshot().posts, [two, one]);
  const result = client.bulk([
    utc,
    third,
    { ...local, local: { ...overlap, offsetSeconds: -18000 } },
  ]);
  assert.deepEqual(
    result.map((p) => [p.id, p.state, p.at]),
    [
      ['one', 'scheduled', at],
      ['three', 'draft', 0],
      ['two', 'scheduled', at + 3600],
    ]
  );
});
