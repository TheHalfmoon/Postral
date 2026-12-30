# Opt-in Mastodon delivery and status metrics

P10 has one isolated TypeScript implementation for a single public text post on `mastodon.social`. It uses a dedicated SQLite receipt file and a host-supplied approval decision. The native scheduler, desktop, server, MCP and local SDK do not invoke this package. Their existing delivery behavior is unchanged.

**Qualification is partial.** All evidence below uses synthetic data. Gate H still requires separately authorized sandbox checks for each adapter. No real account, authorization grant, provider quota, remote receipt or live metric has been verified.

## Run the offline workflow

Use the root checkout and its installed TypeScript dependency. The first command runs an end-to-end synthetic publication and reads its four status counters. The next two check the package and run every case.

```sh
rtk proxy node --experimental-strip-types --test --test-name-pattern="synthetic workflow" packages/provider-delivery/checks.ts
rtk proxy node node_modules/typescript/bin/tsc --project packages/provider-delivery
rtk proxy node --experimental-strip-types --test packages/provider-delivery/checks.ts
```

The [test fixture](../packages/provider-delivery/checks.ts) uses a reserved `.invalid` destination. Its HTTP transport sends only to an ephemeral listener bound to `127.0.0.1` with redirects disabled. Other responses come from memory. The tests block global fetch and clean up their temporary SQLite files. No environment configuration, credentials or provider service is needed.

The Windows suite uses Node 22.24.0 and TypeScript 5.5.4. It includes strict type checking and **14 offline tests**. Node emits its experimental SQLite warning. The checks cover these paths.

| Check | Observed result |
|---|---|
| HTTP and source comparison | The mock received an authenticated account check, one multipart POST and one anonymous GET. The receipt and the four metric series matched the inherited methods. |
| Scope and consent | Denial, invalid input and cross-brand access made no provider request. The 500-unit boundary passed and 501 failed. |
| Two connected accounts | Distinct synthetic tokens verified two accounts on the same brand and draft. Each had separate receipts and public metrics. A lost reply blocked only its account after restart. This checks functional isolation for PR-PERF-3304. Performance under load and live accounts remain unverified. |
| Credentials | A missing token, mismatched account and redirected account lookup produced no POST. |
| Retry | A rate limit survived reopening. Later explicit attempts reused the key after the delay and after a 401. A new revision changed the key. |
| Retry budget | An injected clock confirmed waits of 5, 10, 20 and 40 seconds across edits and restarts. The fifth consecutive failure blocked further sends. |
| Concurrent calls | A second client observed the first claim in SQLite. An edit during the pending request was refused. The transport saw one POST. |
| Interrupted process | A child exited after synthetic acceptance. A fresh client returned an unknown receipt, refused revisions 2 and 37, and made zero requests. |
| Revision order | An older retry and an unpublished earlier revision both failed. A separate draft and another brand could still publish. |
| Ledger upgrade | An unscoped row blocked sends. Restoring the original IDs exposed an unresolved revision even behind a later completed one. An old-style insert failed. |
| Historical deadlines | A one-hour rate limit survived a newer reconnect response in either association order. The mock saw no request at five seconds or one millisecond before expiry. |
| Historical attempts | Two failures on each of two revisions required a 40-second wait. Five total failures across two revisions blocked another send after restart. |
| Uncertain responses | A network error, redirect, delayed response, malformed data, oversized body and server error blocked resending. A 422 stayed rejected. |
| Public metrics | Mismatched status, wrong author, private visibility and malformed counters failed. Missing counters were omitted and zero stayed zero. |

## Integrate from trusted TypeScript

Import [`createMastodonClient`](../packages/provider-delivery/index.ts) from source in an owner-controlled Node process. Node 22.18 or newer is required. A CLI or SDK host owns identity, permissions, approval freshness and storage. Keep mode, transport, account binding, credential access and file paths outside untrusted input.

1. Bind one brand ID and one numeric Mastodon account ID as strings. Use an absolute `ledger` path in a private, persistent local directory. Share one dedicated file across all workers for that installation. Keep its backups private.
2. Select `mode: 'mock'` with an injected `transport(request)` and synthetic data for development. The mock may supply a clock in epoch milliseconds. Only explicit `mode: 'live'` uses built-in fetch. It accepts no transport or clock override and targets only `https://mastodon.social`. It can create a real public post.
3. Provide `approve(request)` for each operation. Only the boolean `true` permits network access. Bind approval to the frozen version 1 request, including operation, provider, destination, brand, account, draft ID and revision. Publication also carries message, visibility and attempt. Analytics carries the locally recorded remote post ID. Check current owner authorization and the exact draft immediately before approving. Decline on stale revisions or revoked access.
4. For publication supply `accessToken()` from a trusted credential store. A grant must allow the account lookup and writing statuses. The inherited adapter requests `profile`, `write:statuses` and `write:media` during its own OAuth flow. This package performs no OAuth or renewal and uploads no media. Keep tokens out of command arguments, logs, receipts and request payloads.

This example uses an already configured **mock** client.

