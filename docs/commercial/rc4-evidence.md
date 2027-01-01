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
