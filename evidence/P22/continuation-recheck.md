# P22 independent recheck of scheduling and delivery

**Outcome. All four findings in [the initial review](continuation-review.md) are resolved for the reviewed local engineering scope.** This review closes those findings only. P22, live delivery and release qualification remain open.

I inspected the working source, migration, regression cases, [native run record](../P07/continuation.json) and [provider test summary](../../docs/provider-delivery.md). This was a static recheck. I did not rerun builds or tests, access accounts or contact a provider. The native record lists both regressions failing before repair and passing afterward among 18 passing flow tests. The provider summary reports 13 passing synthetic tests.

## Findings

| Finding | Decision | Basis |
|---|---|---|
| 1. Completion reported before commit | Closed | `finish_claim` starts an immediate transaction and propagates commit failure before reporting completion. Late and clock-regressed outcomes commit as uncertain. The deferred foreign key fixture asserts a failed finish, a closed transaction, a still-claimed post and no simulation receipt. It then exercises expiry. |
| 2. Unresolved delivery bypassed by changing revisions | Closed | The ledger checks the whole draft and persists a claim under the same immediate write lock. Unknown outcomes hold all revisions for the same provider, mode, origin, brand, account and draft. Tests cover an in-flight edit, an abrupt process exit, earlier and later revisions, unrelated drafts and a legacy unknown behind a newer success. Unassociated legacy rows prevent new sends until mapped. |
| 3. Temporary retries lacked limits | Closed after a second repair | Temporary publication failures now incur minimum waits of 5, 10, 20 and 40 seconds. The fifth failure exhausts the draft. A later provider deadline remains binding. New approvals, edits and reopening cannot clear the hold in a shared ledger. The migration case below was checked separately. |
| 4. Same-name schema replacements passed verification | Closed | The required trigger and index SQL is compared with a fresh database built from the versioned migrations, normalizing CRLF. Tests replace the update trigger, account index and simulation index while preserving their names. Verification and reopen both reject those versions. This check covers the named objects only. |

## Additional upgrade regression

The first retry repair read only the newest revision's deadline. A legacy one-hour rate limit could be lost behind a newer five-second reconnect wait. The revised `draftState` takes the maximum deadline across the draft and sums attempts for temporary failures since the highest completed or rejected revision. The query runs inside the same transaction as the claim.

Both association orders are exercised. The mock must see zero requests at five seconds and one millisecond before the hour, then exactly one at expiry. The following failure receives a 20-second minimum. Separate fixtures check four prior failures with a 40-second wait and five prior failures with no further send after restart. The upgrade guide now explains that legacy timestamps are unavailable and that revision order is an assumption.

## Remaining constraints

- Every writer must use the same persistent receipt file and stable identifiers. Stop old workers before upgrade. Missing mappings, out-of-order legacy histories and uncertain external writes require owner reconciliation. Account-wide quota coordination remains a host responsibility.
- The deferred commit test uses an in-memory database. A separate test covers reopening after a successful receipt. The reviewed flow suite still lacks a simultaneous cancel-versus-claim race and explicit tests on both sides of the UTC upper limit. The owner API and scheduling guide now describe the local-time input, returned metadata and limits on historical attempt linkage.
- Native delivery remains a simulation. The isolated TypeScript package exercises one Mastodon text workflow through synthetic fixtures. A live receipt, full provider coverage, integrated dispatch, baseline equivalence and clean-host release checks require their own evidence.

## Reviewed versions

The native files match commit `defe98235efe35cf78e7698cd60cb8a2075cc099`. These Git blob IDs also identify the provider files reviewed before integration.

| File | Git blob |
|---|---|
| native/src/lib.rs | 4305553d6b9d441419c409dc52fb9c30f7094e1c |
| native/migrations/002.sql | 230da67c2354589f1cf84b87b5d773ff0bb8555e |
| native/tests/flows.rs | 4afa113a3ba542969203c3e6d6b99429b1529145 |
| packages/provider-delivery/index.ts | 152834e1be07641ea9779734d935576e5ad825b1 |
| packages/provider-delivery/ledger.ts | b295791f1092d536eec28a5f9294236e3c0a7993 |
| packages/provider-delivery/mastodon.ts | 0ee4034ea1750db9021c3831bce604d0197145b8 |
| packages/provider-delivery/checks.ts | cfd3b005b4824dc47fdc376f2e9e14f1338adb8a |
| packages/provider-delivery/crash-fixture.ts | 7c58e5d0cd9890813c5c54b0fe0738e6d4947aa8 |
| docs/provider-delivery.md | 74316ed5090d9670e9ce3a6ee90be20127c4a853 |
