import { DatabaseSync } from 'node:sqlite';

export type TemporaryFailure =
  | { status: 'reconnect' }
  | { status: 'rate-limited'; retryAt: number }
  | { status: 'unavailable' };

type Final =
  | { status: 'completed'; postId: string; releaseURL: string }
  | { status: 'rejected'; code: number }
  | { status: 'unknown' };

export type Outcome = TemporaryFailure | Final;
type Stored = Final
  | { status: TemporaryFailure['status']; retryAt: number }
  | { status: 'exhausted'; reason: TemporaryFailure['status'] };
export type Receipt = Stored & { attempt: number };

interface Identity {
  job: string;
  draft: string;
  revision: number;
}

const failureLimit = 5;
const delay = (failures: number) => 5_000 * 2 ** (failures - 1);

function pace(outcome: Outcome, failures: number, now: number): Stored {
  if (outcome.status !== 'reconnect' && outcome.status !== 'unavailable'
    && outcome.status !== 'rate-limited') return outcome;
  if (failures >= failureLimit) return { status: 'exhausted', reason: outcome.status };
  const local = now + delay(failures);
  const retryAt = outcome.status === 'rate-limited' ? Math.max(local, outcome.retryAt) : local;
  return { status: outcome.status, retryAt };
}

export function deliveryLedger(path: string, clock: () => number) {
  // Open only for local work. No lock spans a network request.
  function transact<T>(work: (db: DatabaseSync) => T): T {
    const db = new DatabaseSync(path);
    try {
      db.exec(`
        PRAGMA busy_timeout = 3000;
        PRAGMA synchronous = FULL;
        BEGIN IMMEDIATE;
        CREATE TABLE IF NOT EXISTS mastodon_v1 (
          job TEXT PRIMARY KEY,
          body_hash TEXT NOT NULL,
          attempt INTEGER NOT NULL,
          outcome TEXT NOT NULL,
          draft_hash TEXT NOT NULL,
          revision INTEGER NOT NULL,
          failures INTEGER NOT NULL
        ) STRICT;
      `);
      if (!db.prepare("SELECT 1 FROM pragma_table_info('mastodon_v1') WHERE name = 'draft_hash'").get()) {
        // A legacy job hash cannot identify its draft or revision by itself.
        db.exec(`
          ALTER TABLE mastodon_v1 ADD COLUMN draft_hash TEXT;
          ALTER TABLE mastodon_v1 ADD COLUMN revision INTEGER;
          ALTER TABLE mastodon_v1 ADD COLUMN failures INTEGER;
        `);
      }
      db.exec(`
        CREATE UNIQUE INDEX IF NOT EXISTS mastodon_drafts ON mastodon_v1(draft_hash, revision);
        CREATE TRIGGER IF NOT EXISTS mastodon_require_scope BEFORE INSERT ON mastodon_v1
        WHEN NEW.draft_hash IS NULL OR NEW.revision IS NULL OR NEW.failures IS NULL
        BEGIN SELECT RAISE(ABORT, 'Upgrade the delivery client'); END;
      `);
      const result = work(db);
      db.exec('COMMIT');
      return result;
    } finally {
      db.close();
    }
  }

  // Attempts are per revision. The failures column is a running total, so
  // summing it would count modern retries twice. Always honor the longest
  // deadline, even when a newer revision has a different outcome.
  function draftState(db: DatabaseSync, draft: string) {
    const row = db.prepare(`
      WITH history AS (
        SELECT revision, attempt, failures,
          json_extract(outcome, '$.status') AS state,
          json_extract(outcome, '$.retryAt') AS deadline
        FROM mastodon_v1 WHERE draft_hash = ?
      )
      SELECT MAX(revision) AS latest, MAX(deadline) AS deadline,
        MAX(state IN ('unknown', 'exhausted')) AS blocked,
        (SELECT failures FROM history ORDER BY revision DESC LIMIT 1) AS recorded,
        SUM(attempt) FILTER (
          WHERE state IN ('reconnect', 'unavailable', 'rate-limited')
          AND revision > COALESCE((
            SELECT MAX(revision) FROM history WHERE state IN ('completed', 'rejected')
          ), 0)
        ) AS streak
      FROM history
    `).get(draft)!;
    const revision = Number(row.latest);
    const failures = Number(row.streak);
    let retryAt = Number(row.deadline);
    // A newly associated older row can lengthen the latest retry wait. Save
    // that adjustment once under the claim lock so lookups cannot move it.
    if (!row.blocked && failures > Number(row.recorded) && failures < failureLimit) {
      retryAt = Math.max(retryAt, clock() + delay(failures));
      db.prepare(`
        UPDATE mastodon_v1 SET failures = ?, outcome = json_set(outcome, '$.retryAt', ?)
        WHERE draft_hash = ? AND revision = ?
      `).run(failures, retryAt, draft, revision);
    }
    return { revision, failures, retryAt, blocked: Boolean(row.blocked) || failures >= failureLimit };
  }

  // Only bind an old row after reproducing the exact original job hash. The
  // caller derives both hashes from the same validated identity, never raw SQL.
  function read(db: DatabaseSync, id: Identity) {
    const row = db.prepare('SELECT * FROM mastodon_v1 WHERE job = ?').get(id.job);
    if (!row) return { head: draftState(db, id.draft), previous: null };
    const attempt = Number(row.attempt);
    let outcome = JSON.parse(String(row.outcome)) as Stored;
    if (row.draft_hash === null) {
      const failed = ['reconnect', 'unavailable', 'rate-limited'].includes(outcome.status);
      const failures = failed ? attempt : 0;
      outcome = pace(outcome as Outcome, failures, clock());
      db.prepare(`
        UPDATE mastodon_v1 SET draft_hash = ?, revision = ?, failures = ?, outcome = ?
        WHERE job = ? AND draft_hash IS NULL
      `).run(id.draft, id.revision, failures, JSON.stringify(outcome), id.job);
    } else if (row.draft_hash !== id.draft || row.revision !== id.revision) {
      throw new Error('Delivery identity mismatch');
    }
    const head = draftState(db, id.draft);
    if (head.revision === id.revision && 'retryAt' in outcome) {
      outcome = head.failures >= failureLimit
        ? { status: 'exhausted', reason: outcome.status }
        : { ...outcome, retryAt: head.retryAt };
    }
    return { head, previous: { bodyHash: row.body_hash, receipt: { ...outcome, attempt } } };
  }

  return {
    lookup(id: Identity): Receipt | null {
      return transact(db => read(db, id).previous?.receipt ?? null);
    },

    claim(id: Identity, bodyHash: string, attempt: number):
      Receipt | { status: 'conflict' | 'legacy-hold' } | null {
      return transact(db => {
        const { previous, head } = read(db, id);
        if (previous && previous.bodyHash !== bodyHash) return { status: 'conflict' };
        if (id.revision < head.revision) return { status: 'conflict' };
        if (previous) {
          const saved = previous.receipt;
          if (attempt <= saved.attempt || !('retryAt' in saved) || clock() < saved.retryAt) return saved;
        }
        if (attempt !== (previous?.receipt.attempt ?? 0) + 1) return { status: 'conflict' };

        // An unmapped legacy job may belong to this draft. Do not assume it is
        // unrelated. Even a lower legacy revision can have an unresolved write.
        if (db.prepare('SELECT 1 FROM mastodon_v1 WHERE draft_hash IS NULL LIMIT 1').get()) {
          return { status: 'legacy-hold' };
        }
        if (head.blocked || clock() < head.retryAt) return { status: 'conflict' };

        // Claim and check the entire draft under the same BEGIN IMMEDIATE lock.
        // A new revision cannot clear a pending wait or a streak of failures.
        db.prepare(`
          INSERT INTO mastodon_v1(job, body_hash, attempt, outcome, draft_hash, revision, failures)
          VALUES (?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(job) DO UPDATE SET attempt = excluded.attempt, outcome = excluded.outcome,
            failures = excluded.failures
        `).run(id.job, bodyHash, attempt, JSON.stringify({ status: 'unknown' }),
          id.draft, id.revision, head.failures);
        return null;
      });
    },

    finish(job: string, attempt: number, outcome: Outcome): Receipt {
      return transact(db => {
        const row = db.prepare(`
          SELECT failures FROM mastodon_v1 WHERE job = ? AND attempt = ?
            AND json_extract(outcome, '$.status') = 'unknown'
        `).get(job, attempt);
        if (!row) throw new Error('Missing delivery claim');
        const failures = Number(row.failures) + 1;
        const saved = pace(outcome, failures, clock());
        const result = db.prepare(
          'UPDATE mastodon_v1 SET outcome = ?, failures = ? WHERE job = ? AND attempt = ?'
        ).run(JSON.stringify(saved), 'retryAt' in saved || saved.status === 'exhausted' ? failures : 0, job, attempt);
        if (result.changes !== 1) throw new Error('Missing delivery claim');
        return { ...saved, attempt };
      });
    },
  };
}
