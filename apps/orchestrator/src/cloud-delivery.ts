import { createHash } from 'node:crypto';
import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { PrismaService } from '@postral/nestjs-libraries/database/prisma/prisma.service';
import { EncryptionService } from '@postral/nestjs-libraries/services/encryption.service';
import { mastodonEnabled } from '@postral/helpers/commercial/delivery';
import { mastodonApi, remoteId, Transport } from '../../../packages/provider-delivery/mastodon';

type Claim = { job: string; account: string; token: string; token_digest: string; content: string };

// One committed claim before any network attempt. A kill, timeout or missing
// acknowledgement cannot turn into another POST on the next worker tick.
export async function deliverNext(
  db: PrismaService, unlock: (value: string) => Promise<string>, send: Transport
): Promise<boolean> {
  if (!mastodonEnabled()) return false;
  const [claim] = await db.$queryRaw<Claim[]>`SELECT * FROM postral.take_text()`;
  if (!claim) return false;
  const { job, account, content } = claim;
  const client = mastodonApi('live', account, send, Date.now);
  let result = 'rejected';
  let remote: string | null = null;
  // The OAuth callback can replace a grant with identical token bytes.
  // Remember the exact PostgreSQL row version only for this HTTP exchange.
  // A reconnect or any other concurrent channel edit wins over a late denial.
  const [binding] = await db.$queryRaw<{ channel: string; version: string }[]>`
    SELECT i.id AS channel, i.xmin::text || '/' || i.ctid::text AS version
    FROM postral.delivery d JOIN postral.dispatch x USING (org,post,revision)
    JOIN public."Integration" i ON (i."organizationId",i.id,i."internalId")=(d.org,x.channel,d.account)
    JOIN postral.mastodon_grant g ON (g.org,g.channel,g.account)=(d.org,i.id,d.account)
    WHERE d.job=${job}::uuid AND d.status='sending' AND d.instance=postral.instance_id()
      AND g.stored_hash=sha256(convert_to(i.token,'UTF8'))
      AND encode(g.token_hash,'hex')=${claim.token_digest}
      AND NOT i."refreshNeeded" AND NOT i.disabled AND i."deletedAt" IS NULL
      AND (i."tokenExpiration" IS NULL OR i."tokenExpiration">clock_timestamp() AT TIME ZONE 'UTC')`;
  if (!binding) {
    const [local] = await db.$queryRaw<{ current: boolean }[]>`
      SELECT instance=postral.instance_id() AS current FROM postral.delivery
      WHERE job=${job}::uuid AND status='sending'`;
    if (!local?.current) result = 'uncertain';
  }
  if (binding && remoteId(account) && content.trim() && Array.from(content).length <= 500) {
    const token = await unlock(claim.token).catch(() => '');
    if (token && createHash('sha256').update(token).digest('hex') === claim.token_digest && !/[\s\x00-\x1f]/.test(token) && mastodonEnabled()) {
      result = 'uncertain';
      try {
        const attempt = await client.publish(token, content, job, async () => {
          // The claim committed before the account GET. During that wait a
          // grant, owner, binding, plan or credential may have changed. Reuse
          // the same authorization checks without holding locks over HTTP.
          const [current] = await db.$queryRaw<{ allowed: boolean | null }[]>`
            SELECT e.external_account=d.account AND d.account=${account}
              AND e.token_digest=${claim.token_digest} AND e.instant=d.publish_at
              AND EXISTS (SELECT FROM public."Integration" i WHERE i.id=${binding.channel}
                AND i.xmin::text || '/' || i.ctid::text = ${binding.version})
              AND e.rev=d.revision AND d.publish_at<=clock_timestamp()
              AND d.publish_at>=clock_timestamp()-interval '15 minutes'
              AND NOT EXISTS (SELECT FROM postral.delivery_pause pause
                WHERE pause.account=d.account AND pause.resume_at>clock_timestamp())
              AND d.body_hash=sha256(convert_to(e.message,'UTF8'))
              AND d.body_hash=${createHash('sha256').update(content).digest()}::bytea AS allowed
            FROM postral.delivery d JOIN public."Post" p ON p.id=d.post
            LEFT JOIN LATERAL postral.checked_text(d.org,d.actor,d.post,
              to_char(d.revision,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) e ON true
            WHERE d.job=${job}::uuid AND d.status='sending' AND d.instance=postral.instance_id()
              AND d.sending_at>=clock_timestamp()-interval '10 minutes'
            FOR SHARE OF p,d`;
          // Lost or restored claims remain uncertain. Only a known-unsent
          // attempt on this database is eligible to return to draft.
          if (!current) throw new Error('Lost publication claim');
          return current.allowed === true && mastodonEnabled();
        });
        if (attempt.status === 'reconnect') {
          // Do not leave the customer with a connected-looking account after
          // an explicit refusal or account mismatch. Never record the bearer.
          await db.$executeRaw`
            UPDATE public."Integration" i SET "refreshNeeded"=true
            FROM postral.delivery d JOIN postral.dispatch x USING(org,post,revision)
            JOIN postral.mastodon_grant g ON (g.org,g.channel,g.account)=(d.org,x.channel,d.account)
            WHERE d.job=${job}::uuid AND d.status='sending' AND d.instance=postral.instance_id()
              AND i.id=${binding.channel} AND i.xmin::text || '/' || i.ctid::text = ${binding.version}
              AND (i."organizationId",i.id,i."internalId")=(d.org,x.channel,d.account)
              AND g.stored_hash=sha256(convert_to(i.token,'UTF8'))
              AND encode(g.token_hash,'hex')=${claim.token_digest}`;
        }
        if (attempt.status === 'rate-limited') {
          // Keep this attempt terminal. Delay only new claims on this account,
          // including claims by another process after a restart.
          const until = new Date(Math.min(253402300799000, attempt.retryAt));
          await db.$executeRaw`
            INSERT INTO postral.delivery_pause(account,resume_at)
            VALUES(${account},greatest(clock_timestamp()+interval '1 second',${until}::timestamptz))
            ON CONFLICT(account) DO UPDATE SET resume_at=greatest(postral.delivery_pause.resume_at,excluded.resume_at)`;
        }
        if (attempt.status === 'completed') {
          result = 'confirmed';
          remote = attempt.postId;
        } else if (attempt.status !== 'unknown') {
          // A rejected attempt is terminal. A new delivery requires new consent.
          result = 'rejected';
        }
      } catch {
        // Never log headers, bodies, errors from the provider, or user content.
      }
    }
  }
  const [write] = await db.$queryRaw<{ saved: boolean }[]>`
    SELECT postral.finish_text(${job}::uuid,${result},${remote}::text) AS saved`;
  if (!write?.saved) throw new Error('Delivery must be reconciled before further action');
  return true;
}

