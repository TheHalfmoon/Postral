# RC3 execution review

Baseline [1d0d9635](https://github.com/TheHalfmoon/Postral/commit/1d0d9635edfde2596e9375af180f8bb37c9bbac4). This internal review extends the [existing plan](Plan.md). No external endorsement.

## How to use the records

[Tested changes](rc3-evidence.md) · [Execution queue](execution.jsonl) · [Runtime classifications](classifications.json) · [Gate owners](rc2-review.md) · [Founder participation](founder-actions.md)

Run `python -B commercial/execution.py --check` after generating both registers. Inspect an ID with `python -B commercial/execution.py --id PR-FUNC-1609`. The [generator](../../commercial/execution.py) emits one JSON object per requirement, ordered by dependency layer, work order and ID. Layer zero has no prerequisites. A layer allows parallel inspection and does not imply admission of its dependencies. Work orders in the two registries are separate. Never add their counts. Filter by decision to see open, partial, external and completed records. A null verification link means no evidence was admitted. A link to a directory points to existing evidence to review, never a passing test result. Candidate paths and acceptance-driven change descriptions are triage, not proof of implemented code.

## Findings

- The original 39 acceptances include broader requirements than the 51 strict cases. The P05 loop in [milestones](../../tools/milestones.py) reapplied partial status after assessment. Preserve an explicit verified decision and keep external grants separate. Neither feature coverage nor a changed counter proves the rest of a workflow.
- Commercial verification at 96 reflects narrow contracts. Several documentation topics inherit generic tests. For example DOC-dcbd68581f7d needs a real webhook flow in addition to its registered composer checks. Preserve the existing terms and require both. Avoid sharing evidence on the strength of a topic name.
- Six customer journeys require actual account consent, provider confirmation or merchant statements. The 18 verified gates cannot substitute for the ten remaining internal gates or four external gates. Zero live qualifications reflects the absence of authorized receipts and provider account evidence. Keep live delivery disabled.
- The Cloud workflow and acquired provider workers exercise separate paths. The critical integration gap is following a specific authorized revision across both. Queue recovery and an adapter receipt tested separately cannot establish that chain.

## Independent comparison decisions

An independent readiness reviewer inspected the [paired observations](../../evidence/P05/paired.json), [driver](../../commercial/stack/paired.py), [client checks](../../commercial/stack/developer_pair.py) and [comparison](../../commercial/stack/compare.py). The [baseline rerun](https://github.com/TheHalfmoon/Postral/actions/runs/53176071786) reproduced 51 strict cases, eight supporting probes and three recorded differences.

| ID | Decision and scope |
| --- | --- |
| PR-FUNC-1609 | Reference defect. Two HTTP 500 responses prevent a visual match. Postral must continue to return 200 with decoded media, intact link, Arabic direction and both texts. The failure's precise cause is unproven. |
| PR-FUNC-1627 | Verified intentional improvement for the send route. Only 202 succeeds. A 503 or interrupted response returns false. |
| SRC-467fddd76c | Verified intentional improvement for the same acknowledgement correction after changing a persisted sink. The subsequent loopback 307 test also confirms that the second destination receives nothing on Postral. These two records describe a single underlying fix. |
| PR-FUNC-1630 | Reference defect. Graph compilation and Temporal service resolution prevented operator CLI boot. The customer CLI is a separate executable. The candidate's successful help, configuration and refusal checks do not establish equivalence. |

Only VERIFIED_EQUIVALENT contributes to the strict count. A repaired reference defect is reported separately. Product-name substitutions within broader tests do not independently qualify a whole comparison as an identity difference.

## Gate work still required

| Gate | Independent engineering and verification | External decision or evidence |
| --- | --- | --- |
| CG01 | Compare retained trees, missing packages, authorship and distribution inventory. | Obtain absent source and grants from rights holders. |
| CG07 | Reconcile ordered events, invoices, cancellations and refunds against a second statement. | Authorize the merchant test account and statement. |
| CG10 | Test connection, cancellation, revocation and reconnect per adapter. | Provide scoped sandbox grants. |
| CG14 | Trace approvals, dispatch, receipts and metrics through one customer flow. | Confirm actual remote objects. |
| CG22 | Compare approved revisions across clients, reject revoked calls and repeat after restart. | Device and third-party host access where required. |
| CG26 | Measure availability and retained state during load, interruption and recovery. | Independent always-on host and failure domain. |
| CG27 | Audit shared tenancy, purge, exports, notices and backup expiry. | Approve applicable policy and rights. |
| CG28 | Reconcile resource samples with scenario budgets. | Obtain current infrastructure and provider quotes. |
| CG29 | Time private escalation, operator action and closure. | Designate support owners and staffed channels. |
| CG31 | Rebuild the offered source against the distributed revision. | Confirm grants and exact authorized distribution. |
