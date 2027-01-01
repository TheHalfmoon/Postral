# Continuation evidence for 0b86b46c

[Reviewed starting point](https://github.com/TheHalfmoon/Postral/commit/03ef5998e0ad373499530823af01345564450cb1) · [Engineering changes](https://github.com/TheHalfmoon/Postral/compare/03ef5998...0b86b46c) · [Tested revision](https://github.com/TheHalfmoon/Postral/commit/0b86b46cbe71583a53bfba5748ba74e57d5f1ba9) · [Hosted run](https://github.com/TheHalfmoon/Postral/actions/runs/52852397405)

The [review](master-plan-v1/implementation_readiness_report.md) amended the existing plan. [Trace checks](../tools/acceptance.py) retain every original requirement identity and behavior. [The register](master-plan-v1/register.json) assigns 24 verified, 210 partial, 214 unstarted and 7 externally blocked entries. The [dashboard test](../evidence/P24/dashboard.json) passed 36 English and Arabic desktop and mobile checks and resolved 463 local links. The register and [progress page](progress.md) supersede earlier totals.

## What was exercised

| Check | Observed result | Outstanding acceptance |
| --- | --- | --- |
| [Paired examples](parity.md) | All 68 rows covered by 150 isolated examples. 138 matched. The twelve differences concern MP4 filenames, mobile callback, SDK origin, two identity changes and the optional diagnostics service. At the V1 checkpoint all 275 HTTP declarations matched. V2 adds an admin check to billing sync, tracked in [the comparison](parity.md). | Zero complete application flows qualified. Compare actual authorization, queues, background services, rendering and storage on both stacks. |
| [Draft concurrency](pg-roundtrip.md) | PostgreSQL preserved drafts through restart. Guarded racing edits produced one success and one conflict. Guarded saves made zero workflow maintenance calls. | Unversioned edits retain last-write-wins behavior. Roll out the version field in clients and verify with a real Temporal worker. |
| [Scheduling](scheduling.md) and [recovery](interruption.md) | 25 Rust tests passed with formatting and Clippy. Interrupted writes and migration recovered the previous state. The paused worker reclaimed no expired work. | The queue records simulations. Keep it disconnected from live accounts until delivery, reconciliation and consent are verified end to end. |
| [Representative reliability tests](../evidence/P22/second-recheck.md) | All 19 section 33 scenarios have test evidence. The seven-brand run included 10,000 drafts and 100,000 future jobs. | The pause test advances a synthetic clock. Real device sleep, power loss and sustained endurance remain open. |
| [Delivery](provider-delivery.md) and [SDK](sdk.md) | 14 isolated Mastodon tests and six SDK checks passed. Delivery and metrics can use an explicitly authorized account. | No live account, real social content, provider sandbox or external credentials used. Multi-provider launch is unqualified. |
| [Image worker](native-media.md) and [Windows desktop](../evidence/P11/continuation-webview.json) | Tested Rust/C PNG and WebP conversion on Linux. Verified Windows UI reopen and [installer contents](../evidence/P11/continuation-package.json). | The image worker is standalone. The installer is unsigned. Clean OS installation, upgrade and removal remain open. |

The four provider-related entries await account or sandbox qualification. The three mobile entries still need verified client source rights, device builds and pairing tests. These dependencies do not prevent offline engineering. Multi-user enforcement, full application identity and traffic review, retained TypeScript behavior, complete Arabic and English workflows, and AI integration remain engineering work.

## Execution limits

At handoff the four jobs in the linked run were queued without runner assignments during a [GitHub Actions incident](https://www.githubstatus.com/incidents/7tc25rmr251l). Read the linked run for the latest status. The local full backend type check was stopped for disk pressure and is inconclusive. The hosted drafts job runs that check independently of local build caches. Pending CI is not a passing result.

Published evidence and source revisions were compared with the official remote. The temporary native build tree, extracted copies, continuation installer and frontend build cache were removed. The retained workspace footprint was about 3.50 GB of logical file sizes, including 2.86 GB of installed workspace dependencies and 0.10 GB for the preserved original. This estimate excludes external package stores and the Linux virtual disk. Shared files can occupy less physical space. The [repeat instructions](continued-checks.md) describe how to rebuild without relying on a local binary.
