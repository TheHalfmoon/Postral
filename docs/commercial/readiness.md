# Postral · Commercial readiness

**Release on hold.** 13 of 32 release gates still need verification. Live payments, social publication and production deployment require separate authorization.

**الجاهزية التجارية** · عدد شروط الإطلاق التي لا تزال بحاجة إلى التحقق هو 13 من أصل 32. يتطلب تفعيل الدفع والنشر الفعلي وإطلاق الخدمة موافقة مستقلة.

[RC5 results](rc5-results.md) · [RC5 evidence](rc5-evidence.md) · [RC5 queue](rc5-queue.jsonl) · [RC5 EGM review](rc5-review.md) · [RC4 queue](rc4-queue.jsonl) · [Publishing qualification](rc4-providers.json) · [RC3 results](rc3-results.md) · [RC3 evidence](rc3-evidence.md) · [Execution queue](execution.jsonl) · [RC2 results](rc2-results.md) · [Founder actions](founder-actions.md) · [Master plan](Plan.md) · [Independent review](review.md) · [Commercial matrix](matrix.json) · [Bilingual dashboard](dashboard.html) · [Evidence and active blockers](verification.md) · [Operating procedure](operations.md)

Open the dashboard from a checkout to search in English or Arabic. GitHub displays its HTML source.

## Commercial scope

Only verified entries count toward completion. Partial work and external dependencies remain unresolved. These groups overlap and must be assessed separately.

| Group | Total | Verified | Partial | External blocker | Open |
| --- | ---: | ---: | ---: | ---: | ---: |
| Release gates | 32 | 19 | 0 | 4 | 9 |
| Customer journeys | 25 | 19 | 0 | 6 | 0 |
| Capabilities | 516 | 167 | 231 | 2 | 116 |

## Preserved V1 records

