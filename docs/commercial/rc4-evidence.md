# RC4 implementation evidence

[Continuation review](rc4-review.md) · [All obligations](execution.jsonl) · [Original incomplete cohort](rc4-queue.jsonl) · [Publishing qualification](rc4-providers.json)

## Workspace and developer clients

The [Cloud run at 6b3c0fa7](https://github.com/TheHalfmoon/Postral/actions/runs/53196236915) and [application checks](https://github.com/TheHalfmoon/Postral/actions/runs/53196240377) used disposable accounts. No operational access is implied.

- **CG22** passed its isolated round-trip and withdrawal condition. [The test](../../commercial/stack/shared_clients.py) denied consent before approval, retried draft creation and denied a foreign decision. API, SDK, installed CLI and MCP read one draft before and after service and database restart. The owner approved in Cloud. All four clients then read the same queued post and returned 401 after withdrawal. A repeated schedule failed. SQL joined the owner, channel, revision and decision to exactly one held dispatch without a receipt. Independent review confirmed the narrow read and revocation scope. Clients did not each approve or deliver.
- [Browser journey](../../commercial/browser/journeys.cjs) ran in English and Arabic at 375 and 1366 pixels. It rejected foreign or malformed imports and used an explicit confirmation for the built offline popup's Threads draft. File-based Chromium testing leaves installed extension behavior, X handoff and acquired popup equivalence outstanding. See the [earlier run](https://github.com/TheHalfmoon/Postral/actions/runs/53195695375).
- Two editors and a reviewer exercised the stale-save conflict. The rejected text and newer revision remained distinguishable. Keyboard restore did not write until explicit save. [Mounted checks](https://github.com/TheHalfmoon/Postral/actions/runs/53194683874) cover changed authority. Full revision browsing and restoration remain open.
- **CG29** stays open. The [support drill](support.md) recorded agreement once, closed the incident and withdrew operator access. A staffed private escalation with measured response and real communication remains outstanding. Unconfirmed closure must remain distinguishable from agreement.
- The [RC3 evidence](rc3-evidence.md) also supports limited credit for calendar movement, campaign drafts, shared contribution approval and separate brands. Their broader registered workflows remain incomplete.

## Billing qualification

The browser compared the trial to server allowances, validated a first-month estimate, refused reuse on another plan and checked unchanged subscription data. Controller tests reject another member, caller-supplied discounts, malformed policies, invalid rates, future and expired windows. For a private preview only, set `POSTRAL_PREVIEW_OFFER` to one JSON object with the active catalog `version`, `plan`, `cycle`, uppercase `code`, integer `percent` from 1 to 99 and UTC timestamps `starts` inclusive and `ends` exclusive. The calculation rounds the discount down to whole cents. Omit the setting to disable offers. The hosted example is confined to the check process. There is no redemption or financial effect.

The browser also exercised isolated invoices, receipts, upgrade, downgrade, renewal, grace, refund, cancellation and duplicate notifications. Annual prices remain unset. Merchant reconciliation, verified issuer documents, signed provider events in a merchant sandbox, offer redemption and settlement remain unqualified. [Payment boundaries](../../commercial/payment/README.md) remain in force. Checkout and live publishing stay disabled.

## Independent register review

- CP-16-01 and DOC-2ef4a47a6ee8 have separate decisions for the same fixed-period condition. [Hosted browser evidence](https://github.com/TheHalfmoon/Postral/actions/runs/53191736855) and the RC4 rerun compare Google Business Profile clicks (28), a measured zero, a missing reading and a matching CSV. Threads current and prior totals include 150 versus 90 and 35 versus zero. Reconnection changes the account readings. Expiration removes stale results and download access. These are recorded provider boundaries.
- PR-REL-1903 has [two-day recurrence evidence](https://github.com/TheHalfmoon/Postral/actions/runs/53191741638) in the retained schedule. Concurrent and interrupted recurrence need separate tests.
- PR-SYS-2201, 2214, 2215 and 2220 use the [Cloud checks](../../commercial/stack/check.py) for web sessions and worker health. PR-SYS-2213 uses [logical restore](../../commercial/db/restore.sh) in [engineering](https://github.com/TheHalfmoon/Postral/actions/runs/53191732182). These tests do not yet demonstrate resumed two-member isolation on a separate clean deployment.

- DOC-71de4ba9aff4 uses the retained [membership sequence](../../commercial/stack/paired.py) including the shared calendar, owner readback and rejected post-removal access. The [original paired pass](https://github.com/TheHalfmoon/Postral/actions/runs/53191741638) captured both PR-FUNC-1606 and teamRestart.
- [Campaign transaction checks](../../commercial/db/campaign-test.cjs), Cloud image isolation, member contribution and browser campaign checks substantiate limited coverage of 2512, 2514, 2623 and 2819. [Native agent protocol tests](../../tools/test-agents.mjs) cover local MCP boundaries in 2826.

## Observed customer screens and sustained workload

[Cloud run 53196858276](https://github.com/TheHalfmoon/Postral/actions/runs/53196858276) captured the real Next application using isolated test accounts and masked inputs. Compare [English desktop](../../evidence/P20/rc4-en-1366-conflict.png), [Arabic phone width](../../evidence/P20/rc4-ar-375-conflict.png) and the [mobile quote](../../evidence/P20/rc4-en-375-offer.png). The colored input mask is applied in the capture harness. In the retained design, moving between drafts and the queue required scrolling beyond the subscription and team panels. RC4 adds a keyboard-accessible owner navigation bar. The conflict view keeps the saved version above the unsaved copy in both languages.

Two organizations, four concurrent readers and a writer ran for 240.67 seconds through a 5.28-second orchestrator drill. 1,858 calendar and 1,859 profile reads had p95 latencies of 11.64 and 11.07 ms. The 314 settings changes with owner and outsider readback had p95 of 21.61 ms. The backend consumed 28.03 CPU seconds. This single-host loopback workload cannot establish production availability, cost or capacity.

## Packaged recovery

The earlier 0.1.0 and 0.1.1 kits passed the improved separate-host checks on [Apple Silicon](https://github.com/TheHalfmoon/Postral/actions/runs/53198112888) and [Intel](https://github.com/TheHalfmoon/Postral/actions/runs/53198296901). A damaged package was refused before replacement. The profile and installed binary matched their earlier hashes. The CLI was killed with uncommitted SQLite WAL frames in a migration and a bulk write. The recovered tables and schema matched exactly and both retries succeeded. Only disposable profile data was used. The tests cover the kit verifier and CLI. They do not establish GUI interruption during a write or trusted signing.

[Windows x64](https://github.com/TheHalfmoon/Postral/actions/runs/53198096391) also passed both interruptions and the corrupt update check. The [three-platform receipt](../../evidence/P21/rc4-recovery.json) records the actual build and driver per architecture.

## Paired publishing and scheduling

[Paired execution 53197642395](https://github.com/TheHalfmoon/Postral/actions/runs/53197642395) preserved all 56 strict comparisons. The unchanged reference and Postral produced 32 matching worker paths including Threads. The [qualification table](rc4-providers.json) separates registration, implementation, recorded responses and authorized environments. Kick's reference discriminator fails, MeWe generates a local identifier, and Nostr needs a verified relay response. Custom Mastodon is unregistered. No sandbox or live posting is credited. The controlled 35-channel limits and image checks do not qualify every browser variation in PR-FUNC-1617.

The [recorded observations](../../evidence/P05/paired.json) include two channel IDs on Threads. The edit preserved both posts, moved the time by three hours and replaced both timers. The previous runs terminated and scheduled deadlines matched within five seconds. Calendar reads, renewed outsider denial, restart and cancellation passed. Full historical revision browsing remains open. For SRC-89dfffe507 the identical 15 and 45 minute requests kept the hourly timer in the original. Postral replaced the 900-second timer with 2,700 seconds. Pause and deletion worked in both. This is a deliberate improvement outside the strict matches.

### Follow-up API and recovery checks

[Paired run 53198240869](https://github.com/TheHalfmoon/Postral/actions/runs/53198240869) reproduced the preceding comparisons and added scoped draft deletion (200, matching ID, soft deletion) and channel link creation (201, scoped Redis record with expiration). Both calls returned 401 after grant removal. A second draft remained intact. The test discarded the unredeemed link.

[Cloud restore 53197999643](https://github.com/TheHalfmoon/Postral/actions/runs/53197999643) stopped the backend and orchestrator, restored a 605,742-byte dump into a fresh template0 database and restarted both services in 11.77 seconds. Authority changed with the database. The two organization calendars and revision remained isolated. Four clients still returned 401 and no schedule mutation succeeded. This used the same cluster. A second host and a conflicting revision on an eligible unscheduled item remain separate checks.

## Customer experience review

The [screen review](../../commercial/screen-review.json) maps each inspected P13 record to the actual component, test entry and observed boundary. [Four Cloud profiles](https://github.com/TheHalfmoon/Postral/actions/runs/53197292734) exercised locale selection, seven keyboard destinations, trial, images, approvals, copy, history, team, studio and account changes. Screen captures above are from the earlier conflict and quote run. PR-UX-2405 and 2417 use inspected menu wiring and paired service checks SRC-e62f5266cd and SRC-f9c28788bf. They lack full interaction proof.

These partials do not establish a complete accessible theme system, keyboard-only journey or native mobile parity. The operator still needs a compact way to review all connected accounts. The publishing timeline still needs the full calendar interaction model. Registered navigation, styling and failure states remain separate obligations.
