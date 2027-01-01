# RC4 engineering checkpoint

**Release held.** The integrated preview is testable. Engineering, external qualification and authorization to launch remain separate decisions.

**الإطلاق معلّق.** تم التحقق من ٢٠١ متطلب من أصل ٩٧١. ما زال العمل الهندسي واختبار الأجهزة والقنوات والدفع مطلوبًا. لم يتم نشر محتوى أو تحصيل أموال أو تشغيل خدمة إنتاجية.

[RC3 baseline](https://github.com/TheHalfmoon/Postral/commit/3046cc3fae269cc3089ee6aa9562052589b76ee2) · [Tested revision](https://github.com/TheHalfmoon/Postral/commit/a043ec1199d71575864c519842fa17045411ed22) · [Changes](https://github.com/TheHalfmoon/Postral/compare/3046cc3f...a043ec11) · [Continuation review](rc4-review.md) · [Implementation evidence](rc4-evidence.md)

## Acceptance

| Register | Verified | Partial | Open or unstarted | External |
| --- | ---: | ---: | ---: | ---: |
| Original 455 | 44 → 45 | 259 → 316 | 145 → 87 | 7 → 7 |
| Commercial 516 | 115 → 156 | 175 → 198 | 224 → 160 | 2 → 2 |
| Combined 971 | 159 → 201 | 434 → 514 | 369 → 247 | 9 → 9 |

The [full register](execution.jsonl) carries one decision, test boundary and remaining work per ID. The frozen [803-record queue](rc4-queue.jsonl) covers RC3 partial and unstarted work. Of those, 42 reached verification and 761 remain unfinished. Nine separate external records bring the outstanding total to 770. The increase in partials includes previously untouched requirements. A source match identifies a candidate for inspection. Many rows still need direct inspection, implementation and failure tests.

[Original register](../master-plan-v1/register.json) · [Commercial matrix](matrix.json) · [Bilingual dashboard](dashboard.html) · [Founder action center](founder-actions.html) · [Billing tests](../../commercial/payment/README.md) · [Provider setup](provider-setup.md) · [Qualification by operation](rc4-providers.json)

Open the HTML files from a checkout with network access disabled. Search by requirement ID or filter by decision. The dashboard and founder center passed English and Arabic browser checks at 320, 375 and 1366 pixels.

### Customer experience

[Arabic conflict recovery](../../evidence/P20/rc4-ar-375-conflict.png) · [English desktop conflict recovery](../../evidence/P20/rc4-en-1366-conflict.png) · [English mobile offer](../../evidence/P20/rc4-en-375-offer.png)

These captures show actual preview screens with disposable data. Users can restore an unsaved edit, inspect a conflicting revision and save explicitly. Studio keeps editorial advice separate from the draft. The installed Postral Draft extension can transfer local Threads text through a confirmed import. Each of the new writing tasks was exercised on a subset of profiles. The controlled model verifies the request path. It cannot measure editorial quality.

### Runtime comparison and publishing

[All 68 decisions](classifications.json) · [Paired observations](../../evidence/P05/paired.json)

Strict equality stayed at 56. Three deliberate improvements cover two webhook obligations and one feed timer. Two defects in the reference prevent positive equivalence for the public preview and CLI. Six cases have partial implementation. Authentication lacks a device return, channel limits lack full browser and sandbox comparison, and the offline extension differs from the acquired background integration. Cancellation, payment notification and duplicate event handling still need comparable merchant effects. Account connection requires external consent. There are no unclassified cases.

Controlled publishing paths rose from 18 to 32 across 36 inventory entries. The acquired Kick schema, MeWe local identifier, Nostr relay receipt and unregistered custom Mastodon remain distinct gaps. Matching a discovery endpoint does not qualify posting. No live provider was qualified. CJ06 and CJ11 require consent and a confirmed delivery. CJ17 through CJ20 require a merchant test purchase, upgrade, invoice and cancellation. These six leave journeys at 19 of 25.

### Decisions still required

CG22 passed the shared API, SDK, CLI and MCP authorization, persistence, execution and revocation test, bringing verified gates from 18 to 19 of 32. Nine gates remain open and four require external qualification.

| Gates | Outstanding work |
| --- | --- |
| CG01, CG27, CG31 | Reconcile acquisition and distribution rights, privacy jurisdiction, retention and revision-specific corresponding source. |
| CG07, CG08 | Verify lifecycle events against an approved merchant sandbox and reconcile subscription history. Tests used controlled events and offer estimates. |
| CG10, CG14, CG15 | Validate connection, withdrawal, delivery, media, metrics and reconciliation with authorized test accounts. PR-FUNC-1608, 1619, 1620 and PR-REL-3417 require that environment. |
| CG24 | Confirm mobile rights and sign device builds. Test pairing, withdrawal, offline drafts and notifications on devices for CP-05-X04 and PR-UX-3100 through 3102. |
| CG26 | Verify independent restoration, rollback, alert handling and continuous remote operation. CP-19-X01 requires an authorized persistent host with the customer device offline. |
| CG28 | Replace [cost scenarios](../../commercial/economics/README.md) with measured production usage and approved supplier terms. |
| CG29 | Exercise [private escalation](support.md) with assigned staff, real communication and response timing. |
| CG30 | Confirm domain and sender control, complete security review and obtain release authorization. |

### Native and operational limits

[Native recovery evidence](../../evidence/P21/rc4-recovery.json) · [CSV import](../native-import.md) · [Operations](operations.md)

The packaged CLI recovered interrupted writes on Windows x64, Intel Mac and Apple silicon. The native import uses the SQLite bulk transaction and never schedules a row. Rust scheduling and storage, local rehearsal and Rust/C media checks do not qualify a complete replacement for the Cloud worker. Retain TypeScript for provider delivery. Background operation, remote identity, cloud reconciliation and a signed device lifecycle remain unfinished.

## Integrated checks

[Workflow receipts](rc4-ci.json) identify the SHA, attempts and successful jobs. The [engineering run](https://github.com/TheHalfmoon/Postral/actions/runs/53203703361) passed the application suite, Linux, macOS and Windows rehearsals, plus second-host Windows installation. The CSV tests passed on all three systems. [Source recovery](https://github.com/TheHalfmoon/Postral/actions/runs/53203715291) archived and restored the public tree. [Clean Intel macOS installation](https://github.com/TheHalfmoon/Postral/actions/runs/53207267913) tested the [Intel build](https://github.com/TheHalfmoon/Postral/actions/runs/53206468379) on a separate host. [Apple silicon installation](https://github.com/TheHalfmoon/Postral/actions/runs/53204597525) passed on attempt two after the initial job failed to acquire a hosted runner.

[Paired runtime](https://github.com/TheHalfmoon/Postral/actions/runs/53203710959) comparisons repeated the earlier stored receipt at the integrated revision. [Cloud](https://github.com/TheHalfmoon/Postral/actions/runs/53203707287) exercised the actual Next and Nest application with disposable accounts, isolated endpoints and a local database. Five clients across two tenants completed 3,711 calendar and profile reads and 312 preference round trips in 240.19 seconds. The measured p95 values were 12.75 ms for calendar, 11.76 ms for profile and 26.2 ms for preference round trips. The worker drill took 6.32 seconds. Recovery from a 606,121-byte dump took 13.91 seconds on the same host. The restored database retained separate calendars and all four revoked clients remained denied. This does not establish sustained production capacity, external recovery or continuous service.

Independent review compared every ID and acceptance condition to RC3. It confirmed 42 transitions to verified and 81 from open or unstarted to partial. Review caught an IPv6 default-port issue and clarified the shared approval sequence. The client fix has regression tests. The owner approves before restart and the test then checks the saved decision. The final reporting commit changes only evidence and navigation.

## Reproduce

1. Check out the [reviewed tree](https://github.com/TheHalfmoon/Postral/tree/a043ec1199d71575864c519842fa17045411ed22) to inspect the tested sources. From the repository root run `python -B commercial/execution.py --check`, `python -B commercial/execution_test.py` and `python -B commercial/stack/verify_evidence.py`. The last command requires GitHub CLI access while the stored logs remain available.
2. For the integrated preview, follow the [Cloud guide](../../commercial/stack/README.md). With authorized access to the official main branch run `gh workflow run cloud.yml --ref main`. The runner starts the isolated application, exercises the browser workflows and uploads customer views. Use `gh workflow run paired.yml --ref main` for independent original and candidate stacks. These commands test the current main revision. Use the linked receipts for the exact tested SHA.
3. The preview shuts down after the run. There is no retained customer login or public deployment. The [website](../../marketing/README.md), [local server](../personal-server.md), [native CLI](../native-import.md) and [scoped client](../../commercial/cli/README.md) have separate interactive instructions.

Local working storage after repacking was about 538 MB across the active checkout and two preserved directories. The active checkout used about 117 MB. Temporary screenshot copies were removed after verification. The original acquisition, existing work and unique references remain protected. No VM image, CI installer or cloud database was retained locally for this checkpoint.