The [original report](../progress.md#requirements) records 50 verified requirements out of 455. The [comparison register](../parity.md) has 56 verified comparisons out of 68. These results keep their original scope. [Look up an original ID](../master-plan-v1/register.json).

## Release gates

| ID | Check | Status | Evidence or acceptance condition |
| --- | --- | --- | --- |
| CG01 | Complete source acquisition | OPEN | Verify provenance and redistribution rights for every imported component |
| CG02 | Product identity independence | VERIFIED | Capture browser, API and worker origins on clean profiles · Four clean Cloud profiles traversed site, Next and API. No disallowed browser requests or external Node destinations were observed. Separate provider, mobile and desktop qualification remains open. See the linked run records in verification.md. |
| CG03 | Complete web application | VERIFIED | Run the complete web stack on a fresh host · All three builds and services started on a clean hosted runner. See the linked run records in verification.md. |
| CG04 | Customer registration | VERIFIED | Activate two distinct customers and reject replay · Two verified owners, single-use activation and duplicate registration denial. See the linked run records in verification.md. |
| CG05 | Customer onboarding | VERIFIED | Resume onboarding without duplicate trials · Reload before enrollment, replay, returning login and one durable workspace. See the linked run records in verification.md. |
| CG06 | Multi-tenant operation | VERIFIED | Isolate two brands and revoke a member · Two brands in separate workspaces of one organization. The first contributor lost access while the other submission and audit remained independent. See the linked run records in verification.md. |
| CG07 | Subscription lifecycle | OPEN | Reconcile full event history against provider state |
| CG08 | Billing sandbox | BLOCKED_EXTERNAL | Use approved sandbox accounts with no real charges |
| CG09 | Entitlement enforcement | VERIFIED | Deny over-quota writes across UI, API and workers · Browser and API rejected a full queue without losing the approval. Worker checks blocked claims over either channel or scheduled capacity. Applies to enforced Cloud resources only. See the linked run records in verification.md. |
| CG10 | Social account connection | OPEN | Revoke and reconnect every supported provider |
| CG11 | Content composition | VERIFIED | Persist multilingual content and per-channel overrides · Edited the Threads copy while preserving the Mastodon text and reviewed each revision separately. See the linked run records in verification.md. |
| CG12 | Media processing | VERIFIED | Verify media, ownership, failure and quotas · PNG, JPEG and WebP input checks, image ownership, bad input, quota denial and recovery. Still images only. See the linked run records in verification.md. |
| CG13 | Scheduling | VERIFIED | Recover schedules without duplicate dispatch · A restarted worker picked up a due job. Interrupted claims and lost acknowledgements were never reclaimed. See the linked run records in verification.md. |
| CG14 | Real publishing integration | OPEN | Match receipts to provider objects and history |
| CG15 | Provider qualification | BLOCKED_EXTERNAL | Review operation-specific provider evidence |
| CG16 | Analytics | VERIFIED | Reconcile totals and unavailable metrics · Reconciled the confirmed-post cohort with seeded receipts and isolated worker observations. No vendor period attestation. See the linked run records in verification.md. |
| CG17 | AI functionality | VERIFIED | Prove consent, metering and human approval · Local model protocol, per-request consent and metering, atomic campaign transfer and per-revision approval. No inference quality claim. See the linked run records in verification.md. |
| CG18 | Team collaboration | VERIFIED | Revoke roles and verify revision decisions · The owner approved only the submitted text and WebP digest. Revocation cut off the contributor. The frozen submission and audit survived a database restart. No publishing authority granted. See the linked run records in verification.md. |
| CG19 | Agency workflows | VERIFIED | Prevent cross-client publication and export · Two workspaces owned by one account. Foreign destinations failed at creation, approval, scheduling and final consent. Archive content and download access remained scoped. No live publication. See the linked run records in verification.md. |
| CG20 | Administrative console | VERIFIED | Independently audit redacted operator actions · An independent audit checked role denial, exact response fields, successful lookup count and revocation. See the linked run records in verification.md. |
| CG21 | Marketing website | VERIFIED | Test every page in two languages, accessibility and destination configuration · All 116 renders, keyboard, automated accessibility and origin configuration checks passed at 32620f82. See the linked run records in verification.md. |
| CG22 | API, SDK, CLI and MCP | VERIFIED | Round-trip each authorized client and revoke access · The same OAuth grant read the same revision through API, SDK, installed CLI and MCP. Cloud approval survived restart. All clients saw QUEUE and then 401 on revocation. One held dispatch, no live publishing. See the linked run records in verification.md. |
| CG23 | Desktop qualification | VERIFIED | Install, upgrade and remove on clean Windows and macOS hosts · Windows x64, Intel Mac and Apple Silicon clean hosts installed 0.1.0, upgraded to 0.1.1 and removed it. Separate SQLite restores and post-commit restarts retained the bilingual workspace. See the linked run records in verification.md. |
| CG24 | Mobile qualification | BLOCKED_EXTERNAL | Test signed builds, revocation and pairing on both mobile OS families |
| CG25 | Backup and restoration | VERIFIED | Restore data and media with receipt fencing · Two clean logical restores recovered scoped media, including the digest, and fenced stale consent or preserved a confirmed test receipt. See the linked run records in verification.md. |
| CG26 | Operational reliability | OPEN | Measure incident drills, latency and always-on delivery |
| CG27 | Privacy and licensing | OPEN | Review notices, export, purge and retention policy |
| CG28 | Commercial cost model | OPEN | Replace cost assumptions with quotes and measured demand |
| CG29 | Customer support readiness | OPEN | Rehearse escalation, incident communication and resolution |
| CG30 | Production release readiness | BLOCKED_EXTERNAL | Require every dependency and explicit launch authorization |
| CG31 | Revision-specific corresponding source and distribution rights | OPEN | Inspect matching corresponding source for a deployed revision |
| CG32 | Worker ownership, external consent and reconciliation after restore | VERIFIED | Simulate lost acknowledgement and prove zero unsafe replays · A restored pre-send backup after a lost acknowledgement refused reconsent, withdrawal and competing claims. Zero repeat requests. Different database identity required. See the linked run records in verification.md. |

## Customer journeys

| ID | Check | Status | Evidence or acceptance condition |
| --- | --- | --- | --- |
| CJ01 | Visitor discovers Postral | VERIFIED | Follow a working public link in both languages · Both localized sites, actual navigation and the application handoff. See the linked run records in verification.md. |
| CJ02 | Visitor reviews pricing | VERIFIED | Compare plan prices and limits with server catalog · Localized tables, trial terms and plan limits compared with the catalog and Nest quotes. See the linked run records in verification.md. |
| CJ03 | Visitor creates an account | VERIFIED | Activate a new account and reject a duplicate · Duplicate rejected, early login refused, activation and returning login succeeded. See the linked run records in verification.md. |
| CJ04 | Customer starts a trial | VERIFIED | Claim exactly one trial and verify expiry · One enrollment despite replay, expired capacity denied. See the linked run records in verification.md. |
| CJ05 | Customer creates a workspace | VERIFIED | Reload and isolate the new workspace · One workspace after reload and no access through the second organization. See the linked run records in verification.md. |
| CJ06 | Customer connects a social account | BLOCKED_EXTERNAL | Verify callback, selection, revocation and refresh |
| CJ07 | Customer creates a post | VERIFIED | Recover a saved bilingual draft · Saved bilingual draft recovered by identity and content after reload. See the linked run records in verification.md. |
| CJ08 | Customer uploads media | VERIFIED | Confirm upload, processing and retained bytes · Decoded WebP, binary digest and scoped download after restart. See the linked run records in verification.md. |
| CJ09 | Customer schedules publication | VERIFIED | Inspect the persisted instant and channel · One approved instant and channel in the held queue after restart. No dispatch credit. See the linked run records in verification.md. |
| CJ10 | Worker processes the scheduled publication | VERIFIED | Observe the worker with the browser offline · Actual worker timer with no browser, a restarted database and an isolated transport. No provider delivery credit. See the linked run records in verification.md. |
| CJ11 | Provider confirms delivery | BLOCKED_EXTERNAL | Compare actual delivery ID and operation identity |
| CJ12 | Customer views publishing history | VERIFIED | Verify durable status and no duplicated attempt · Scoped history persisted across restart with no second attempt after acknowledgement loss. See the linked run records in verification.md. |
| CJ13 | Customer retrieves analytics | VERIFIED | Compare provider period and totals including missing values · Google Business Profile and Threads contract reads in four browser profiles. Daily page boundaries, missing versus zero, prior windows, exports, tenant exclusion and replacement account totals matched. See the linked run records in verification.md. |
| CJ14 | Customer invites a teammate | VERIFIED | Accept once and reject a revoked invitation · Two activated accounts, last-seat denial, single acceptance, wrong recipient and stale acceptance denial. A refreshed inbox lost brand access on revocation. See the linked run records in verification.md. |
| CJ15 | Teammate submits content for approval | VERIFIED | Freeze the submitted revision and its attachments · The contributor submitted one text with an explicitly shared image. Neither the image digest nor the submitted copy could change before or after the decision. See the linked run records in verification.md. |
| CJ16 | Manager approves a revision | VERIFIED | Reject stale approval after an edit · A second tab edited the text. The prior approval failed with conflict and the owner approved the new revision. See the linked run records in verification.md. |
| CJ17 | Customer purchases a sandbox subscription | BLOCKED_EXTERNAL | Reconcile a sandbox receipt with the owner contract |
| CJ18 | Customer upgrades a subscription | BLOCKED_EXTERNAL | Change tier and observe effective limits |
| CJ19 | Customer downloads an invoice | BLOCKED_EXTERNAL | Compare invoice amount, currency and ownership |
| CJ20 | Customer cancels a subscription | BLOCKED_EXTERNAL | Check access before and after cancellation |
| CJ21 | Customer exports their data | VERIFIED | Validate complete scoped export and media · Downloaded both Cloud workspace archives and verified scoped records, image bytes and access denials. See the linked run records in verification.md. |
| CJ22 | Customer deletes an account | VERIFIED | Verify removal, retention exceptions and session revocation · Deleted a local personal trial, verified retained audit and identity records, removal of draft and media, and refusal of the original session after restart. See the linked run records in verification.md. |
| CJ23 | Agency manages multiple clients | VERIFIED | Switch clients and prove no draft or metric crosses scope · Switched between two clients in one organization, including separate drafts and measured, missing and zero counts. See the linked run records in verification.md. |
| CJ24 | Operator investigates a failed publication | VERIFIED | Audit redacted diagnosis without a second send · One redacted, audited operator lookup of a synthetic archived rejection. No new delivery and access denied after revocation. See the linked run records in verification.md. |
| CJ25 | AI agent creates an approval-required campaign | VERIFIED | Reject unauthorized transfer and prevent publication before approval · Three proposals from the isolated model protocol were edited and saved together. Foreign workspace transfers and unapproved scheduling failed. Approving one draft did not approve its siblings, and editing revoked that approval. See the linked run records in verification.md. |

## Capability status by work order

| [Work order](Plan.md#work-orders-and-exit-criteria) | Total | Verified | Partial | External blocker | Open |
| --- | ---: | ---: | ---: | ---: | ---: |
| CW01 · Discovery and provenance | 7 | 0 | 5 | 0 | 2 |
| CW02 · Application integration | 15 | 10 | 2 | 0 | 3 |
| CW03 · Organizations, workspaces and brands | 42 | 18 | 18 | 0 | 6 |
| CW04 · Subscriptions and limits | 53 | 6 | 47 | 0 | 0 |
| CW05 · Public pages, onboarding and consoles | 51 | 39 | 3 | 0 | 9 |
| CW06 · Content, media and approvals | 66 | 17 | 28 | 0 | 21 |
| CW07 · Channels and publishing | 66 | 0 | 37 | 0 | 29 |
| CW08 · Analytics, AI and developer tools | 124 | 73 | 30 | 0 | 21 |
| CW09 · Community and native clients | 15 | 2 | 12 | 1 | 0 |
| CW10 · Operations, costs and privacy | 77 | 2 | 49 | 1 | 25 |

Expand a work order to look up a capability. The [matrix](matrix.json) records the source files, reference behavior, dependencies, acceptance test and available evidence for each ID.

<details>
<summary>CW01 · 7 capabilities</summary>

| ID | Capability | Status | Remaining work |
| --- | --- | --- | --- |
| CP-01-X01 | Cloud as primary product | PARTIAL | Complete end-to-end verification and close differences for Cloud as primary product. |
| CP-01-X02 | Keep all historical requirements and comparisons | PARTIAL | Complete end-to-end verification and close differences for Keep all historical requirements and comparisons. |
| CP-01-X03 | Retain original licensing and provenance | PARTIAL | Complete end-to-end verification and close differences for Retain original licensing and provenance. |
| CP-04-X01 | Current public product discovery | PARTIAL | Complete end-to-end verification and close differences for Current public product discovery. |
| CP-04-X02 | Compare upstream changes since acquisition | PARTIAL | Complete end-to-end verification and close differences for Compare upstream changes since acquisition. |
| DOC-9d5edc2765f3 | contributing / Developer Guide | OPEN | Complete end-to-end verification and close differences for contributing / Developer Guide. |
| DOC-6c19bb0f040b | contributing / How to add a new provider | OPEN | Complete end-to-end verification and close differences for contributing / How to add a new provider. |

</details>

<details>
<summary>CW02 · 15 capabilities</summary>

| ID | Capability | Status | Remaining work |
| --- | --- | --- | --- |
| CP-06-01 | Original frontend | VERIFIED | Registered startup and restart behavior passed. Live services, longevity and release rights are separate gates. |
| CP-06-02 | Original backend | VERIFIED | Registered startup and restart behavior passed. Live services, longevity and release rights are separate gates. |
| CP-06-03 | Original authentication | VERIFIED | Registered startup and restart behavior passed. Live services, longevity and release rights are separate gates. |
| CP-06-04 | Original onboarding | PARTIAL | Check disabled membership, outsider cases and revocation across all entry points. Original onboarding still needs its own comparison. |
| CP-06-05 | Original database | VERIFIED | Registered startup and restart behavior passed. Live services, longevity and release rights are separate gates. |
| CP-06-06 | Original workflow orchestration | VERIFIED | Registered startup and restart behavior passed. Live services, longevity and release rights are separate gates. |
| CP-06-07 | Original background workers | VERIFIED | Registered startup and restart behavior passed. Live services, longevity and release rights are separate gates. |
| CP-06-08 | Original scheduling | PARTIAL | Full history across revisions and delivery outcomes remains open. |
| CP-06-09 | Original social providers | VERIFIED | Session persistence in the isolated stack only. External provider outcomes require separate qualification. |
| CP-06-10 | Original analytics | VERIFIED | Session persistence in the isolated stack only. External provider outcomes require separate qualification. |
| CP-06-11 | Original AI functionality | VERIFIED | Session persistence in the isolated stack only. External provider outcomes require separate qualification. |
| CP-06-12 | Original media editor | OPEN | Complete end-to-end verification and close differences for Original media editor. |
| CP-06-13 | Original team management | VERIFIED | Session persistence in the isolated stack only. External provider outcomes require separate qualification. |
| CP-06-14 | Original commercial infrastructure | OPEN | Complete end-to-end verification and close differences for Original commercial infrastructure. |
| DOC-7f85c7a7bc00 | general / Schedule your first post | OPEN | Complete end-to-end verification and close differences for general / Schedule your first post. |

</details>

<details>
<summary>CW03 · 42 capabilities</summary>

| ID | Capability | Status | Remaining work |
| --- | --- | --- | --- |
| CP-08-01 | Account registration | PARTIAL | Check disabled membership, outsider cases and revocation across all entry points. Original onboarding still needs its own comparison. |
| CP-08-02 | Email verification | PARTIAL | Check disabled membership, outsider cases and revocation across all entry points. Original onboarding still needs its own comparison. |
| CP-08-03 | Sign in | PARTIAL | Check disabled membership, outsider cases and revocation across all entry points. Original onboarding still needs its own comparison. |
| CP-08-04 | Password recovery | VERIFIED | One committed reset and audit per profile. Reset preserved suspended membership and an unknown mailbox received the same public response. External mail delivery remains separate. |
| CP-08-05 | Optional supported identity providers | OPEN | Complete end-to-end verification and close differences for Optional supported identity providers. |
| CP-08-06 | Session management | PARTIAL | Check disabled membership, outsider cases and revocation across all entry points. Original onboarding still needs its own comparison. |
| CP-08-07 | Multi-factor authentication | OPEN | Complete end-to-end verification and close differences for Multi-factor authentication. |
| CP-08-08 | Account settings | VERIFIED | The owner edits survived restart with one audit. An outsider and a disabled membership could not apply the revision. External mail transport and profile images remain separate. |
| CP-08-09 | Profile management | VERIFIED | The owner edits survived restart with one audit. An outsider and a disabled membership could not apply the revision. External mail transport and profile images remain separate. |
| CP-08-10 | Organization creation | PARTIAL | Check disabled membership, outsider cases and revocation across all entry points. Original onboarding still needs its own comparison. |
| CP-08-11 | Workspace creation | VERIFIED | Verified for initial enrollment only. Additional clients and delegated workspace management remain separate. |
| CP-08-12 | Invitations | VERIFIED | In-app workspace roles for existing accounts. No mail delivery or organization-level role grant. |
| CP-08-13 | Team membership | VERIFIED | In-app workspace roles for existing accounts. No mail delivery or organization-level role grant. |
| CP-08-14 | Roles and permissions | VERIFIED | In-app workspace roles for existing accounts. No mail delivery or organization-level role grant. |
| CP-08-15 | Account deletion | VERIFIED | Personal Cloud trials only. Excludes paid, shared, connected or invitation-bearing accounts and workloads with dispatch history. Cross-host erasure and backup expiry remain open. |
| CP-08-16 | Data export | VERIFIED | Current Cloud workspace scope only. Excludes organization billing and historical posts without a matching channel assignment. |
| CP-08-17 | Subscription management | PARTIAL | Compare real sandbox statements and authorized lifecycle changes. Payments are disabled. |
| CP-08-18 | Account recovery | PARTIAL | Repeat recovery for disabled members and verify audit visibility. |
| CP-17-01 | Multiple organizations | VERIFIED | Scoped membership and client controls. Production invitations and delegated provider access need separate review. |
| CP-17-02 | Multiple brands | VERIFIED | Seeded Agency plan and second workspace. One brand per workspace. No customer-side approval, shared-space media isolation or self-service provisioning credit. |
| CP-17-03 | Client workspaces | VERIFIED | Seeded Agency plan and second workspace. One brand per workspace. No customer-side approval, shared-space media isolation or self-service provisioning credit. |
| CP-17-04 | Team management | VERIFIED | Seeded Agency plan and second workspace. One brand per workspace. No customer-side approval, shared-space media isolation or self-service provisioning credit. |
| CP-17-05 | Role-based access | VERIFIED | Seeded Agency plan and second workspace. One brand per workspace. No customer-side approval, shared-space media isolation or self-service provisioning credit. |
| CP-17-06 | Client approvals | PARTIAL | Seeded Agency plan and second workspace. One brand per workspace. No customer-side approval, shared-space media isolation or self-service provisioning credit. |
| CP-17-07 | Approval chains | PARTIAL | Exercise two-session browser reviewer-to-owner workflow with attachment digests. |
| CP-17-08 | Shared content calendars | VERIFIED | Scoped membership and client controls. Production invitations and delegated provider access need separate review. |
| CP-17-09 | Brand-specific media libraries | PARTIAL | Seeded Agency plan and second workspace. One brand per workspace. No customer-side approval, shared-space media isolation or self-service provisioning credit. |
| CP-17-10 | Activity history | VERIFIED | Controlled PostgreSQL acceptance. Production provider and merchant access are assessed separately. |
| CP-17-11 | Audit records | VERIFIED | Seeded Agency plan and second workspace. One brand per workspace. No customer-side approval, shared-space media isolation or self-service provisioning credit. |
| CP-17-12 | Workspace ownership transfer | PARTIAL | Run two-user HTTP transfer test and verify prior owner revocation. |
| CP-17-13 | Custom reporting | PARTIAL | Client and window selection tested. Custom columns and saved report configurations remain open. |
| CP-17-14 | Configurable branding where appropriate | PARTIAL | Render brand accent tokens and logos across client reports and approval previews. |
| CP-17-15 | Enterprise onboarding | PARTIAL | Complete legal onboarding runbook, custom SSO and annual invoice billing. |
| CP-17-16 | Account lifecycle management | PARTIAL | Qualify paid-account offboarding, backup expiry and legal hold exceptions. |
| CP-08-X01 | Multiple organizations per user | PARTIAL | Verify the full audit trail. |
| CP-08-X02 | Multiple brands per organization | PARTIAL | Audit disabled members across the complete management lifecycle. |
| CP-08-X03 | Tenant-scoped object storage | PARTIAL | Qualify retries following a decoder failure, all supported formats and deletion. |
| DOC-c44ce20babe5 | general / Settings | OPEN | Complete end-to-end verification and close differences for general / Settings. |
| DOC-71de4ba9aff4 | general / Team members | VERIFIED | Two authenticated clients in the retained organization. Separate commercial client portfolios have their own tests. |
| DOC-871e6bb4d8ba | general / Sets and signatures | OPEN | Complete end-to-end verification and close differences for general / Sets and signatures. |
| DOC-a938f6a5a912 | general / Developer settings | OPEN | Complete end-to-end verification and close differences for general / Developer settings. |
| DOC-4eb15e0754e6 | oauth.md / OAuth2 Authentication | OPEN | Complete end-to-end verification and close differences for oauth.md / OAuth2 Authentication. |

</details>

<details>
<summary>CW04 · 53 capabilities</summary>

| ID | Capability | Status | Remaining work |
| --- | --- | --- | --- |
| CP-09-01 | Monthly subscriptions | PARTIAL | Complete end-to-end verification and close differences for Monthly subscriptions. |
| CP-09-02 | Annual subscriptions | PARTIAL | No approved merchant, authenticated sandbox statement or external issuer file. Public annual prices remain unset and payments are disabled. |
| CP-09-03 | Free trials | PARTIAL | Complete end-to-end verification and close differences for Free trials. |
| CP-09-04 | Subscription activation | PARTIAL | Complete end-to-end verification and close differences for Subscription activation. |
| CP-09-05 | Upgrades | PARTIAL | Complete end-to-end verification and close differences for Upgrades. |
| CP-09-06 | Downgrades | PARTIAL | Complete end-to-end verification and close differences for Downgrades. |
| CP-09-07 | Cancellation | PARTIAL | Complete end-to-end verification and close differences for Cancellation. |
| CP-09-08 | Scheduled cancellation | PARTIAL | Complete end-to-end verification and close differences for Scheduled cancellation. |
| CP-09-09 | Renewal | PARTIAL | Complete end-to-end verification and close differences for Renewal. |
| CP-09-10 | Failed payment handling | PARTIAL | Complete end-to-end verification and close differences for Failed payment handling. |
| CP-09-11 | Grace periods | PARTIAL | Complete end-to-end verification and close differences for Grace periods. |
| CP-09-12 | Refund recording | PARTIAL | Complete end-to-end verification and close differences for Refund recording. |
| CP-09-13 | Invoices | PARTIAL | No approved merchant, authenticated sandbox statement or external issuer file. Public annual prices remain unset and payments are disabled. |
| CP-09-14 | Receipts | PARTIAL | No approved merchant, authenticated sandbox statement or external issuer file. Public annual prices remain unset and payments are disabled. |
| CP-09-15 | Discount codes | PARTIAL | Verify actual redemption and the merchant event history. |
| CP-09-16 | Promotional offers | PARTIAL | Reconcile redemption, eligibility and renewals in an approved merchant sandbox. |
| CP-09-17 | Enterprise contracts | PARTIAL | Qualify legal contract onboarding and external annual invoice settlement. |
| CP-09-18 | Tax configuration | PARTIAL | Confirm tax registration, invoice PDF rendering and merchant sandbox reconciliation. |
| CP-09-19 | Customer billing portal | PARTIAL | No approved merchant, authenticated sandbox statement or external issuer file. Public annual prices remain unset and payments are disabled. |
| CP-09-20 | Usage-based limits | PARTIAL | Compare real sandbox statements and authorized lifecycle changes. Payments are disabled. |
| CP-09-21 | Billing reconciliation | PARTIAL | No approved merchant, authenticated sandbox statement or external issuer file. Public annual prices remain unset and payments are disabled. |
| CP-09-22 | Subscription history | PARTIAL | No approved merchant, authenticated sandbox statement or external issuer file. Public annual prices remain unset and payments are disabled. |
| CP-09-23 | Stripe | PARTIAL | Confirm merchant and product eligibility. Authenticate the sandbox, verify signed events and reconcile duplicate and out-of-order outcomes with a provider statement. |
| CP-09-24 | Paddle | PARTIAL | Confirm merchant and product eligibility. Authenticate the sandbox, verify signed events and reconcile duplicate and out-of-order outcomes with a provider statement. |
| CP-09-25 | Lemon Squeezy | PARTIAL | Retain explicit refusal unless vendor terms change. |
| CP-09-26 | Other appropriate providers | PARTIAL | Confirm merchant and product eligibility. Authenticate the sandbox, verify signed events and reconcile duplicate and out-of-order outcomes with a provider statement. |
| CP-10-01 | Social channels | VERIFIED | Cloud admission and reviewed Mastodon worker limits only. Live account qualification and unrelated metering remain separate. |
| CP-10-02 | Team members | VERIFIED | Admission for enrolled tenants at the application default isolation. Existing memberships at enrollment or plan downgrade are preserved. |
| CP-10-03 | AI generation | PARTIAL | Complete end-to-end verification and close differences for AI generation. |
| CP-10-04 | AI video generation | PARTIAL | Complete end-to-end verification and close differences for AI video generation. |
| CP-10-05 | Media storage | PARTIAL | Complete end-to-end verification and close differences for Media storage. |
| CP-10-06 | Video processing | PARTIAL | Complete end-to-end verification and close differences for Video processing. |
| CP-10-07 | API requests | PARTIAL | Complete end-to-end verification and close differences for API requests. |
| CP-10-08 | Analytics retention | PARTIAL | Complete end-to-end verification and close differences for Analytics retention. |
| CP-10-09 | Automation | PARTIAL | Complete end-to-end verification and close differences for Automation. |
| CP-10-10 | Scheduled content | VERIFIED | Cloud admission and reviewed Mastodon worker limits only. Live account qualification and unrelated metering remain separate. |
| CP-09-X01 | Merchant eligibility and jurisdiction review | PARTIAL | Complete end-to-end verification and close differences for Merchant eligibility and jurisdiction review. |
| CP-09-X02 | Payment off by default | PARTIAL | Complete end-to-end verification and close differences for Payment off by default. |
| CP-09-X03 | Test and live state isolation | PARTIAL | Complete end-to-end verification and close differences for Test and live state isolation. |
| CP-10-X01 | Configurable plans and channel caps | VERIFIED | Controlled PostgreSQL acceptance. Production provider and merchant access are assessed separately. |
| CP-10-X02 | Single fourteen-day trial | PARTIAL | Complete end-to-end verification and close differences for Single fourteen-day trial. |
| CP-10-X03 | Server-authoritative entitlements | PARTIAL | Complete end-to-end verification and close differences for Server-authoritative entitlements. |
| CP-10-X04 | Budgeted AI and video usage | PARTIAL | Complete end-to-end verification and close differences for Budgeted AI and video usage. |
| DOC-daad1f0efaeb | cloud / Postiz Cloud | PARTIAL | Qualify a continuously hosted service. |
| DOC-d5bf11a5c9d6 | cloud / Plans and limits | PARTIAL | Compare complete entitlements at checkout. |
| DOC-584bb1eab8b4 | cloud / The free trial | PARTIAL | Confirm conversion against an approved merchant account. |
| DOC-ee9c76f0f3f7 | cloud / Managing your subscription | PARTIAL | Verify self-service changes against a merchant sandbox. |
| DOC-0e213021fe1f | cloud / Limits and what happens when you hit them | PARTIAL | Qualify each posted limit and its recovery flow. |
| DOC-0312406ba168 | cloud / Downgrades and cancellation | PARTIAL | Confirm merchant timing and proration. |
| DOC-ce3d51367df3 | cloud / Codes, offers and affiliates | PARTIAL | Verify redemption and affiliate settlement. |
| DOC-6bb670dea9aa | cloud / Refunds and support | PARTIAL | Exercise refund authorization and support escalation. |
| DELTA-GRANT | Granted subscription handling | VERIFIED | Controlled PostgreSQL, API route and 134-table logical restore acceptance. Live external merchant, object storage or physical device pairing remain separate. |
| DELTA-CANCEL | Cancellation and discount feedback | VERIFIED | Controlled PostgreSQL, API route and 134-table logical restore acceptance. Live external merchant, object storage or physical device pairing remain separate. |

</details>

<details>
<summary>CW05 · 51 capabilities</summary>

| ID | Capability | Status | Remaining work |
| --- | --- | --- | --- |
| CP-07-01 | Home | VERIFIED | Route only. The capabilities described on the page, external destinations, notices and production approval remain separate. |
| CP-07-02 | Features | VERIFIED | Route only. The capabilities described on the page, external destinations, notices and production approval remain separate. |
| CP-07-03 | Pricing | VERIFIED | Route only. The capabilities described on the page, external destinations, notices and production approval remain separate. |
| CP-07-04 | Integrations | VERIFIED | Route only. The capabilities described on the page, external destinations, notices and production approval remain separate. |
| CP-07-05 | Social channels | VERIFIED | Route only. The capabilities described on the page, external destinations, notices and production approval remain separate. |
| CP-07-06 | AI Studio | VERIFIED | Route only. The capabilities described on the page, external destinations, notices and production approval remain separate. |
| CP-07-07 | AI Agents | VERIFIED | Route only. The capabilities described on the page, external destinations, notices and production approval remain separate. |
| CP-07-08 | Analytics | VERIFIED | Route only. The capabilities described on the page, external destinations, notices and production approval remain separate. |
| CP-07-09 | Collaboration | VERIFIED | Route only. The capabilities described on the page, external destinations, notices and production approval remain separate. |
| CP-07-10 | Agencies | VERIFIED | Route only. The capabilities described on the page, external destinations, notices and production approval remain separate. |
| CP-07-11 | Enterprise | VERIFIED | Route only. The capabilities described on the page, external destinations, notices and production approval remain separate. |
| CP-07-12 | Developers | VERIFIED | Route only. The capabilities described on the page, external destinations, notices and production approval remain separate. |
| CP-07-13 | API documentation | VERIFIED | Route only. The capabilities described on the page, external destinations, notices and production approval remain separate. |
| CP-07-14 | MCP documentation | VERIFIED | Route only. The capabilities described on the page, external destinations, notices and production approval remain separate. |
| CP-07-15 | Self-hosting | VERIFIED | Route only. The capabilities described on the page, external destinations, notices and production approval remain separate. |
| CP-07-16 | Desktop download | VERIFIED | Route only. The capabilities described on the page, external destinations, notices and production approval remain separate. |
| CP-07-17 | Mobile applications | VERIFIED | Route only. The capabilities described on the page, external destinations, notices and production approval remain separate. |
| CP-07-18 | Help center | VERIFIED | Route only. The capabilities described on the page, external destinations, notices and production approval remain separate. |
| CP-07-19 | Blog | VERIFIED | Route only. The capabilities described on the page, external destinations, notices and production approval remain separate. |
| CP-07-20 | Changelog | VERIFIED | Route only. The capabilities described on the page, external destinations, notices and production approval remain separate. |
| CP-07-21 | About | VERIFIED | Route only. The capabilities described on the page, external destinations, notices and production approval remain separate. |
| CP-07-22 | Contact | VERIFIED | Route only. The capabilities described on the page, external destinations, notices and production approval remain separate. |
| CP-07-23 | Privacy | VERIFIED | Route only. The capabilities described on the page, external destinations, notices and production approval remain separate. |
| CP-07-24 | Terms | VERIFIED | Route only. The capabilities described on the page, external destinations, notices and production approval remain separate. |
| CP-07-25 | Cookies | VERIFIED | Route only. The capabilities described on the page, external destinations, notices and production approval remain separate. |
| CP-07-26 | Data processing information | VERIFIED | Route only. The capabilities described on the page, external destinations, notices and production approval remain separate. |
| CP-07-27 | Service status | VERIFIED | Route only. The capabilities described on the page, external destinations, notices and production approval remain separate. |
| CP-07-28 | Sign in | VERIFIED | Route only. The capabilities described on the page, external destinations, notices and production approval remain separate. |
| CP-07-29 | Sign up | VERIFIED | Route only. The capabilities described on the page, external destinations, notices and production approval remain separate. |
| CP-18-01 | Customer management | PARTIAL | Build operator ticket triage UI and staffed private support SLA drill. |
| CP-18-02 | Organization management | PARTIAL | Add operator organization lifecycle dashboard and suspension controls. |
| CP-18-03 | Subscription status | VERIFIED | Aggregate inspection only. Publication case handling is tracked separately under CP-18-12 and CP-18-13. |
| CP-18-04 | Trial status | VERIFIED | Aggregate inspection only. Publication case handling is tracked separately under CP-18-12 and CP-18-13. |
| CP-18-05 | Revenue reporting | PARTIAL | Reconcile revenue reporting against live merchant ledger statements. |
| CP-18-06 | Usage reporting | VERIFIED | Ordinary and revoked sessions denied. Successful platform inspections are audited. These counters exclude external provider usage, model token costs, replicas and backups. |
| CP-18-07 | AI usage | VERIFIED | Ordinary and revoked sessions denied. Successful platform inspections are audited. These counters exclude external provider usage, model token costs, replicas and backups. |
| CP-18-08 | Storage consumption | VERIFIED | Ordinary and revoked sessions denied. Successful platform inspections are audited. These counters exclude external provider usage, model token costs, replicas and backups. |
| CP-18-09 | Provider health | OPEN | Complete end-to-end verification and close differences for Provider health. |
| CP-18-10 | Publishing queue health | VERIFIED | Aggregate inspection only. Publication case handling is tracked separately under CP-18-12 and CP-18-13. |
| CP-18-11 | Failed job management | VERIFIED | Controlled PostgreSQL acceptance. Production provider and merchant access are assessed separately. |
| CP-18-12 | Customer support workflows | VERIFIED | Publication incident records only. Staffing, direct notifications and provider reconciliation remain separate. |
| CP-18-13 | Incident records | VERIFIED | Publication incident records only. Staffing, direct notifications and provider reconciliation remain separate. |
| CP-18-14 | Service configuration | OPEN | Complete end-to-end verification and close differences for Service configuration. |
| CP-18-15 | Operational analytics | VERIFIED | Aggregate inspection only. Publication case handling is tracked separately under CP-18-12 and CP-18-13. |
| CP-18-16 | Feature configuration | OPEN | Complete end-to-end verification and close differences for Feature configuration. |
| DOC-12f5747a4941 | general / Troubleshooting | OPEN | Complete end-to-end verification and close differences for general / Troubleshooting. |
| DOC-fd078ac49f6c | general / OAuth &amp; Channel Connect Errors | OPEN | Complete end-to-end verification and close differences for general / OAuth &amp; Channel Connect Errors. |
| DOC-be470d38b938 | general / Uploads &amp; Media | OPEN | Complete end-to-end verification and close differences for general / Uploads &amp; Media. |
| DOC-41cc6f0aa22f | general / Activation and login | OPEN | Complete end-to-end verification and close differences for general / Activation and login. |
| DOC-19dd1d777cde | general / Known Issues | OPEN | Complete end-to-end verification and close differences for general / Known Issues. |
| DOC-07a6fde54a70 | general / Support | OPEN | Complete end-to-end verification and close differences for general / Support. |

</details>

<details>
<summary>CW06 · 66 capabilities</summary>

| ID | Capability | Status | Remaining work |
| --- | --- | --- | --- |
| CP-13-01 | Unified composer | VERIFIED | Scoped to the text and hold test. No credit for provider delivery, all-channel validation, media variations or full acquired parity. |
| CP-13-02 | Platform-specific variations | VERIFIED | Scoped to the text and hold test. No credit for provider delivery, all-channel validation, media variations or full acquired parity. |
| CP-13-03 | Drafts | VERIFIED | Scoped to the text and hold test. No credit for provider delivery, all-channel validation, media variations or full acquired parity. |
| CP-13-04 | Autosave | PARTIAL | Wire periodic browser autosave timer and full conflict merge UX. |
| CP-13-05 | Revision history | PARTIAL | Verify full history, restoration and the two-channel restart workflow. |
| CP-13-06 | Content duplication | PARTIAL | This covers one text draft. Multi-target duplication, media and historical versions remain open. |
| CP-13-07 | Rich content editing | OPEN | Complete end-to-end verification and close differences for Rich content editing. |
| CP-13-08 | Multi-platform scheduling | VERIFIED | Scoped to the text and hold test. No credit for provider delivery, all-channel validation, media variations or full acquired parity. |
| CP-13-09 | Content calendar | VERIFIED | Scoped to the text and hold test. No credit for provider delivery, all-channel validation, media variations or full acquired parity. |
| CP-13-10 | Drag-and-drop scheduling | PARTIAL | Verify edited multilingual campaign history and both destinations after restart. |
| CP-13-11 | Bulk scheduling | PARTIAL | Reconcile multilingual revisions and history after restart. |
| CP-13-12 | CSV import | PARTIAL | Add browser CSV upload UI and full multi-channel validation roundtrip. |
| CP-13-13 | Recurring posts | PARTIAL | Verify full two-channel revision history after restart. |
| CP-13-14 | Evergreen content | PARTIAL | Schedule recurring evergreen queue refill in production worker. |
| CP-13-15 | Content queues | VERIFIED | Scoped to the text and hold test. No credit for provider delivery, all-channel validation, media variations or full acquired parity. |
| CP-13-16 | Hashtag groups | PARTIAL | Add composer picker UI and per-channel hashtag limit validation. |
| CP-13-17 | Saved templates | PARTIAL | Add composer template insertion UI and two-channel restart test. |
| CP-13-18 | Content categories | PARTIAL | Add calendar category filtering UI and full restart verification. |
| CP-13-19 | Campaigns | PARTIAL | Verify campaign scheduling and complete post-restart history. |
| CP-13-20 | Link previews | OPEN | Complete end-to-end verification and close differences for Link previews. |
| CP-13-21 | Post previews | PARTIAL | Verify history and calendar after restart. |
| CP-13-22 | Content approval | VERIFIED | Scoped to the text and hold test. No credit for provider delivery, all-channel validation, media variations or full acquired parity. |
| CP-13-23 | Approval history | VERIFIED | Scoped to the text and hold test. No credit for provider delivery, all-channel validation, media variations or full acquired parity. |
| CP-13-24 | Team comments | PARTIAL | Verify revision history after restart. |
| CP-13-25 | Client review | PARTIAL | Verify the complete client approval timeline after restart. |
| CP-13-26 | Publishing history | VERIFIED | Scoped to the text and hold test. No credit for provider delivery, all-channel validation, media variations or full acquired parity. |
| CP-13-27 | Failed post management | PARTIAL | Require approved accounts, revocation and live-service reconciliation before provider credit. Failure disposition and recovery require operator review. |
| CP-14-01 | Media library | VERIFIED | Bounded still images only. Video, deletion and external object storage require separate testing. |
| CP-14-02 | Image uploads | VERIFIED | Bounded still images only. Video, deletion and external object storage require separate testing. |
| CP-14-03 | Video uploads | PARTIAL | Complete the full registered check. Decode the processed result, check quota and ownership, then retry a failed conversion without a duplicate. |
| CP-14-04 | Media folders | PARTIAL | Add interactive folder tree browser UI and cross-client media move tests. |
| CP-14-05 | Image cropping | PARTIAL | Add interactive crop box UI and browser roundtrip across all aspect presets. |
| CP-14-06 | Image resizing | VERIFIED | Bounded still images only. Video, deletion and external object storage require separate testing. |
| CP-14-07 | Image editing | OPEN | Complete end-to-end verification and close differences for Image editing. |
| CP-14-08 | Video trimming | VERIFIED | Controlled quota, ownership and FFmpeg trim path only. Customer-facing editing and deployed processors remain separate. |
| CP-14-09 | Video conversion | PARTIAL | Complete the full registered check. Decode the processed result, check quota and ownership, then retry a failed conversion without a duplicate. |
| CP-14-10 | Thumbnail selection | OPEN | Complete end-to-end verification and close differences for Thumbnail selection. |
| CP-14-11 | Platform-specific optimization | PARTIAL | Verify per-provider dimension/bitrate validation across all social adapters. |
| CP-14-12 | Media compression | VERIFIED | Bounded still images only. Video, deletion and external object storage require separate testing. |
| CP-14-13 | Captions | PARTIAL | One timed transcript word reached the processor. Visible captions and language coverage remain unverified. |
| CP-14-14 | Alt text | PARTIAL | Complete the full registered check. Decode the processed result, check quota and ownership, then retry a failed conversion without a duplicate. |
| CP-14-15 | Reusable media | PARTIAL | Complete the full registered check. Decode the processed result, check quota and ownership, then retry a failed conversion without a duplicate. |
| CP-14-16 | Storage quotas | VERIFIED | Bounded still images only. Video, deletion and external object storage require separate testing. |
| CP-14-17 | Media processing status | PARTIAL | Complete end-to-end verification and close differences for Media processing status. |
| DOC-160886ad3844 | general / Introduction | OPEN | Complete end-to-end verification and close differences for general / Introduction. |
| DOC-8e8244722605 | general / How Postiz works | OPEN | Complete end-to-end verification and close differences for general / How Postiz works. |
| DOC-4024fd1fe022 | general / Finding your way around | OPEN | Complete end-to-end verification and close differences for general / Finding your way around. |
| DOC-b14f36d15a13 | general / The post composer | OPEN | Complete end-to-end verification and close differences for general / The post composer. |
| DOC-5fc3b2b1bb82 | general / Writing the post | OPEN | Complete end-to-end verification and close differences for general / Writing the post. |
| DOC-b83c9cf4f8b8 | general / Threads and comments | OPEN | Complete end-to-end verification and close differences for general / Threads and comments. |
| DOC-4bfcadc44db7 | general / Images and video | OPEN | Complete end-to-end verification and close differences for general / Images and video. |
| DOC-4dcf092f2216 | general / AI generation | OPEN | Complete end-to-end verification and close differences for general / AI generation. |
| DOC-2dc7d367e069 | general / Scheduling and publishing | OPEN | Complete end-to-end verification and close differences for general / Scheduling and publishing. |
| DOC-2d8e85283dd4 | general / Links and validation errors | OPEN | Complete end-to-end verification and close differences for general / Links and validation errors. |
| DOC-c681c3fb5a71 | general / The calendar | OPEN | Complete end-to-end verification and close differences for general / The calendar. |
| DOC-64386047cee3 | general / Moving and rescheduling posts | PARTIAL | Original drag-and-drop and cross-calendar moves still need paired testing. |
| DOC-e63ea2088f46 | general / Post actions and statistics | OPEN | Complete end-to-end verification and close differences for general / Post actions and statistics. |
| DOC-c4fbde47c5f5 | general / Sharing a post for approval | PARTIAL | Complete the documented sharing surface and post-restart history. |
| DOC-f0af617c9482 | general / Media library | OPEN | Complete end-to-end verification and close differences for general / Media library. |
| DOC-3829df855238 | general / Plugs | OPEN | Complete end-to-end verification and close differences for general / Plugs. |
| DOC-5110a867c65d | general / RSS auto-posting | OPEN | Complete end-to-end verification and close differences for general / RSS auto-posting. |
| DOC-dcbd68581f7d | general / Webhooks | PARTIAL | Subscription management, event delivery and receiver persistence remain unpaired. |
| DOC-3b1a53590a26 | general / Third-party integrations | OPEN | Complete end-to-end verification and close differences for general / Third-party integrations. |
| DOC-4572c1171dc0 | general / Video clipping | VERIFIED | Registered conversion and quota check only. Remote speech, model and rendering services remain unqualified. |
| DOC-fefe2d45c009 | general / Posting rules by platform | OPEN | Complete end-to-end verification and close differences for general / Posting rules by platform. |
| DELTA-ERASE | Purge stored media on deletion | VERIFIED | Controlled PostgreSQL, API route and 134-table logical restore acceptance. Live external merchant, object storage or physical device pairing remain separate. |

</details>

<details>
<summary>CW07 · 66 capabilities</summary>

| ID | Capability | Status | Remaining work |
| --- | --- | --- | --- |
| CP-12-01 | LinkedIn | PARTIAL | Complete end-to-end verification and close differences for LinkedIn. |
| CP-12-02 | LinkedIn organization pages | PARTIAL | Complete end-to-end verification and close differences for LinkedIn organization pages. |
| CP-12-03 | Facebook | PARTIAL | Complete end-to-end verification and close differences for Facebook. |
| CP-12-04 | Instagram | PARTIAL | Complete end-to-end verification and close differences for Instagram. |
| CP-12-05 | Threads | PARTIAL | Complete end-to-end verification and close differences for Threads. |
| CP-12-06 | X | PARTIAL | Complete end-to-end verification and close differences for X. |
| CP-12-07 | TikTok | PARTIAL | Complete end-to-end verification and close differences for TikTok. |
| CP-12-08 | YouTube | PARTIAL | Complete end-to-end verification and close differences for YouTube. |
| CP-12-09 | Pinterest | PARTIAL | Complete end-to-end verification and close differences for Pinterest. |
| CP-12-10 | Reddit | PARTIAL | Complete end-to-end verification and close differences for Reddit. |
| CP-12-11 | Bluesky | PARTIAL | Complete end-to-end verification and close differences for Bluesky. |
| CP-12-12 | Mastodon | PARTIAL | Require approved accounts, revocation and live-service reconciliation before provider credit. Failure disposition and recovery require operator review. |
| CP-12-13 | Discord | PARTIAL | Complete end-to-end verification and close differences for Discord. |
| CP-12-14 | Telegram | PARTIAL | Complete end-to-end verification and close differences for Telegram. |
| CP-12-15 | Google Business Profile | PARTIAL | Complete end-to-end verification and close differences for Google Business Profile. |
| CP-12-16 | WordPress | PARTIAL | Complete approved and revoked account, authorization, metrics, reconciliation and disconnection checks. Isolated posting is only one operation. |
| CP-12-17 | Medium | PARTIAL | Complete approved and revoked account, authorization, metrics, reconciliation and disconnection checks. Isolated posting is only one operation. |
| CP-12-18 | Hashnode | PARTIAL | Complete approved and revoked account, authorization, metrics, reconciliation and disconnection checks. Isolated posting is only one operation. |
| CP-12-19 | Dev.to | PARTIAL | Complete end-to-end verification and close differences for Dev.to. |
| CP-12-20 | Other discovered supported channels | PARTIAL | Complete approved and revoked account, authorization, metrics, reconciliation and disconnection checks. Isolated posting is only one operation. |
| CP-12-21 | Account connection | PARTIAL | Require approved accounts, revocation and live-service reconciliation before provider credit. Failure disposition and recovery require operator review. |
| CP-12-22 | OAuth authorization | PARTIAL | Require approved accounts, revocation and live-service reconciliation before provider credit. Failure disposition and recovery require operator review. |
| CP-12-23 | Account selection | PARTIAL | Complete end-to-end verification and close differences for Account selection. |
| CP-12-24 | Authorization renewal | PARTIAL | Complete end-to-end verification and close differences for Authorization renewal. |
| CP-12-25 | Account disconnection | PARTIAL | Verify approved and withdrawn external grants through receipts and insights. |
| CP-12-26 | Text publishing | PARTIAL | Require approved accounts, revocation and live-service reconciliation before provider credit. Failure disposition and recovery require operator review. |
| CP-12-27 | Image publishing | PARTIAL | Complete end-to-end verification and close differences for Image publishing. |
| CP-12-28 | Video publishing | PARTIAL | Complete end-to-end verification and close differences for Video publishing. |
| CP-12-29 | Carousel publishing | PARTIAL | Complete end-to-end verification and close differences for Carousel publishing. |
| CP-12-30 | Thread publishing | PARTIAL | Complete end-to-end verification and close differences for Thread publishing. |
| CP-12-31 | Scheduling | PARTIAL | Require approved accounts, revocation and live-service reconciliation before provider credit. Failure disposition and recovery require operator review. |
| CP-12-32 | Analytics | PARTIAL | Require approved accounts, revocation and live-service reconciliation before provider credit. Failure disposition and recovery require operator review. |
| CP-12-33 | Error recovery | PARTIAL | Require approved accounts, revocation and live-service reconciliation before provider credit. Failure disposition and recovery require operator review. |
| CP-12-34 | Rate limit handling | PARTIAL | Require approved accounts, revocation and live-service reconciliation before provider credit. Failure disposition and recovery require operator review. |
| CP-12-35 | Provider reconciliation | PARTIAL | Require approved accounts, revocation and live-service reconciliation before provider credit. Failure disposition and recovery require operator review. |
| DOC-2d96569c9fe7 | general / Connect a channel | OPEN | Complete end-to-end verification and close differences for general / Connect a channel. |
| DOC-a36b8317be24 | general / Manage a channel | OPEN | Complete end-to-end verification and close differences for general / Manage a channel. |
| DOC-73243877ef0f | general / Posting time slots | OPEN | Complete end-to-end verification and close differences for general / Posting time slots. |
| DOC-f837bc77db7e | general / Client groups and invite links | OPEN | Complete end-to-end verification and close differences for general / Client groups and invite links. |
| DOC-c1570862979e | general / Global vs per-channel content | OPEN | Complete end-to-end verification and close differences for general / Global vs per-channel content. |
| DOC-bab125fff715 | self-host / Provider API keys | OPEN | Complete end-to-end verification and close differences for self-host / Provider API keys. |
| DOC-f12b7179ae56 | self-host / X (Twitter) | OPEN | Complete end-to-end verification and close differences for self-host / X (Twitter). |
| DOC-bf87b97e49ff | self-host / LinkedIn | OPEN | Complete end-to-end verification and close differences for self-host / LinkedIn. |
| DOC-9d5ca87ee5bc | self-host / LinkedIn Page | OPEN | Complete end-to-end verification and close differences for self-host / LinkedIn Page. |
| DOC-62df01a99252 | self-host / Facebook | OPEN | Complete end-to-end verification and close differences for self-host / Facebook. |
| DOC-1acd777df258 | self-host / Instagram | OPEN | Complete end-to-end verification and close differences for self-host / Instagram. |
| DOC-6e0071be2558 | self-host / Threads | OPEN | Complete end-to-end verification and close differences for self-host / Threads. |
| DOC-54d26dd8e0f0 | self-host / Bluesky | OPEN | Complete end-to-end verification and close differences for self-host / Bluesky. |
| DOC-9c024a9df169 | self-host / Mastodon | OPEN | Complete end-to-end verification and close differences for self-host / Mastodon. |
| DOC-d87fa7d1d797 | self-host / Google My Business | OPEN | Complete end-to-end verification and close differences for self-host / Google My Business. |
| DOC-211f2f00ec47 | self-host / MeWe | OPEN | Complete end-to-end verification and close differences for self-host / MeWe. |
| DOC-764a769ef70a | self-host / Farcaster | OPEN | Complete end-to-end verification and close differences for self-host / Farcaster. |
| DOC-a76437846459 | self-host / YouTube | OPEN | Complete end-to-end verification and close differences for self-host / YouTube. |
| DOC-afebc0a7dc6b | self-host / TikTok | OPEN | Complete end-to-end verification and close differences for self-host / TikTok. |
| DOC-40d40f1df2b4 | self-host / Reddit | OPEN | Complete end-to-end verification and close differences for self-host / Reddit. |
| DOC-0be3c7aba573 | self-host / Pinterest | OPEN | Complete end-to-end verification and close differences for self-host / Pinterest. |
| DOC-52ba420ac02a | self-host / Discord | OPEN | Complete end-to-end verification and close differences for self-host / Discord. |
| DOC-cbc9173cf43d | self-host / Slack | PARTIAL | Requires a test workspace, connection, receipt lookup, analytics and grant revocation. |
| DOC-ebf086169042 | self-host / Telegram | OPEN | Complete end-to-end verification and close differences for self-host / Telegram. |
| DOC-6044e24109c5 | self-host / Dribbble | OPEN | Complete end-to-end verification and close differences for self-host / Dribbble. |
| DOC-f3489d254d5c | self-host / Skool | OPEN | Complete end-to-end verification and close differences for self-host / Skool. |
| DOC-a88050a477ca | self-host / Whop | OPEN | Complete end-to-end verification and close differences for self-host / Whop. |
| DOC-846cb9df6b7b | self-host / Tumblr | OPEN | Complete end-to-end verification and close differences for self-host / Tumblr. |
| DELTA-RENEW | Expose channel refresh requirements | PARTIAL | Exercise true and false reconnectSuggested states across OAuth token expiry and page-selection workflows. |
| DELTA-MOLT | Reconnect existing Moltbook accounts | OPEN | Complete end-to-end verification and close differences for Reconnect existing Moltbook accounts. |
| DELTA-META | Handle provider-requested disconnection | OPEN | Complete end-to-end verification and close differences for Handle provider-requested disconnection. |

</details>

<details>
<summary>CW08 · 124 capabilities</summary>

| ID | Capability | Status | Remaining work |
| --- | --- | --- | --- |
| CP-15-01 | AI post generation | PARTIAL | Complete end-to-end verification and close differences for AI post generation. |
| CP-15-02 | AI rewriting | PARTIAL | Complete end-to-end verification and close differences for AI rewriting. |
| CP-15-03 | AI translation | PARTIAL | Complete end-to-end verification and close differences for AI translation. |
| CP-15-04 | AI content adaptation | PARTIAL | Complete end-to-end verification and close differences for AI content adaptation. |
| CP-15-05 | Platform-specific generation | PARTIAL | Complete end-to-end verification and close differences for Platform-specific generation. |
| CP-15-06 | Brand voice | PARTIAL | Complete end-to-end verification and close differences for Brand voice. |
| CP-15-07 | Hashtag generation | PARTIAL | Complete end-to-end verification and close differences for Hashtag generation. |
| CP-15-08 | Content repurposing | PARTIAL | Assess output fidelity across languages with approved models. |
| CP-15-09 | Thread generation | PARTIAL | Complete end-to-end verification and close differences for Thread generation. |
| CP-15-10 | Campaign generation | PARTIAL | Isolated local model protocol and Cloud approval boundary only. Model quality and external provider delivery remain unqualified. |
| CP-15-11 | AI content calendar | OPEN | Complete end-to-end verification and close differences for AI content calendar. |
| CP-15-12 | AI image generation integrations | OPEN | Complete end-to-end verification and close differences for AI image generation integrations. |
| CP-15-13 | AI video generation integrations | OPEN | Complete end-to-end verification and close differences for AI video generation integrations. |
| CP-15-14 | AI video clipping integrations | PARTIAL | Verify explicit transfer consent, draft retention on failure and external processing. |
| CP-15-15 | Content recommendations | PARTIAL | Evaluate usefulness on representative campaigns. |
| CP-15-16 | Performance insights | OPEN | Complete end-to-end verification and close differences for Performance insights. |
| CP-15-17 | Agent-assisted scheduling | OPEN | Complete end-to-end verification and close differences for Agent-assisted scheduling. |
| CP-16-01 | Account overview | VERIFIED | Google Business Profile and Threads isolated responses only. No live grant or other platform qualification. |
| CP-16-02 | Audience growth | OPEN | Complete end-to-end verification and close differences for Audience growth. |
| CP-16-03 | Engagement | PARTIAL | Latest public counters for the confirmation cohort. No vendor period reconciliation or authorized live receipt. |
| CP-16-04 | Impressions | OPEN | Complete end-to-end verification and close differences for Impressions. |
| CP-16-05 | Reach | OPEN | Complete end-to-end verification and close differences for Reach. |
| CP-16-06 | Clicks | VERIFIED | Controlled provider responses only. Reconnect-required grants return no cached totals. Service tests cover rejected credentials and stale refresh. No production account access. |
| CP-16-07 | Content performance | PARTIAL | Latest public counters for the confirmation cohort. No vendor period reconciliation or authorized live receipt. |
| CP-16-08 | Platform comparisons | OPEN | Complete end-to-end verification and close differences for Platform comparisons. |
| CP-16-09 | Historical trends | VERIFIED | Controlled provider responses only. Reconnect-required grants return no cached totals. Service tests cover rejected credentials and stale refresh. No production account access. |
| CP-16-10 | Publishing frequency | PARTIAL | Counts use local confirmation timestamps. Vendor period reconciliation and authorized account evidence remain open. |
| CP-16-11 | Campaign analytics | OPEN | Complete end-to-end verification and close differences for Campaign analytics. |
| CP-16-12 | Best-performing content | PARTIAL | Public Mastodon counters only. A vendor period report and authorized live receipt remain outstanding. |
| CP-16-13 | Recommended publishing times | OPEN | Complete end-to-end verification and close differences for Recommended publishing times. |
| CP-16-14 | CSV exports | PARTIAL | Complete end-to-end verification and close differences for CSV exports. |
| CP-16-15 | PDF reports | PARTIAL | Complete end-to-end verification and close differences for PDF reports. |
| CP-16-16 | Client reports | PARTIAL | Latest public counters for the confirmation cohort. No vendor period reconciliation or authorized live receipt. |
| CP-16-17 | Website attribution | PARTIAL | Verify external landing-page beacon ingestion and multi-touch attribution reports. |
| CP-16-18 | Campaign tracking | PARTIAL | Compare campaign tracking totals against live destination analytics. |
| CP-16-19 | UTM management | PARTIAL | Connect composer auto-UTM link builder and shortlink roundtrip. |
| CP-16-20 | Landing page performance | PARTIAL | Qualify real destination traffic telemetry and period exports. |
| CP-16-21 | Conversion analytics | PARTIAL | Reconcile conversion totals with external checkout or goal webhooks. |
| CP-15-X01 | Metering and quota reservations | VERIFIED | Isolated local model protocol and Cloud approval boundary only. Model quality and external provider delivery remain unqualified. |
| CP-15-X02 | Customer-selected provider and opt-in transfer | PARTIAL | Complete end-to-end verification and close differences for Customer-selected provider and opt-in transfer. |
| CP-15-X03 | Publish only approved content | VERIFIED | Isolated local model protocol and Cloud approval boundary only. Model quality and external provider delivery remain unqualified. |
| CP-16-X01 | Preserve missing observations separately from zero | PARTIAL | Latest public counters for the confirmation cohort. No vendor period reconciliation or authorized live receipt. |
| DOC-2ef4a47a6ee8 | general / Analytics | VERIFIED | Google Business Profile and Threads isolated responses only. No live grant or other platform qualification. |
| DOC-122ae3d123b0 | general / The AI agent | OPEN | Complete end-to-end verification and close differences for general / The AI agent. |
| DOC-d935e822fb1e | public-api / API Overview | VERIFIED | Scoped Public API v1 invocation and revocation parity verified on isolated stacks. Live external provider actions remain separate. |
| DOC-05d31bf7806c | public-api / List Integrations | VERIFIED | Only the scoped v1 invocation qualifies. No paid clipping or real publishing. |
| DOC-b0694c529b4e | public-api / List Groups (Customers) | VERIFIED | Only the scoped v1 invocation qualifies. No paid clipping or real publishing. |
| DOC-748586afa85c | public-api / Connect Channel (OAuth) | OPEN | Complete end-to-end verification and close differences for public-api / Connect Channel (OAuth). |
| DOC-3b37d6195f33 | public-api / Connect Channel (Link) | VERIFIED | Local scoped API operation only. No external account connection or real publishing. |
| DOC-d44055d1c7ba | public-api / Get Settings &amp; Tools | VERIFIED | Discovery only. Schema values, tool execution and provider delivery require separate tests. |
| DOC-e9339bb3b17e | public-api / Trigger a Tool | PARTIAL | Execute a live provider tool method against an authorized test account. |
| DOC-cb9c2113174e | public-api / Delete Channel | VERIFIED | Scoped Public API v1 invocation and revocation parity verified on isolated stacks. Live external provider actions remain separate. |
| DOC-bc51f0a42f7d | public-api / Check Connection | VERIFIED | Only the scoped v1 invocation qualifies. No paid clipping or real publishing. |
| DOC-652679978a55 | public-api / Get Connected Account | VERIFIED | Only the scoped v1 invocation qualifies. No paid clipping or real publishing. |
| DOC-23dd07ff89cc | public-api / Find Available Slot | VERIFIED | Scoped Public API v1 invocation and revocation parity verified on isolated stacks. Live external provider actions remain separate. |
| DOC-311812d68ca0 | public-api / List Posts | VERIFIED | Only the scoped v1 invocation qualifies. No paid clipping or real publishing. |
| DOC-0d19ea45b784 | public-api / Create Post | VERIFIED | Only the scoped v1 invocation qualifies. No paid clipping or real publishing. |
| DOC-2443666ca576 | public-api / Delete Post | VERIFIED | Local scoped API operation only. No external account connection or real publishing. |
| DOC-24bf13d503f7 | public-api / Delete Post by Group | VERIFIED | One draft per group. Multi-item cascades untested. |
| DOC-a3ebd2bc6b8f | public-api / Get Missing Content | PARTIAL | Verify populated results and resolution on a nonempty case. |
| DOC-7440a206ff2f | public-api / Update Release ID | VERIFIED | Scoped Public API v1 invocation and revocation parity verified on isolated stacks. Live external provider actions remain separate. |
| DOC-3ffdbd4486f4 | public-api / Change Post Status | VERIFIED | Scoped Public API v1 invocation and revocation parity verified on isolated stacks. Live external provider actions remain separate. |
| DOC-bda44bbbf4b3 | public-api / Update Post Settings | VERIFIED | Scoped Public API v1 invocation and revocation parity verified on isolated stacks. Live external provider actions remain separate. |
| DOC-6079486174e9 | public-api / Update Post Attachments | OPEN | Complete end-to-end verification and close differences for public-api / Update Post Attachments. |
| DOC-69fbf21d27fb | public-api / Platform Analytics | VERIFIED | Only the scoped v1 invocation qualifies. No paid clipping or real publishing. |
| DOC-0649825c2e74 | public-api / Post Analytics | PARTIAL | Compare nonempty published metrics with authorized provider data. |
| DOC-c04bf1d35410 | public-api / List Notifications | VERIFIED | Scoped pagination only. Delivery and retention have separate requirements. |
| DOC-62da0b02d864 | public-api / Upload File | VERIFIED | Only the scoped v1 invocation qualifies. No paid clipping or real publishing. |
| DOC-03636c9f2f9b | public-api / Upload from URL | OPEN | Complete end-to-end verification and close differences for public-api / Upload from URL. |
| DOC-80dea0ebe89d | public-api / Media Status | VERIFIED | Only the scoped v1 invocation qualifies. No paid clipping or real publishing. |
| DOC-19e77c571afd | public-api / List Media | VERIFIED | Only the scoped v1 invocation qualifies. No paid clipping or real publishing. |
| DOC-05b899e0fa6b | public-api / Generate Video | OPEN | Complete end-to-end verification and close differences for public-api / Generate Video. |
| DOC-2d620e8eb20b | public-api / Video Function | OPEN | Complete end-to-end verification and close differences for public-api / Video Function. |
| DOC-e9ca42e52f29 | public-api / Start a Clipping | OPEN | Complete end-to-end verification and close differences for public-api / Start a Clipping. |
| DOC-d2694872abf2 | public-api / Get a Clipping | VERIFIED | Only the scoped v1 invocation qualifies. No paid clipping or real publishing. |
| DOC-d1e83d12a817 | public-api / List Clippings | VERIFIED | Only the scoped v1 invocation qualifies. No paid clipping or real publishing. |
| DOC-a5cfd9df5040 | public-api / X (Twitter) Settings | VERIFIED | Discovery only. Schema values, tool execution and provider delivery require separate tests. |
| DOC-b515bb72b7b4 | public-api / LinkedIn Settings | VERIFIED | Discovery only. Schema values, tool execution and provider delivery require separate tests. |
| DOC-d2c50658c368 | public-api / LinkedIn Page Settings | VERIFIED | Discovery only. Schema values, tool execution and provider delivery require separate tests. |
| DOC-749194083998 | public-api / Facebook Settings | VERIFIED | Discovery only. Schema values, tool execution and provider delivery require separate tests. |
| DOC-8eab2bca882b | public-api / Instagram Settings | VERIFIED | Discovery only. Schema values, tool execution and provider delivery require separate tests. |
| DOC-be8bca4437b4 | public-api / Instagram Standalone Settings | VERIFIED | Discovery only. Schema values, tool execution and provider delivery require separate tests. |
| DOC-d85ced7b2cdc | public-api / Threads Settings | VERIFIED | Discovery only. Schema values, tool execution and provider delivery require separate tests. |
| DOC-c8d46e374dda | public-api / Bluesky Settings | VERIFIED | Discovery only. Schema values, tool execution and provider delivery require separate tests. |
| DOC-cfd8b9891165 | public-api / Mastodon Settings | VERIFIED | Discovery only. Schema values, tool execution and provider delivery require separate tests. |
| DOC-3b71a4968591 | public-api / Warpcast (Farcaster) Settings | VERIFIED | Discovery only. Schema values, tool execution and provider delivery require separate tests. |
| DOC-6dd4d00e4b7c | public-api / Nostr Settings | VERIFIED | Discovery only. Schema values, tool execution and provider delivery require separate tests. |
| DOC-93de331dbf07 | public-api / VK Settings | VERIFIED | Discovery only. Schema values, tool execution and provider delivery require separate tests. |
| DOC-1cd8f5f3a053 | public-api / YouTube Settings | VERIFIED | Discovery only. Schema values, tool execution and provider delivery require separate tests. |
| DOC-3050e0f8affb | public-api / TikTok Settings | VERIFIED | Discovery only. Schema values, tool execution and provider delivery require separate tests. |
| DOC-e06898745ba5 | public-api / Reddit Settings | VERIFIED | Discovery only. Schema values, tool execution and provider delivery require separate tests. |
| DOC-e74ef7fdad01 | public-api / Lemmy Settings | VERIFIED | Discovery only. Schema values, tool execution and provider delivery require separate tests. |
| DOC-ec0c70ca912d | public-api / Pinterest Settings | VERIFIED | Discovery only. Schema values, tool execution and provider delivery require separate tests. |
| DOC-b36f8e13a7b7 | public-api / Discord Settings | VERIFIED | Discovery only. Schema values, tool execution and provider delivery require separate tests. |
| DOC-cccf1b02161a | public-api / Slack Settings | VERIFIED | Discovery only. Schema values, tool execution and provider delivery require separate tests. |
| DOC-af671de0d902 | public-api / Telegram Settings | VERIFIED | Discovery only. Schema values, tool execution and provider delivery require separate tests. |
| DOC-b64d55b11dc8 | public-api / Dribbble Settings | VERIFIED | Discovery only. Schema values, tool execution and provider delivery require separate tests. |
| DOC-0aff852dd6fa | public-api / Medium Settings | VERIFIED | Discovery only. Schema values, tool execution and provider delivery require separate tests. |
| DOC-11f80e809866 | public-api / Dev.to Settings | VERIFIED | Discovery only. Schema values, tool execution and provider delivery require separate tests. |
| DOC-dd60c4253c9f | public-api / Hashnode Settings | VERIFIED | Discovery only. Schema values, tool execution and provider delivery require separate tests. |
| DOC-8617f4e870e2 | public-api / WordPress Settings | VERIFIED | Discovery only. Schema values, tool execution and provider delivery require separate tests. |
| DOC-3b188137b395 | public-api / Listmonk Settings | VERIFIED | Discovery only. Schema values, tool execution and provider delivery require separate tests. |
| DOC-25341748df2d | public-api / Google My Business Settings | VERIFIED | Discovery only. Schema values, tool execution and provider delivery require separate tests. |
| DOC-a1faba531af0 | public-api / Whop Settings | VERIFIED | Discovery only. Schema values, tool execution and provider delivery require separate tests. |
| DOC-5b4fb9fc51f1 | public-api / Skool Settings | VERIFIED | Discovery only. Schema values, tool execution and provider delivery require separate tests. |
| DOC-5e8acf77f9dd | public-api / Kick Settings | PARTIAL | Qualify the required discriminator with client payloads and confirm provider compatibility. |
| DOC-285035468909 | public-api / Twitch Settings | VERIFIED | Discovery only. Schema values, tool execution and provider delivery require separate tests. |
| DOC-768df19cf764 | public-api / Moltbook Settings | VERIFIED | Discovery only. Schema values, tool execution and provider delivery require separate tests. |
| DOC-fbdbb0e93f65 | public-api / MeWe Settings | VERIFIED | Discovery only. Schema values, tool execution and provider delivery require separate tests. |
| DOC-ef3752f70cea | public-api / Tumblr Settings | VERIFIED | Discovery only. Schema values, tool execution and provider delivery require separate tests. |
| DOC-ea153fee8c79 | cli / Introduction | VERIFIED | Scoped invocation only. Independent desktop, extension, third-party hosts and full cross-client workflows remain separate. |
| DOC-5933e9d6e8b6 | cli / Authentication | VERIFIED | Scoped invocation only. Independent desktop, extension, third-party hosts and full cross-client workflows remain separate. |
| DOC-383ef249201c | cli / Managing Posts | VERIFIED | Scoped invocation only. Independent desktop, extension, third-party hosts and full cross-client workflows remain separate. |
| DOC-a12634c55e6b | cli / Integrations | VERIFIED | Scoped invocation only. Independent desktop, extension, third-party hosts and full cross-client workflows remain separate. |
| DOC-ba9686035963 | cli / Analytics | VERIFIED | Scoped invocation only. Independent desktop, extension, third-party hosts and full cross-client workflows remain separate. |
| DOC-71332b0329ab | cli / Media Upload | VERIFIED | Scoped invocation only. Independent desktop, extension, third-party hosts and full cross-client workflows remain separate. |
| DOC-47f228c58794 | cli / Clipping | VERIFIED | Only the scoped v1 invocation qualifies. No paid clipping or real publishing. |
| DOC-e220c88d6515 | cli / Platform Examples | OPEN | Complete end-to-end verification and close differences for cli / Platform Examples. |
| DOC-ff3fe2b66612 | mcp / Introduction | VERIFIED | Scoped invocation only. Independent desktop, extension, third-party hosts and full cross-client workflows remain separate. |
| DOC-c838641fbfa9 | mcp / Client Setup | VERIFIED | Scoped invocation only. Independent desktop, extension, third-party hosts and full cross-client workflows remain separate. |
| DOC-1f4a7738735a | mcp / Tools Reference | VERIFIED | Scoped invocation only. Independent desktop, extension, third-party hosts and full cross-client workflows remain separate. |
| DOC-0f07d84d89fc | mcp / Examples | VERIFIED | Scoped invocation only. Independent desktop, extension, third-party hosts and full cross-client workflows remain separate. |
| DELTA-MCP | Single-platform agent endpoints | OPEN | Complete end-to-end verification and close differences for Single-platform agent endpoints. |
| DELTA-INSTA | Instagram freshness after reconnect | OPEN | Complete end-to-end verification and close differences for Instagram freshness after reconnect. |

</details>

<details>
<summary>CW09 · 15 capabilities</summary>

| ID | Capability | Status | Remaining work |
| --- | --- | --- | --- |
| CP-20-01 | Native scheduling | PARTIAL | Paired recovery with the original service, real delivery and cross-platform qualification remain open. |
| CP-20-02 | Media processing | PARTIAL | No original-to-native paired recovery or production cutover. Local engineering evidence only. |
| CP-20-03 | Background execution | PARTIAL | Paired recovery with the original service, real delivery and cross-platform qualification remain open. |
| CP-20-04 | Desktop integration | PARTIAL | Paired recovery with the original service, real delivery and cross-platform qualification remain open. |
| CP-20-05 | Local storage | PARTIAL | Paired recovery with the original service, real delivery and cross-platform qualification remain open. |
| CP-20-06 | Performance-sensitive components | PARTIAL | Benchmark end-to-end cutover parity against TypeScript workers. |
| CP-20-07 | CLI | PARTIAL | No original-to-native paired recovery or production cutover. Local engineering evidence only. |
| CP-20-08 | MCP | PARTIAL | No original-to-native paired recovery or production cutover. Local engineering evidence only. |
| CP-05-X01 | Postral Cloud | PARTIAL | Complete live providers, merchant sandbox, public domain and production ops. |
| CP-05-X02 | Postral Community | PARTIAL | Resolve AGPL corresponding-source distribution rights (CG31) and clean VM Compose upgrade. |
| CP-05-X03 | Postral Desktop | PARTIAL | Complete code signing, notarization and interactive GUI stress testing. |
| CP-05-X04 | Postral Mobile | BLOCKED_EXTERNAL | Confirm mobile source rights and device testing. |
| CP-05-X05 | Postral Developer Platform | PARTIAL | Publish versioned packages and qualify third-party OAuth apps externally. |
| CP-05-X06 | Cloud and self-hosted client pairing | VERIFIED | Controlled PostgreSQL, API route and 134-table logical restore acceptance. Live external merchant, object storage or physical device pairing remain separate. |
| CP-05-X07 | Single scheduler authority per job | VERIFIED | Controlled PostgreSQL, API route and 134-table logical restore acceptance. Live external merchant, object storage or physical device pairing remain separate. |

</details>

<details>
<summary>CW10 · 77 capabilities</summary>

| ID | Capability | Status | Remaining work |
| --- | --- | --- | --- |
| CP-11-01 | 10 paying customers | PARTIAL | Validate assumptions against quotes and operating measurements. |
| CP-11-02 | 100 paying customers | PARTIAL | Validate assumptions against quotes and operating measurements. |
| CP-11-03 | 1,000 paying customers | PARTIAL | Validate assumptions against quotes and operating measurements. |
| CP-11-04 | 10,000 paying customers | PARTIAL | Validate assumptions against quotes and operating measurements. |
| CP-11-05 | 100,000 paying customers | PARTIAL | Validate assumptions against quotes and operating measurements. |
| CP-11-06 | Compute | PARTIAL | Validate assumptions against quotes and operating measurements. |
| CP-11-07 | PostgreSQL | PARTIAL | Validate assumptions against quotes and operating measurements. |
| CP-11-08 | Background workers | PARTIAL | Validate assumptions against quotes and operating measurements. |
| CP-11-09 | Queue infrastructure | PARTIAL | Validate assumptions against quotes and operating measurements. |
| CP-11-10 | Media storage | PARTIAL | Validate assumptions against quotes and operating measurements. |
| CP-11-11 | Bandwidth | PARTIAL | Validate assumptions against quotes and operating measurements. |
| CP-11-12 | AI inference | PARTIAL | Validate assumptions against quotes and operating measurements. |
| CP-11-13 | Video processing | PARTIAL | Validate assumptions against quotes and operating measurements. |
| CP-11-14 | Social provider APIs | PARTIAL | Validate assumptions against quotes and operating measurements. |
| CP-11-15 | Email | PARTIAL | Validate assumptions against quotes and operating measurements. |
| CP-11-16 | Payment processing | PARTIAL | Validate assumptions against quotes and operating measurements. |
| CP-11-17 | Monitoring | PARTIAL | Validate assumptions against quotes and operating measurements. |
| CP-11-18 | Backups | PARTIAL | Validate assumptions against quotes and operating measurements. |
| CP-11-19 | Customer support | PARTIAL | Validate assumptions against quotes and operating measurements. |
| CP-11-20 | Monthly recurring revenue | PARTIAL | Validate assumptions against quotes and operating measurements. |
| CP-11-21 | Annual recurring revenue | PARTIAL | Validate assumptions against quotes and operating measurements. |
| CP-11-22 | Cost per customer | PARTIAL | Validate assumptions against quotes and operating measurements. |
| CP-11-23 | Estimated gross margin | PARTIAL | Validate assumptions against quotes and operating measurements. |
| CP-11-24 | Break-even assumptions | PARTIAL | Validate assumptions against quotes and operating measurements. |
| CP-11-25 | Infrastructure scaling thresholds | PARTIAL | Validate assumptions against quotes and operating measurements. |
| CP-11-26 | Expensive customer behavior | PARTIAL | Validate assumptions against quotes and operating measurements. |
| CP-11-27 | Free trial exposure | PARTIAL | Validate assumptions against quotes and operating measurements. |
| CP-19-01 | Durable scheduling | PARTIAL | Isolated database and synthetic transport. A live second host, provider lookup and reconciliation drill remain open. |
| CP-19-02 | Background workers | PARTIAL | Repeat with sustained writes and cross-host recovery during a job. Verify exactly one reconciled outcome. |
| CP-19-03 | Retry policies | PARTIAL | A standby service on an independent host and production recovery measurements remain open. |
| CP-19-04 | Duplicate prevention | PARTIAL | Isolated database and synthetic transport. A live second host, provider lookup and reconciliation drill remain open. |
| CP-19-05 | Provider reconciliation | PARTIAL | Isolated database and synthetic transport. A live second host, provider lookup and reconciliation drill remain open. |
| CP-19-06 | Database backups | PARTIAL | Complete end-to-end verification and close differences for Database backups. |
| CP-19-07 | Restore verification | PARTIAL | Complete end-to-end verification and close differences for Restore verification. |
| CP-19-08 | Media durability | PARTIAL | Cross-host recovery during a real job and reconciliation of external side effects remain open. |
| CP-19-09 | Service health checks | PARTIAL | Repeat with sustained writes and cross-host recovery during a job. Verify exactly one reconciled outcome. |
| CP-19-10 | Monitoring | PARTIAL | Repeat with sustained writes and cross-host recovery during a job. Verify exactly one reconciled outcome. |
| CP-19-11 | Operational logging | PARTIAL | Complete end-to-end verification and close differences for Operational logging. |
| CP-19-12 | Error reporting | OPEN | Complete end-to-end verification and close differences for Error reporting. |
| CP-19-13 | Capacity planning | PARTIAL | Repeat with sustained writes and cross-host recovery during a job. Verify exactly one reconciled outcome. |
| CP-19-14 | Deployment rollback | PARTIAL | Rehearse multi-host blue/green deployment rollback under live traffic. |
| CP-19-15 | Database migrations | PARTIAL | Complete end-to-end verification and close differences for Database migrations. |
| CP-19-16 | Tenant isolation | PARTIAL | Complete end-to-end verification and close differences for Tenant isolation. |
| CP-19-17 | Customer data export | PARTIAL | Same-host restore checked. Cross-host export recovery with a closed browser remains open. |
| CP-19-18 | Customer data deletion | PARTIAL | Personal Cloud trials only. Excludes paid, shared, connected or invitation-bearing accounts and workloads with dispatch history. Cross-host erasure and backup expiry remain open. |
| CP-11-X01 | Scale and gross margin model | PARTIAL | Validate assumptions against quotes and operating measurements. |
| CP-11-X02 | Free trial exposure | PARTIAL | Validate assumptions against quotes and operating measurements. |
| CP-11-X03 | Heavy customer sensitivity | PARTIAL | Validate assumptions against quotes and operating measurements. |
| CP-19-X01 | Always-on host with customer device offline | BLOCKED_EXTERNAL | Authorized persistent execution host required for an actual offline-client run. |
| CP-19-X02 | Service objectives and rollback drill | PARTIAL | Complete end-to-end verification and close differences for Service objectives and rollback drill. |
| CP-21-X01 | Hosted verification on public runners | VERIFIED | One-day expiration recorded in the GitHub API. No signed install, physical clone test, or claim of observed deletion. |
| CP-21-X02 | Recovery and storage discipline | VERIFIED | One-day expiration recorded in the GitHub API. No signed install, physical clone test, or claim of observed deletion. |
| DOC-3119afc1ea64 | self-host / Installation options | OPEN | Complete end-to-end verification and close differences for self-host / Installation options. |
| DOC-ce23f8edd2be | self-host / System Requirements | OPEN | Complete end-to-end verification and close differences for self-host / System Requirements. |
| DOC-231335ac2eca | self-host / How it works | OPEN | Complete end-to-end verification and close differences for self-host / How it works. |
| DOC-f4cec2232a12 | self-host / Docker Compose | OPEN | Complete end-to-end verification and close differences for self-host / Docker Compose. |
| DOC-f79c0ef01e78 | self-host / Docker | OPEN | Complete end-to-end verification and close differences for self-host / Docker. |
| DOC-55d785804264 | self-host / Helm | OPEN | Complete end-to-end verification and close differences for self-host / Helm. |
| DOC-e04e2d76bfbd | self-host / Dev Container | OPEN | Complete end-to-end verification and close differences for self-host / Dev Container. |
| DOC-ecd7a289b22d | self-host / Development Environment | OPEN | Complete end-to-end verification and close differences for self-host / Development Environment. |
| DOC-960e2ccbe164 | self-host / Migration to Temporal | OPEN | Complete end-to-end verification and close differences for self-host / Migration to Temporal. |
| DOC-5678c010e412 | self-host / Configuration Reference | OPEN | Complete end-to-end verification and close differences for self-host / Configuration Reference. |
| DOC-ac1f0df1da6c | self-host / Docker Compose Configuration | OPEN | Complete end-to-end verification and close differences for self-host / Docker Compose Configuration. |
| DOC-4447be0911a4 | self-host / Email Notifications | OPEN | Complete end-to-end verification and close differences for self-host / Email Notifications. |
| DOC-995462570298 | self-host / Uploads &amp; Storage | OPEN | Complete end-to-end verification and close differences for self-host / Uploads &amp; Storage. |
| DOC-7ce460f7a255 | self-host / R2 Configuration | OPEN | Complete end-to-end verification and close differences for self-host / R2 Configuration. |
| DOC-4d88dba1c170 | self-host / OIDC Configuration | OPEN | Complete end-to-end verification and close differences for self-host / OIDC Configuration. |
| DOC-3fd790eda6c5 | self-host / Token Encryption | OPEN | Complete end-to-end verification and close differences for self-host / Token Encryption. |
| DOC-6a9e5d9c1c20 | self-host / Image and video editing (Polotno) | OPEN | Complete end-to-end verification and close differences for self-host / Image and video editing (Polotno). |
| DOC-f97eee6f9087 | self-host / Video clipping | PARTIAL | Retry occurred on one isolated host. Verify independent recovery during processing on another host. |
| DOC-11834be2ca1b | self-host / Browser extension | OPEN | Complete end-to-end verification and close differences for self-host / Browser extension. |
| DOC-abedc77264bd | self-host / Caddy | OPEN | Complete end-to-end verification and close differences for self-host / Caddy. |
| DOC-e86cacac6482 | self-host / Nginx | OPEN | Complete end-to-end verification and close differences for self-host / Nginx. |
| DOC-6329bf09f1e6 | self-host / Traefik + Docker Compose | OPEN | Complete end-to-end verification and close differences for self-host / Traefik + Docker Compose. |
| DOC-20ee3bb16d14 | self-host / WebSockets, HMR, and Dev Tunnels | OPEN | Complete end-to-end verification and close differences for self-host / WebSockets, HMR, and Dev Tunnels. |
| DOC-06751e920c87 | self-host / Self-Host Gotchas | OPEN | Complete end-to-end verification and close differences for self-host / Self-Host Gotchas. |
| DOC-64dbe5c342f4 | self-host / Self-hosting the CLI auth server | OPEN | Complete end-to-end verification and close differences for self-host / Self-hosting the CLI auth server. |

</details>

Input digest `26a87f1a1a29`. Regenerate with `python -B commercial/report.py` and check for drift with `python -B commercial/report.py --check`.