// Fetch a public snapshot separately. A metrics error cannot undo a receipt.
// Select the oldest observation and wait at least an hour before refreshing.
export async function refreshSnapshot(db: PrismaService, send: Transport): Promise<boolean> {
  if (!mastodonEnabled()) return false;
  const [row] = await db.$queryRaw<{job:string; account:string; remote:string}[]>`
    WITH candidate AS (SELECT d.job,d.account,d.remote_id AS remote FROM postral.delivery d
    JOIN postral.readable_delivery r USING(job)
    LEFT JOIN postral.delivery_snapshot s ON s.job=d.job
    WHERE postral.capacity(d.org,'scheduled')>0
      AND (s.job IS NULL OR s.observed_at<now()-interval '1 hour')
      AND (d.next_read IS NULL OR d.next_read<=clock_timestamp())
    ORDER BY d.next_read NULLS FIRST,d.finished_at LIMIT 1 FOR UPDATE OF d SKIP LOCKED)
    UPDATE postral.delivery d SET next_read=clock_timestamp()+interval '1 hour'
      FROM candidate WHERE candidate.job=d.job
      RETURNING d.job,d.account,d.remote_id AS remote`;
  if (!row || !remoteId(row.account) || !remoteId(row.remote)) return false;
  const data=await mastodonApi('live',row.account,send,Date.now).analytics(row.remote);
  if (data.status==='rate-limited' && data.retryAt<=8640000000000000) {
    await db.$executeRaw`
      UPDATE postral.delivery SET next_read=greatest(next_read,${new Date(data.retryAt)}::timestamptz)
      WHERE job=${row.job}::uuid`;
  }
  if (data.status!=='completed') return false;
  const counts=Object.fromEntries(data.metrics.map(metric=>[metric.label,Number(metric.data[0].total)]));
  return !!await db.$executeRaw`
    INSERT INTO postral.delivery_snapshot(job,observed_at,counts)
    SELECT job,${data.observedAt}::timestamptz,${JSON.stringify(counts)}::jsonb
      FROM postral.readable_delivery WHERE job=${row.job}::uuid
        AND account=${row.account} AND remote_id=${row.remote}
    ON CONFLICT(job) DO UPDATE SET observed_at=excluded.observed_at,counts=excluded.counts
      WHERE postral.delivery_snapshot.observed_at<excluded.observed_at`;
}

@Injectable()
export class CloudDelivery implements OnApplicationBootstrap, OnModuleDestroy {
  private timer?: ReturnType<typeof setTimeout>;
  private stopping = false;
  private running?: Promise<void>;
  private observation?: Promise<boolean>;
  private observeAfter = 0;
  private readonly logger = new Logger(CloudDelivery.name);
  constructor(private readonly db: PrismaService, private readonly encryption: EncryptionService) {}

  onApplicationBootstrap() {
    if (mastodonEnabled()) this.plan();
  }

  private plan(delay = 5000) {
    if (this.stopping) return;
    this.timer = setTimeout(() => {
      let next = 5000;
      this.running = this.tick().then(full => {
        if (full) next = 1000;
      }).catch(() => {
        this.logger.error('Cloud delivery check failed. Review pending operations.');
      }).finally(() => this.plan(next));
    }, delay);
    this.timer.unref();
  }

  private publishOne() {
    return deliverNext(this.db, token => this.encryption.decrypt(token), request => fetch(request));
  }

  private observeOne() {
    return refreshSnapshot(this.db, request => fetch(request));
  }

  private async tick() {
    // A worker may have exited after sending. Expiry changes the UI to
    // reconciliation required and never makes the request claimable again.
    await this.db.$executeRaw`
      UPDATE postral.delivery SET status='uncertain',finished_at=clock_timestamp()
      WHERE status='sending' AND sending_at<clock_timestamp()-interval '10 minutes'`;
    await this.db.$executeRaw`DELETE FROM postral.delivery_pause WHERE resume_at<=clock_timestamp()`;
    if (!this.stopping && !this.observation && Date.now() >= this.observeAfter) {
      this.observeAfter = Date.now() + 60000;
      this.observation = this.observeOne().catch(() => {
        this.logger.error('Cloud metrics refresh failed.');
        return false;
      }).finally(() => { this.observation = undefined; });
    }
    // Serialize publication and cap work per turn. A slow metrics request
    // neither consumes a publication slot nor starts a second observation.
    for (let sent=0; sent<10; sent++) {
      if (this.stopping || !await this.publishOne()) return false;
    }
    return true;
  }

  async onModuleDestroy() {
    this.stopping = true;
    clearTimeout(this.timer);
    await Promise.all([this.running, this.observation]);
  }
}
