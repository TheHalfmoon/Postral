# RC1 execution review

Review baseline [5dd779fc](https://github.com/TheHalfmoon/Postral/commit/5dd779fcb937aae759c07f2dc62a98cbef8f5a1d). This is an engineering review of the existing plan. No outside endorsement is claimed.

## Acceptance since 5dd779fc

| Measure | Baseline | Reviewed result |
| --- | --- | --- |
| [Original requirements](../master-plan-v1/dashboard.html) | 33 verified, 244 partial, 171 unstarted, 7 external | 39 verified, 239 partial, 170 unstarted, 7 external |
| [Commercial requirements](readiness.md) | 76 verified, 157 partial, 281 open, 2 external | 84 verified, 156 partial, 274 open, 2 external |
| Customer journeys | 18/25 | 19/25 with bilingual account analytics |
| Release gates | 17/32 | 18/32 with [desktop lifecycle](../desktop.md#rc1-engineering-qualification) |
| [Paired runtime cases](../../evidence/P05/paired.json) | 0/68 | 15/68 with 50 partial and 3 external |
| Live provider qualifications | 0 | 0 pending authorized accounts and independently confirmed receipts |
| Payment sandbox | Pending | Pending merchant eligibility and authorized test access |
| Operations | Internal rehearsal | [Measured reads](../../evidence/P20/cloud-reads.json) and operator access checks. Sustained load, staffed response and independent recovery still need evidence. |

The [application revision](https://github.com/TheHalfmoon/Postral/commit/b09bcc8a412b8af0d9a08860b450b9f25c738473) passed [engineering](https://github.com/TheHalfmoon/Postral/actions/runs/53165202312), [Cloud](https://github.com/TheHalfmoon/Postral/actions/runs/53165198626), [runtime comparison](https://github.com/TheHalfmoon/Postral/actions/runs/53165210361) and [source recovery](https://github.com/TheHalfmoon/Postral/actions/runs/53165215113). The [additional historical fixture](https://github.com/TheHalfmoon/Postral/commit/51089791b4453e806be6cb317c60bc08cd979514) passed [browser qualification](https://github.com/TheHalfmoon/Postral/actions/runs/53165591571). See the [independent findings](verification.md) before interpreting any count as product readiness.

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
| CG23 | Desktop | Version upgrade, restore and removal passed on three second hosts. Track interactive login, remote workspaces and production upgrades separately. |
| CG26 | Operations | Restart, health and restore drills cover isolated failures. Obtain sustained load, incident timing and always-on delivery evidence. |
| CG27 | Privacy | Review retained records, backup expiration, erasure outside personal trials and notices against deployed data flows. |
| CG28 | Finance engineering | [Public rates and projections](../../commercial/economics/README.md) still require metered customer workloads and supplier terms. |
| CG29 | Customer operations | Rehearse a private report, operator escalation, customer status and safe resolution through [the support procedure](support.md). |
| CG31 | Release engineering | Recovered archives demonstrate build custody. Match source to any distributed binaries, dependencies and applicable grants before distribution. |

## Protected branch custody

The two protected tips remain intact. The preserved upstream history has a different root from the public import. The 13 project commits following the acquired upstream revision have corresponding public subjects from 31cd7341 through 0484f5db. Comparing the local preview tip to 0484f5db found only reference automation, documentation, historical evidence and two tools differing. The public discovery tool withholds private external candidates and the provider harness uses a repository-relative catalog. Neither protected tip has a missing tracked path relative to current main. There is no missing application implementation to push from those tips. Do not expose the private history to make commit identifiers match.

External inputs for real qualification are controlled provider accounts with permitted scopes, merchant registration and sandbox access, mobile source or implementation rights and representative devices, distribution and signing authority, and a continuously available deployment target. No real transaction, publication or public deployment is authorized by this review.

## RC1 outcome and evidence boundaries

The [implementation](https://github.com/TheHalfmoon/Postral/commit/b09bcc8a412b8af0d9a08860b450b9f25c738473) was built from public main. An independent source job restored the [complete public tree and planning tag](https://github.com/TheHalfmoon/Postral/actions/runs/53165215113). The [paired comparison](https://github.com/TheHalfmoon/Postral/actions/runs/53165210361) used separate runners for the acquired source and this revision. The [external driver](../../commercial/stack/paired.py) used loopback only. Fifteen registered cases matched. The configured identity callback is additional evidence only. Fifty cases remain partial and three require external approval. None of the original 455 IDs or the 516 commercial IDs were removed.

### Decisions

- **Engineering** remains incomplete. Server provisioning, commercial enforcement outside the tested paths, product integration and failure recovery still require implementation and tests.
- **Functional parity** is limited to the [specific matched cases](../../evidence/P05/paired.json). The retained TypeScript application remains in place. Do not extrapolate from these cases to full application parity.
- **Commercial readiness** is on hold. The [live register](readiness.md) separates individual features, journeys and release gates. The discovery, enrollment, password recovery, workspace, collaboration, review, reporting, support and personal closure paths were exercised in Chromium. Provider setup and issuer documents used controlled records.
- **Provider readiness** remains unqualified. Eighteen adapters have offline coverage. A successful local SDK write creates a draft. A Mastodon status read receives synthetic data. Neither establishes live publication or provider authorization.
- **Billing readiness** remains unqualified. The [offline ledger](../../commercial/payment/README.md) exercises entitlement changes, duplicate suppression, reconciliation and document validation. Merchant onboarding, accessible checkout, external portal actions and statement reconciliation are still needed. Live and test payment transport stay disabled.
- **Operations** remain unqualified. The plan needs a sustained service, production-like load and an independent recovery host. The support drill used two isolated accounts, a private report and an explicit reply. A staffed authenticated handoff and retained agreement are still missing.
- **Public release** is on hold. Engineering kits are unsigned test artifacts. No public deployment, transaction, real social publication or release authorization occurred.

### Inputs requiring the founder or an external party

1. Provide access to authorized provider developer applications and test accounts with the intended scopes. Confirm permission for any later sandbox writes. Keep secrets outside the repository.
2. Identify the legal merchant, country of establishment, settlement eligibility and approved billing sandbox. Use only test identities from the selected provider.
3. Confirm mobile source and distribution rights, signing identities and access to representative test devices.
4. Identify the approved always-on target, an independent restore target, and the responsible support contact and private communication channel. No paid resource is required for the current local and hosted test suite.
5. Authorize a public release only after all applicable gates have evidence.

### Readiness in Arabic

لا يزال الإصدار العام معلّقًا. نجحت خمس عشرة مقارنة تشغيلية بين النسخة الأصلية وبوسترال. يظل تطبيق TypeScript مرجعًا أثناء اختبار البدائل الأصلية. تغطي اختبارات التحليلات حسابات تجريبية وبيانات مضبوطة. ما زال النشر الفعلي والدفع يحتاجان إلى صلاحيات مستقلة. لا يُعد نجاح اختبار الترقية موافقة على توزيع حزم سطح المكتب. راجع [لوحة القبول](dashboard.html) و[تشغيل الخدمة](operations.md) و[إجراءات الدعم](support.md).
