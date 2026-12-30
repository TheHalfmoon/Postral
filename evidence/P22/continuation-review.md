# P22 independent continuation review

Static assessment of the working tree based on commit `87e93bdccd57f9076ed6bec852557a92f9d0b9b7`. The observations below apply to the file versions listed at the end. No build, test, network request, account access or live operation was performed in this review.

## Findings requiring follow-up

1. **High. Completion can report success before confirming commit.** In `native/src/lib.rs`, `finish_claim` consumes the first row of an autocommit `UPDATE ... RETURNING`. SQLite can still fail when the statement finishes. The existing trigger test raises an error during insertion and misses this later failure. Observe an explicit transaction commit before reporting success, including when persisting the uncertain outcome. Test a deferred commit failure and check the durable state after reopening.
2. **High for delivery. A new revision bypasses an unresolved write.** In `packages/provider-delivery/index.ts`, the job includes the revision. In `ledger.ts`, the claim checks only that job. The same draft can therefore be submitted again under another revision while the first is in flight or unknown. This requires a new approval but the API has no separate reconciliation check. Enforce an atomic hold across revisions for the same provider, mode, brand, account and draft. Check concurrent revisions and retry after process exit. Same-revision replay tests alone cannot establish this guarantee.
3. **Medium. Retry pacing is incomplete.** The ledger checks a deadline for 429 responses. A sequence of newly approved attempts after reconnect or unavailable has no delay or ceiling. No automatic retry loop is present. Define and test the bounded backoff required by the plan before allowing a worker to drive this path.
4. **Medium. Schema validation establishes object presence only.** In `check_schema`, trigger and index names can match while definitions differ. A stale same-name update trigger can omit an attempt, and a nonunique index can have the expected name. Check the required definitions or their behavior before accepting the profile. The missing-trigger test covers absence only.

## Evidence boundaries

The native tests include competing fold choices, a half-hour overlap, rejected gaps, rollback, receipt uniqueness, legacy snapshots and restore fencing. The reviewed flow suite tests cancellation before and after claim separately. It does not race cancellation against claim or explicitly assert both UTC upper boundary cases. The legacy fixture directly inserts terminal rows, so it cannot establish how a full historical sequence of claimed and simulated events is linked on upgrade. Migration 002 links only the matching current event. Document that limitation. Update the owner command contract with the local input and optional returned metadata.

The provider tests compare selected extracted methods using synthetic responses. They cover replay of the same revision, process exit, account checks and a loopback text and metrics comparison. These checks cannot establish live receipt behavior, all-adapter parity, integrated dispatch or equivalence with the imported service stack.

## Gate decision

- **Local engineering** may continue in isolation. Keep P06, P08, P07 and P10 partial pending remediation, deterministic regressions and their own acceptance records. Respect the P06 → P08 → P07 order.
- **Release and live delivery remain unapproved.** P22 stays open pending review of the repaired revision and independent evidence for its prerequisites. Matched baseline behavior, approved provider checks, clean-host installation and upgrade, and the required release checks remain separate decisions.

## Reviewed Git blob IDs

| File | Git blob |
|---|---|
| native/src/lib.rs | 4e8463bd699ae5d6b51590dba395dc90f514a36c |
| native/migrations/002.sql | 230da67c2354589f1cf84b87b5d773ff0bb8555e |
| native/tests/flows.rs | 88b7a9b9ed9b49b398a1e158e58c718b713fb980 |
| packages/provider-delivery/index.ts | b60cc90a1c3a63608b3538617bcab676e71de04d |
| packages/provider-delivery/ledger.ts | 6eb5b2b4332f8d58d5f05dc2b0f69318485f3282 |
| packages/provider-delivery/mastodon.ts | 0ee4034ea1750db9021c3831bce604d0197145b8 |
| packages/provider-delivery/checks.ts | a4fa089310d2f401aed1c9de450428ec9cc64275 |
| docs/master-plan-v1/continuation.md | 50fcfab8b61af64cd29572e0f68afcc884f57553 |
