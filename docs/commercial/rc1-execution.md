# RC1 execution review

Review baseline [5dd779fc](https://github.com/TheHalfmoon/Postral/commit/5dd779fcb937aae759c07f2dc62a98cbef8f5a1d). This is an engineering review of the existing plan. No outside endorsement is claimed.

## Why the previous 19 commits left acceptance flat

The register counted feature acceptance. The work added coverage inside a feature, narrowed failure modes and tested individual transports. The 216 boundary exercises finished invocation coverage but could not observe a real worker or a logged-in browser. The 439 provider checks did not connect the customer's consent to a verified provider object. The isolated fixtures remain useful for regression detection.

There was also an evidence problem. In commercial/matrix.py a later provider assessment overrode the failure-management row even though its acceptance asks about operator action, audit and access. The plan limit row had a second configurable-plan requirement. The client activity test stopped short of comparing both clients' complete timelines after revocation. The application workflow now exercises these boundaries on PostgreSQL, including a restart and reconnect. A second reviewer inspected both the criteria and the hosted log before credit. See [verification](verification.md).

The infrastructure gap is smaller than the acceptance gap. [Independent stacks](../../.github/workflows/paired.yml) build the pinned original tree and candidate separately and run inside network namespaces. The first run caught the driver's incorrect Cloud entitlement assumption. The original self-hosted contract remains available. Missing mobile software, legal grants, authorized provider accounts and a real billing organization cannot be inferred from those results.

## Ownership and decision boundaries

| Gate | Accountable engineering role | Existing work and remaining decision |
| --- | --- | --- |
| CG01 | Source custody | Exact base tree and recovery runs. Verify every additional component's provenance and redistribution permission, including mobile. |
| CG07 | Billing | Webhook ordering, quotas, trials, issuer documents and restore checks. Reconcile renewals, changes, grace and portal actions against an authorized sandbox ledger. |
| CG10 | Connections | Confirm provider consent, refresh, expiry, revoke and reconnect for each account type. SQL analytics fixtures grant no OAuth credit. |
| CG14 | Delivery | Trace a customer submission through consent, queue and worker to a matching provider object. A recorded transport cannot certify delivery. |
| CG22 | Developer platform | Configured SDK and callback checks cover migration. Exercise common authorization and revocation across API, CLI, SDK and MCP. |
| CG23 | Desktop | Test cross-revision replacement on second hosts. Track interactive login, remote workspaces and production upgrades separately. |
| CG26 | Operations | Restart, health and restore drills cover isolated failures. Obtain sustained load, incident timing and always-on delivery evidence. |
| CG27 | Privacy | Review retained records, backup expiration, erasure outside personal trials and notices against deployed data flows. |
| CG28 | Finance engineering | [Public rates and projections](../../commercial/economics/README.md) still require metered customer workloads and supplier terms. |
| CG29 | Customer operations | Rehearse a private report, operator escalation, customer status and safe resolution through [the support procedure](operations.md). |
| CG31 | Release engineering | Recovered archives demonstrate build custody. Match source to any distributed binaries, dependencies and applicable grants before distribution. |

## Protected branch custody

The two protected tips remain intact. The preserved upstream history has a different root from the public import. The 13 project commits following the acquired upstream revision have corresponding public subjects from 31cd7341 through 0484f5db. Comparing the local preview tip to 0484f5db found only reference automation, documentation, historical evidence and two tools differing. The public discovery tool withholds private external candidates and the provider harness uses a repository-relative catalog. Neither protected tip has a missing tracked path relative to current main. There is no missing application implementation to push from those tips. Do not expose the private history to make commit identifiers match.

External inputs for real qualification are controlled provider accounts with permitted scopes, merchant registration and sandbox access, mobile source or implementation rights and representative devices, distribution and signing authority, and a continuously available deployment target. No real transaction, publication or public deployment is authorized by this review.
