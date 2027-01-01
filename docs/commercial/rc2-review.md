# RC2 implementation readiness review

Hold public release. Independent EGM implementation review of [0566ca68](https://github.com/TheHalfmoon/Postral/commit/0566ca68) against [RC1 execution](rc1-execution.md) lines 28–42 and 50–62. The assessment concerns the existing plan, with no external endorsement. Static review alone confers no credit.

## Nine independently reviewed cases

The [driver](../../commercial/stack/paired.py) and [comparison](../../commercial/stack/compare.py) cover these [registered clauses](../master-plan-v1/register.json). [Both installations and comparison](https://github.com/TheHalfmoon/Postral/actions/runs/53168721504) passed on the first expansion. Retain the [observations](../../evidence/P05/paired.json) separately from broader user workflows.

| Case | Evidence boundary |
| --- | --- |
| SRC-3f601d3fb9 | Registration, activation replay, blocked then successful login and encoded synthetic callback. Device sign-in remains open. |
| SRC-7f8335d868 | Create, reject duplicate, edit, reload after restart and remove a local client. |
| SRC-5b16120d95 | Deny and approve consent, exchange code, check identity and require 401 after revocation. |
| SRC-4632256eae | List, revoke and reread the grant. The other account sees none. |
| SRC-dd774eac4b | Read preview, reject missing author and compare a comment and linked reply. |
| PR-FUNC-1625 | Compare authors, thread and resolution through resolve, reopen and resolve. Locale and labels need separate review. |
| SRC-cca7d48191 | Create, list and delete an announcement across two roles. Deny ordinary creation. |
| SRC-e8b5b4e309 | Compare two pages, empty end, grouped totals and ordinary-user denials. |
| PR-FUNC-1633 | Compare admin filters and date windows with ordinary route denials and demotion. The follow-up repeats identical filters under the ordinary role. |

## Open release decisions and engineering owners

| Gates | Owner | Review finding and acceptance boundary |
| --- | --- | --- |
| CG01, CG31 | Native and release engineering | Map each distributed component to a grant and corresponding source. Rebuild each distribution from the offered archive. Preserve both unmerged branches and original source pending independent recovery. |
| CG07 | Billing | The monthly preview uses the actual catalog. Reconcile renewal, changes, grace, cancellation and portal events with an authorized test statement. Three provider serializers advance request preparation only. |
| CG10, CG14 | Publishing and provider engineering | Nine HTTP outcomes initially shared one rollback transaction. Added independent reads and duplicate checks around a committed claim and restart. Verify external consent, withdrawal, reconnect and receipts for each account type before enabling writes. |
| CG22 | Developer platform | A profile request after revocation checks only one client. Repeat scoped operations and denial through API, CLI, SDK and MCP with shared state. |
| CG26 | Infrastructure | Measure recovery on a separate host under sustained traffic. Single-host process and database restarts cover only a subset. |
| CG27 | Commercial operations | Verify shared-account erasure, retention and backup expiry against actual data flows. |
| CG28 | Infrastructure and finance | Reconcile metered workload with supplier terms. A short browser sample cannot establish steady-state capacity. |
| CG29 | Customer operations | Time an incident with a staffed private escalation channel, notification and safe closure. |

CG08, CG15, CG24 and CG30 retain their external dependencies. See [founder decisions](founder-actions.md). No payment, publication, distribution or deployment was performed.
