# P22 second recheck of reliability evidence and draft editing

**Decision. The new records support VERIFIED for PR-PERF-3304, 3309, 3311, 3313 and 3315 within the representative synthetic testing scope of §33.** This updates five decisions from the [first reliability review](reliability-review.md). Together the reviews support all 19 representative scenarios. Physical machine suspension was not exercised. Aggregate performance and endurance (3300), provider qualification, P02b, P05 and release acceptance remain separate.

I compared the changed tests and implementation with their recorded outputs. I did not build, rerun the fixtures, access an account or contact any provider. The file versions below identify the working copies used for the review.

## Reliability cases

| ID | Proof and limits |
|---|---|
| 3304 | [Provider test 3](../../packages/provider-delivery/checks.ts) uses two distinct synthetic account grants against the same brand, draft and SQLite ledger. Both account checks and both initial sends succeed. The test asserts four distinct idempotency keys across two revisions, rejects cross-account reads and verifies three public metric snapshots with no authorization header. After simulated acceptance and a lost response for one account, reopening holds its later revision while the other account completes. The [run](../P17/provider-delivery.json) records 14 passed, zero failures or skips. This extends the earlier 13-case suite and shifts subsequent test numbers by one. No live account or OAuth proof is implied. |
| 3309 | The [interruption fixture](../../tools/interruption.py) kills the owner CLI during a 120-draft transaction after observing WAL writes. The [record](../P20/interruption.json) shows 240 complete frames and zero commit frames. The CLI returned no success output. Reopening recovered schema v2 and the original 121 posts, revisions and audit events. Retrying produced 241 of each. The test checks each retried post, revision and audit event, then verifies zero execution and unchanged data on tick. |
| 3311 | The [worker fixture](../../native/tests/flows.rs) pauses the thread after a claim, keeps its connection open and advances the scheduler clock by 24 hours before allowing it to finish. The expired completion fails. After resumption there is one uncertain job, one missed, one still scheduled and zero simulations. At the later due time only one simulation completes and no additional job can be claimed. The [run](../P20/suspend.json) names the passing test and records 25 Rust tests passed plus successful formatting and Clippy. This is a virtual suspension case only. |
| 3313 | The standalone [Linux image worker](../../native/media/main.rs) decodes, scales and encodes before writing a private temporary file. The [fixture](../../native/media/test.py) reuses a valid PNG with a ten-byte file-size limit. It requires a write failure, exit 1, no success output, no destination and no remaining temporary file. The [record](../P09/native-media.md) also covers two checksum-valid inputs that fail libpng decoding. This covers conversion failure on the separate Linux worker. Windows, the parent FFmpeg route and integrated publishing are outside this result. |
| 3315 | The [same CLI fixture](../../tools/interruption.py) interrupts the v1 upgrade during audit backfill. The [record](../P20/interruption.json) shows 276 complete WAL frames with zero commit frames. The test compares the recovered application ID, version, schema and every saved row with their pre-upgrade values. Retry reaches v2 with 120 linked attempts, one preserved future schedule, no invented local fields and unchanged counts. |

The two interruption tests widen the window with temporary fixture triggers and a scratch table in the disposable database. They check WAL header fields and frame commit markers, then verify recovery through the real CLI and direct row comparisons. Both use the same CLI digest as the [load record](../P20/reliability.json). These are process interruptions with an intact filesystem. Physical power loss, filesystem damage and machine sleep need separate evidence.

## Prisma draft guard

**The database change is supported for an opt-in, existing single-entry draft. The workflow race identified during this recheck is resolved for guarded edits.** The [identity transform](../../tools/identity_transform.py) adds the version to the DTO and forwards it only through the guarded branch of the save protocol. The [repository overlay](../../tools/draft-guard.txt) places organization, post, channel, group, timestamp, state, deletion and root checks on the update itself. It requires one changed row, advances the timestamp by at least one millisecond and checks channel ownership and absence of active replies before committing. Tag removal and replacement use the same transaction. The guarded path does not upsert missing IDs or sweep other posts in a group.

The [paired harness](../../tools/pg-roundtrip.cjs) and [result](../P05/roundtrip.json) support these findings.

- Both legacy paths allowed the second write. With the version declared, the imported service still accepted it and the candidate returned 409, preserving the first editor's text.
- With a fixed group and a future starting timestamp, two competing guarded saves produced one success and one conflict. The winner's version advanced exactly one millisecond. A forced tag-insert failure rolled back the draft update and prior tag removal. Same-name tags in distinct organizations selected only the local tag.
- Missing, deleted and foreign IDs returned 404 in the tested service or repository paths. Wrong groups, channels, threads and published posts returned 409. Malformed requests returned 400. These tests invoke selected methods with prepared inputs. They do not exercise HTTP validation, client adoption or end-to-end authorization.

**Workflow interaction resolved.** The earlier service called workflow maintenance after a guarded save. It could then terminate a more recent schedule before checking the draft state. The revised [service](../../libraries/nestjs-libraries/src/database/prisma/posts/posts.service.ts) and replay transform skip that call whenever the version is present. The harness counts entry into the maintenance method itself. The [updated result](../P05/roundtrip.json) records two entries for the imported pair, zero for the adapted pair and zero across all guarded cases. This verifies the guarded branch even with an empty workflow list. The [guide](../../docs/pg-roundtrip.md) describes the remaining boundaries. Legacy writes can still overwrite edits, and automation subscriptions and comment maintenance remain outside the transaction.

## Reviewed Git blobs

| File | Blob |
|---|---|
| tools/interruption.py | 56d5b688350364b33fe65abc05549e86ea2e054e |
| evidence/P20/interruption.json | 36129f2db3304d17c08d4f81f800afc6ba4a943f |
| packages/provider-delivery/checks.ts | 7fa6654e16b9c85b87ac8b8b49bfce09fd11c765 |
| evidence/P17/provider-delivery.json | c2c31047c05d92e8685a08e791cab86207f91fa1 |
| native/media/test.py | 372fefe1a42f5bf54ce5c9b788899ba274a5bfbf |
| evidence/P09/native-media.md | 5baa8dbf163cecc928403675f8b440cf825aeb43 |
| tools/identity_transform.py | 4c7e20f9537546dbcc704e839bd0edc42fcf384e |
| tools/draft-guard.txt | c6718260d23a9e0e9cb647ca3139ff13bc6f8c81 |
| tools/pg-roundtrip.cjs | c1bf949c389df946098967d6e784d453e27ad7f5 |
| evidence/P05/roundtrip.json | 0a12ff7ecc025d3a5e4231b35d6115ae1ec3db3d |
| docs/pg-roundtrip.md | c7c676fa6361ef5aa12549f15c62c0e266df09f5 |
| native/tests/flows.rs | 52d38f25b38c8ea2f51fd32c11a6597fe4d33ffe |
| evidence/P20/suspend.json | f54536b053b53d00e2dce57ae6825f1be656d10e |