```ts
const revision = { brand: 'studio', account: '123', draftId: 'draft-1', revision: 1 };
const result = await client.publish({
  ...revision, message: 'Hello مرحبا 🌻', visibility: 'public', attempt: 1,
});
const saved = client.receipt(revision); // Local lookup only.
if (result.status === 'completed') {
  const snapshot = await client.analytics(revision); // Separate approval.
}
```

The publication validator requires nonblank text of at most 500 UTF-16 units, matching the [composer count](../libraries/helpers/src/utils/count.length.ts). It rejects malformed Unicode, NUL, extra fields, media, scheduling and nonpublic visibility. It sends the account token to `GET /api/v1/accounts/verify_credentials` before releasing the draft. Each live request has a 15-second timeout, no redirect following and a 256 KiB response limit.

## Delivery and recovery

One SQLite transaction checks the entire draft and records an unknown outcome before contacting the provider. A draft hash binds provider, mode, origin, brand, account and draft ID. The idempotency key also includes the revision. A separate message digest rejects changed content under that identity. The ledger retains hashes, revision numbers, attempts, failure counts, outcomes and successful remote IDs and URLs. It stores neither token nor draft text. Database exceptions before a claim stop delivery.

After a claim, publication cannot move backward to an earlier revision. Older receipts remain available through `receipt()`. An in-flight or uncertain write at **any** revision blocks the whole draft. Once the outcome is certain, a newly approved higher revision can create another public status. This does not edit the previous remote post.

| Outcome | Caller action |
|---|---|
| `completed` | Use the stored `postId` and `releaseURL`. Repeating the latest request returns the receipt. |
| `invalid`, `denied`, `conflict` | Check scope, approval, revision order, attempt and any pending hold on another revision. These results create no provider request. |
| `legacy-hold` | Restore missing draft associations as described below. No provider request was sent. |
| `rate-limited` | Wait until `retryAt` in epoch milliseconds. The adapter honors a later provider deadline from Retry-After or X-RateLimit-Reset, with a 60-second fallback. Hosts must coordinate account-wide quotas and read throttling. |
| `reconnect`, `unavailable` | Restore the grant or resolve the account lookup failure. Wait until the publication receipt's `retryAt` before a newly approved attempt. |
| `exhausted` | Stop delivery and investigate `reason` with the owner. Five consecutive temporary failures block this draft across revisions. |
| `rejected` | Review the HTTP code. This revision stays blocked. |
| `unknown` | Reconcile with the owner and provider. The ledger blocks every revision of this draft, even after restart. There is no automatic reconciliation or reset. |

Start each revision with attempt 1. A temporary failure permits only the next consecutive attempt on that revision after the deadline. Minimum waits are 5, 10, 20 and 40 seconds from completion of each failed attempt. A later provider deadline takes precedence. A new revision shares the wait and consecutive failure count. A completed or definitively rejected status ends the streak. There is no background retry or automatic reset after exhaustion.

## Upgrade an older receipt file

Stop old workers and back up the private ledger before upgrading. Legacy rows contain a hash that includes the revision. The client cannot infer their draft IDs from those hashes. It adds the new fields transactionally and blocks new sends throughout the file while any row is unassociated. An old client cannot insert a claim without the new fields.

For each previous publication, use the original mode, brand and account and call `client.receipt({ brand, account, draftId, revision })` with the original identifiers from the host. Matching the exact historical job hash records the draft association locally. No token or network access is required. Unknown outcomes stay blocked on the associated draft even if a later revision succeeded.

Legacy rows lack request timestamps. The client uses revision order to count temporary failures since the highest completed or rejected revision. It sums the attempt numbers on those failed revisions. Associating an older row can extend the minimum wait from the time the additional failures become known. Five failures exhaust the draft budget. The longest outstanding deadline across **all** revisions remains binding regardless of association order or a later result. If the host used revisions out of sequence, reconcile the history with the owner before resuming.

If identifiers are missing, keep delivery paused and reconcile with the owner. Never delete, replace or roll back the ledger or change identifiers to work around a hold. Doing so can defeat duplicate prevention.

## Comparison and remaining gaps

The [reference harness](../packages/provider-delivery/reference.ts) extracts and executes five methods from the [inherited Mastodon provider](../libraries/nestjs-libraries/src/integrations/social/mastodon.provider.ts) with synthetic time, ID generation and transport. It compares the text-only pending and ready path, final POST fields, bearer header, receipt, anonymous status read and metric series. Multipart boundaries and idempotency values vary by design. The inherited adapter generates a per-run suffix. This client uses a deterministic key and adds account verification, stricter response validation and durable claims.

Analytics accepts only a completed local revision. It requires matching public status and author IDs, then returns available Favorites, Boosts, Replies and Quotes as cumulative snapshots. Use `aggregation: 'latest'` and the UTC `observedAt` timestamp. The inherited method uses its local calendar date. The inherited zero percentage-change field is a placeholder. There is no historical series, channel analytics or calculated growth rate.

The pre-existing TypeScript provider remains in place. Custom instances, media, threads, replies, scheduling, remote reconciliation, native queue integration, other providers and live authorization remain outside this implementation.
