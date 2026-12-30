# P22 independent review of representative reliability tests

**Recommend VERIFIED for 14 of the 19 representative cases in [mandate §33](../../docs/master-plan-v1/mandate.txt#L1746).** Keep five cases open and the aggregate PR-PERF-3300 partial. Separately, the native scheduling evidence supports PR-REL-1905 and PR-REL-1906 within the scope below.

This review compares assertions with recorded outcomes at revision `e5ccbe2d7513bcf6ed3b1e5a85a12391e7affcb7`. No load test or provider operation was rerun. VERIFIED here means a representative synthetic test exercised the named behavior and checked its outcome. It confers no live-provider, endurance, product-wide parity or release approval. The P20 work order and gate E require separate decisions.

## Evidence key

- **Load** links the [CLI fixture](../../tools/reliability.py) to its [Windows run](../P20/reliability.json). The v2 CLI SHA-256 was `b25171bf643af27bdfe24616a21549a02f3294af91e6915e23d269eec3ecfd04`. The run lasted 68.815 seconds. Large fixtures were seeded with SQL. The owner CLI handled operations, snapshots and recovery.
- **Native** covers [flows](../../native/tests/flows.rs), [subprocess recovery](../../native/tests/recovery.rs) and [restore interruption](../../native/src/lib.rs). The [run record](../P07/continuation.json) lists 18 flow tests, three recovery tests and three library tests passing.
- **Provider** links [Mastodon tests](../../packages/provider-delivery/checks.ts) to [13 passing offline cases](../P17/provider-delivery.json). Test numbers below refer to that run. All identities and responses were synthetic.
- **SDK** links [local client checks](../../packages/local-sdk/checks.ts) to [six passing cases](../P17/local-sdk.json).

## Representative cases supported

| PR-PERF ID | Behavior | Observed evidence and limit |
|---|---|---|
| 3301 | 10,000 content records | Load checked each draft's ID, brand, account, text, unset time, state and revision. The pre-backup and restored counts both include 10,000 drafts. |
| 3302 | 100,000 scheduled jobs | Load checked every future row across scoped snapshots and observed zero early completions. This covers stored queue size. Only one contested job completed. |
| 3303 | Multiple brands | Load matched seven complete snapshots, rejected six cross-brand history reads, six edits and one mixed-brand batch. The expected sets exclude partial batch writes. |
| 3305 | Concurrent scheduling | Three CLI contenders shared an approved revision. One schedule succeeded and two conflicted. Load checked the winner and event sequence. Native also raced two bulk schedules. |
| 3306 | Concurrent editing | One edit won and two conflicted. Approval and subsequent scheduling preserved the winning text. Native also raced two edits. |
| 3307 | Provider delays | Provider 6 held a POST response pending while a second client read the durable unknown, replayed the request and attempted an edit. Releasing the response yielded one send. No latency benchmark or timeout duration was measured. |
| 3308 | Network interruption | Provider 12 injected a thrown transport error during the POST. Reopening and attempting another send preserved unknown and the write count stayed one. This is a transport simulation. |
| 3310 | Application restart | Native killed a child after a committed claim. Reopening at lease expiry yielded uncertain and no claim. Load observed zero additional completions in a fresh CLI invocation. |
| 3312 | Expired authorization | Provider 4 and 5 injected HTTP 401 during publication and account verification. The client required reconnection and enforced a retry deadline. This represents rejection of an expired grant at the HTTP boundary. OAuth expiry and refresh were outside the fixture. |
| 3314 | Disk pressure | Native capped SQLite page count. A 50-item batch failed, reopening preserved prior counts, and relaxing the cap allowed all 50 writes. The host volume remained unaffected. |
| 3316 | Backup restoration | Load compared all original rows by key and value with the backup and the expected restored data. Restore fenced 100,001 pending rows, retained the earlier uncertain row, added matching audit events, rejected overwrite and produced zero completions. |
| 3317 | Duplicate job delivery | Two competing ticks returned zero and one completion, followed by zero on restart. Load matched the single simulated receipt to brand, post, revision and attempt. Provider 6 independently checked one synthetic POST. |
| 3318 | Ambiguous publication outcomes | Provider 7 exited after synthetic acceptance and before returning a receipt. Restart preserved unknown and blocked a retry plus revisions 2 and 37 with zero further calls. Provider 12 covers malformed and indeterminate responses. |
| 3319 | Time-zone transitions | Native exercised New York gaps and overlaps, competing offset choices, restart, restore and the 30-minute Lord Howe overlap. SDK 3 and 4 checked returned metadata and rejected invalid times across CLI invocations. |

## Cases still open

| PR-PERF ID | Disposition | Missing observation |
|---|---|---|
| 3300 | PARTIAL | [Earlier percentiles](../P20/bench.json) and the [130.23-second soak](../P20/short-soak.json) use a different binary. The current load is a short functional run. Full §32 budget comparison and endurance qualification remain open. |
| 3304 | Insufficient | Local target labels, staged account metadata and a wrong-account denial do not exercise two successfully bound provider accounts. Verify independent sends, receipts and reads for two synthetic account bindings. |
| 3309 | PARTIAL | The database tests induce statement and commit errors. The worker dies after commit, and the restore child exits after the copy. Interrupt an active database operation and inspect surviving content and audit on reopen. |
| 3311 | Insufficient | Injected late rows and expired leases exercise clock logic. No suspension and resume of the executing worker was demonstrated. |
| 3313 | PARTIAL | The [media fixture](../../tools/test-agents.mjs) and [record](../P17/release.txt) cover malformed input and no partials. [The code](../../native/src/media.rs) probes before conversion. Demonstrate a probe success followed by converter failure, intact source and no partial output. |
| 3315 | PARTIAL | Duplicate legacy receipts force transactional rollback. The interrupted restore exits before migration starts. Interrupt an in-progress schema upgrade and verify the prior database and a successful retry. |

## Native scheduling

**PR-REL-1905 and PR-REL-1906 qualify for VERIFIED for one-time native SQLite scheduling through the owner CLI and local SDK.** Native checks Riyadh against UTC, preserves zone, wall time and selected offset across restart, and clears stale metadata on UTC reschedule. The New York overlap requires an explicit valid offset. The SDK confirms the two choices differ by 3,600 seconds. Native checks both Lord Howe offsets yield instants 1,800 seconds apart. An invalid gap rolls back the batch and audit. The winning schedule cannot be claimed one second early and is claimable at the chosen instant. These records do not establish recurring scheduling, desktop equivalence or live publication.
