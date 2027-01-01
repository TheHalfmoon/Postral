# Postral engineering progress

**Cloud comes first.** [Commercial readiness and release gates](commercial/readiness.md) · [Test record](commercial/verification.md) · [V2 work orders](commercial/Plan.md). The counts below cover the original V1 register.

**الأولوية للخدمة السحابية.** [الجاهزية التجارية](commercial/readiness.md) · [لوحة المتابعة](commercial/dashboard.html). الأعداد أدناه تخص سجل المتطلبات الأصلي.

Studio can save, approve and schedule synthetic text. The native queue records simulated outcomes only. No provider has passed live qualification.

[Plan](master-plan-v1/Plan.md) · [EGM findings](master-plan-v1/goldfish_review_report.md) · [Engineering report](founder-report.md) · [Recovery review](../evidence/P22/review.md) · [Build checks](https://github.com/TheHalfmoon/Postral/actions/workflows/engineering.yml) · [Checkpoint](checkpoint.md)

## Continuation review

[EGM continuation](master-plan-v1/implementation_readiness_report.md) · [Acceptance cases](master-plan-v1/continuation.md) · [Independent recheck](../evidence/P22/continuation-recheck.md) · [Test scope review](../evidence/P22/reliability-review.md)

All 68 [comparisons](parity.md) have records. 68 include executable examples. 162 examples matched and 14 differed. Of 275 route declarations, 274 matched. `POST /billing/sync` adds an admin permission check. The independent stacks matched 56 registered runtime cases.

[Draft persistence](pg-roundtrip.md) · [Scheduling](scheduling.md) · [Load and recovery](reliability.md) · [Native media](native-media.md) · [Local SDK](sdk.md) · [Mastodon delivery and metrics](provider-delivery.md)

The Mastodon adapter requires explicit approval. Only isolated tests have run. The native worker cannot send a social post.

## Readiness

| Gate | Decision | Scope |
| --- | --- | --- |
| A · Planning | PARTIAL | All 26 work orders have named files and success and failure cases. Independent acceptance of later implementations remains open. |
| B · Primary source | PASS | All 1,115 files match v2.31.0. Original history was verified separately. Auxiliary access varies. |
| C · Identity independence | PARTIAL | Seven static checks passed, local assets reviewed. Legacy surfaces, rendered app and runtime traffic still open. |
| D · Functional parity | PARTIAL | 56 registered runtime cases matched. Remaining workflows and all real provider approvals stay open. |
| E · Native engineering | PARTIAL | 25 Windows Rust tests passed. The local scheduler uses simulated receipts. Server migration and delivery integration remain open. |
| F · Desktop | PARTIAL | Independent Windows x64 install, restart and removal passed. Unsigned development binary. Prior release upgrade and interactive target OS checks remain open. |
| G · Server | PARTIAL | One owner on loopback verified. Multi-user deployment and PostgreSQL service parity open. |
| H · Provider qualification | BLOCKED | Mastodon text and metrics passed synthetic checks. No live developer credentials or approved test accounts used. |
| I · Mobile | BLOCKED | Mobile-width web test only. Native app rights, pairing and device verification open. |
| J · Public release | BLOCKED | No release authorization. Parity, clean installation, rights and live integrations open. |

## Requirements

The [register](master-plan-v1/register.json) covers 455 requirements and 68 parity comparisons. Progress on a part of a workflow does not establish parity.

| State | Requirements |
| --- | --- |
| BLOCKED_EXTERNAL | 7 |
| NOT_STARTED | 134 |
| PARTIAL | 270 |
| VERIFIED | 44 |

## Work orders

| Order | Goal | Status | Next verification | Record |
| --- | --- | --- | --- | --- |
| P00 | Establish decision authority | PARTIAL | Detect missing edges and cycles, independent reread | [Evidence](../docs/master-plan-v1/continuation.md) |
| P01 | Recover the exact source | PASS | Check tag SHA, licenses, Git links, clean reference | [Evidence](../docs/master-plan-v1/tree.json) |
| P02 | Reproduce acquired behavior | PARTIAL | Build all entry points and run existing tests plus fixtures | [Evidence](../evidence/P02/backend.json) |
| P03 | See one independent identity | PARTIAL | Compile imports, scan render, binaries and locale catalogs | [Evidence](../evidence/P03/scan.json) |
| P04 | Control data transfers | PARTIAL | Fresh install records no upstream traffic, no private draft export | [Evidence](../docs/identity-reference.md) |
| P05 | Retain existing workflows | PARTIAL | Match every in-scope response and user journey | [Evidence](../evidence/P05/parity.json) |
| P06 | Run without cloud services | PARTIAL | Run CLI offline and compare contracts | [Evidence](../evidence/P06/tests.txt) |
| P07 | Avoid duplicate publication | PARTIAL | Race workers, restart in flight, hold late and ambiguous jobs | [Evidence](../evidence/P07/continuation.json) |
| P08 | Keep durable private work | PARTIAL | Import twice, compare keys, counts and restore into fresh file | [Evidence](../evidence/P08/migration.json) |
| P09 | Process local attachments | PARTIAL | Check dimensions, reject malformed input, clean partials | [Evidence](../evidence/P09/native-media.md) |
| P10 | Understand channel constraints | PARTIAL | Validate every registered adapter and sandbox receipt separately | [Evidence](../docs/provider-delivery.md) |
| P11 | Use a standalone app | PARTIAL | Install, launch, close, restart, uninstall on clean host | [Evidence](../evidence/P11/continuation-webview.json) |
| P12 | Share calendars safely | PARTIAL | Two-member isolation and restore on clean install | [Evidence](../evidence/P12/loopback.tap) |
| P13 | Navigate without friction | PARTIAL | Keyboard and mobile width journeys, contrast and system theme | [Evidence](../evidence/P18/browser.json) |
| P14 | Separate portfolio brands | PARTIAL | Attempt cross-brand changes, review aggregate scope | [Evidence](../evidence/P20/reliability.json) |
| P15 | Compose reusable content | PARTIAL | Compare content roundtrip and limits for each channel | [Evidence](../evidence/P05/counter.json) |
| P16 | Use optional assistance | PARTIAL | Verify disabled path and synthetic inference, offline fallback retains draft | [Evidence](../evidence/P06/tests.txt) |
| P17 | Automate approved work | PARTIAL | Exercise allow/deny, idempotency, revocation and audit | [Evidence](../evidence/P17/local-sdk.json) |
| P18 | Work in Arabic and English | PARTIAL | Compare locale keys, actual RTL workflow and human review | [Evidence](../evidence/P18/keys.json) |
| P19 | Access from phone | BLOCKED | Device pairing, revoke, offline draft and notification tests | [Evidence](../docs/master-plan-v1/sources.json) |
| P20 | Trust performance budgets | PARTIAL | Compare all §32 targets on documented hardware and §33 load | [Evidence](../evidence/P20/reliability.json) |
| P21 | Install across target systems | PARTIAL | Pass package, upgrade, restore and removal per architecture | [Evidence](../evidence/P11/extract.txt) |
| P22 | Challenge delivery claims | PARTIAL | Log each discrepancy against exact revision | [Evidence](../evidence/P22/reliability-review.md) |
| P23 | Resolve confirmed discrepancies | PARTIAL | Reproduce before, rerun after and review changes | [Evidence](../evidence/P22/continuation-recheck.md) |
| P24 | Inspect a candidate | PARTIAL | Compare hashes, source offer, readiness and clean install | [Evidence](../evidence/P24/binaries.json) |
| P25 | Recover a verified handoff | PARTIAL | Restore archive in fresh path and rerun acceptance | [Evidence](../evidence/P24/rehearsal-manifest.json) |

## Recorded checks

This table keeps earlier failures and later reruns together. The [build history](../evidence/P05/build-notes.md) explains changes between runs.

| Check | Result | Evidence |
| --- | --- | --- |
| Native v2 / 24 Rust tests and loopback | PASS | [continuation.json](../evidence/P07/continuation.json) |
| Paused worker / 25 Rust tests, fmt and Clippy | PASS | [suspend.json](../evidence/P20/suspend.json) |
| Local SDK / consent and scheduling | PASS | [local-sdk.json](../evidence/P17/local-sdk.json) |
| Mastodon / synthetic delivery and analytics | PASS | [provider-delivery.json](../evidence/P17/provider-delivery.json) |
| Seven calendars / contention, restart and recovery | PASS | [reliability.json](../evidence/P20/reliability.json) |
| WAL interruption / migration and bulk recovery | PASS | [interruption.json](../evidence/P20/interruption.json) |
| Linux / Rust and C image conversion | PASS | [native-media.md](../evidence/P09/native-media.md) |
| Windows v2 / extracted installer payload digest | PASS | [continuation-package.json](../evidence/P11/continuation-package.json) |
| Windows v2 / WebView2 and restart | PASS | [continuation-webview.json](../evidence/P11/continuation-webview.json) |
| Paired service and PostgreSQL subset | PARTIAL | [roundtrip.json](../evidence/P05/roundtrip.json) |
| Reference comparisons | PARTIAL | [parity.json](../evidence/P05/parity.json) |
| Independent reliability review | PARTIAL | [reliability-review.md](../evidence/P22/reliability-review.md) |
| Independent recheck of draft concurrency and interruption cases | PARTIAL | [second-recheck.md](../evidence/P22/second-recheck.md) |
| Acquired counter | PASS | [fixture.json](../evidence/P00/fixture.json) |
| Browser / accessibility | PASS | [browser.json](../evidence/P18/browser.json) |
| Identity scope | PASS | [scan.json](../evidence/P03/scan.json) |
| Alias and syntax inventory | PASS | [syntax.txt](../evidence/P03/syntax.txt) |
| Identity tests | PASS | [identity-tests.txt](../evidence/P03/identity-tests.txt) |
| CLI and TypeScript counters | PASS | [counter.json](../evidence/P05/counter.json) |
| Source regression suite | PASS | [reference.txt](../evidence/P05/reference.txt) |
| Rust (15 tests) | PASS | [tests.txt](../evidence/P06/tests.txt) |
| PostgreSQL restore | PASS | [pg.txt](../evidence/P08/pg.txt) |
| Staged migration | PASS | [migration.json](../evidence/P08/migration.json) |
| Windows WebView2 | PASS | [webview.json](../evidence/P11/webview.json) |
| Personal server | PASS | [loopback.tap](../evidence/P12/loopback.tap) |
| MCP, SDK, media | PASS | [release.txt](../evidence/P17/release.txt) |
| Local extension | PASS | [final.txt](../evidence/P17-extension/final.txt) |
| Existing export preserved | PASS | [no-clobber.json](../evidence/P08/no-clobber.json) |
| Installer payload match | PASS | [extract.txt](../evidence/P11/extract.txt) |
| Language keys | PASS | [keys.json](../evidence/P18/keys.json) |
| Short two-worker run | PASS | [short-soak.json](../evidence/P20/short-soak.json) |
| Isolated provider limits | PASS | [limits.json](../evidence/providers/limits.json) |
| Provider inventory | PASS | [check.json](../evidence/providers/check.json) |
| Provider contract subset | PASS | [contracts.json](../evidence/providers/contracts.json) |
| Compose configuration | PASS | [compose.txt](../evidence/P12/compose.txt) |
| Engineering archive / source inventory and digest record | PASS | [rehearsal-manifest.json](../evidence/P24/rehearsal-manifest.json) |
| Fresh GitHub checkout / Windows native, loopback and core kit | PASS | [fresh-windows.json](../evidence/P24/fresh-windows.json) |
| Windows portable kit / desktop binary and offline UI | PASS | [portable-desktop.json](../evidence/P24/portable-desktop.json) |
| Compiled identity context | PARTIAL | [compiled-context.json](../evidence/P03/compiled-context.json) |
| Next preview / synthetic API | PASS | [preview.json](../evidence/P05/preview.json) |
| Ubuntu / native tests | PASS | [linux.txt](../evidence/P21/linux.txt) |
| Ubuntu / personal API | PASS | [linux.tap](../evidence/P21/linux.tap) |
| Reference / prisma | PASS | [prisma.json](../evidence/P02/prisma.json) |
| Reference / jest | FAIL | [jest.json](../evidence/P02/jest.json) |
| Reference / sdk | PASS | [sdk.json](../evidence/P02/sdk.json) |
| Reference / backend | PASS | [backend.json](../evidence/P02/backend.json) |
| Reference / orchestrator | PASS | [orchestrator.json](../evidence/P02/orchestrator.json) |
| Reference / commands | FAIL | [commands.json](../evidence/P02/commands.json) |
| Reference / frontend | BLOCKED | [frontend.json](../evidence/P02/frontend.json) |
| Postral / jest | PASS | [jest.json](../evidence/P05/build/jest.json) |
| Postral / sdk | PASS | [sdk.json](../evidence/P05/build/sdk.json) |
| Postral / backend | PASS | [backend.json](../evidence/P05/build/backend.json) |
| Postral / orchestrator | PASS | [orchestrator.json](../evidence/P05/build/orchestrator.json) |
| Postral / commands | PASS | [commands.json](../evidence/P05/build/commands.json) |
| Postral / frontend | PASS | [frontend.json](../evidence/P05/build/frontend.json) |
| Personal server and calendar p95 under 100 ms | PASS | [loopback.json](../evidence/P20/loopback.json) |
| Desktop private bytes at most 200 MB | FAIL | [ui.json](../evidence/P20/ui.json) |

## Next engineering work

- Compare the acquired runtime with the Cloud journeys. Verify delegated reviews and revocation across client workspaces.
- Capture per-provider request/response fixtures and approved sandbox behavior.
- Validate clean installation on each OS, localization and full performance targets.

## حالة المشروع

تعمل المسودات والمراجعة والجدولة محليًا ببيانات تجريبية. نتائج النشر محاكاة، ولم يُعتمد النشر الفعلي على أي منصة.

| البوابة | الحالة | نتيجة التحقق |
| --- | --- | --- |
| A | جزئي | لكل أمر من الأوامر الستة والعشرين ملفات محددة وحالات نجاح وإخفاق. ما زالت المراجعة المستقلة للتنفيذ مطلوبة. |
| B | اجتاز | حُفظ سجل Git والملفات الأصلية البالغ عددها ١٬١١٥ في الإصدار 2.31.0. يختلف توافر المصادر المساندة. |
| C | جزئي | اجتازت الشفرة سبعة فحوص. ما زال فحص الواجهات الكاملة واتصالاتها مطلوبًا. |
| D | جزئي | تطابقت 56 حالة من أصل 68 في اختبار التشغيل. لا يزال التحقق من بقية الحالات وموافقات المنصات مطلوبًا. |
| E | جزئي | اجتاز محرك رست ٢٥ اختبارًا على ويندوز. لا تزال نتائج الجدولة المحلية محاكاة. |
| F | جزئي | نجح اختبار الواجهة وإعادة التشغيل. الحزمة التجريبية غير موقعة ولم تُختبر على جهاز نظيف. |
| G | جزئي | نجح خادم محلي لمالك واحد. لم يكتمل التحقق من تعدد المستخدمين وبيئة PostgreSQL. |
| H | متعذّر | لم تُستخدم حسابات اختبار معتمدة أو بيانات اعتماد حقيقية لمزوّدي النشر. |
| I | متعذّر | اختُبرت واجهة الويب بعرض هاتف فقط. لا يزال التطبيق الأصلي والاقتران والاختبار على الأجهزة قيد الانتظار. |
| J | متعذّر | لا يوجد تفويض بالنشر العام. التحقق من التكافؤ وحقوق التوزيع والتثبيت والتكاملات لم يكتمل. |

| حالة المتطلبات | العدد |
| --- | --- |
| BLOCKED_EXTERNAL | 7 |
| NOT_STARTED | 134 |
| PARTIAL | 270 |
| VERIFIED | 44 |

تشمل المقارنة 68 بندًا، منها 68 بندًا بأمثلة منفذة. تطابق 162 مثالًا واختلف 14. تطابق تعريف 274 مسارًا من أصل 275، وأُضيف التحقق من صلاحية المسؤول إلى `POST /billing/sync`. تطابقت 56 حالة تشغيلية مسجلة بين البيئتين.

اجتاز موصل ماستودون اختبارات محلية معزولة لإرسال النص وقراءة الإحصاءات. لم يُنشر أي محتوى حقيقي.

### العمل التالي

- مقارنة التطبيق الأصلي بمسارات الخدمة السحابية واختبار تفويض المراجعة وسحب الصلاحيات بين مساحات العملاء.
- التحقق من طلبات كل مزوّد واستجاباته في بيئة اختبار معتمدة.
- اختبار التثبيت على أجهزة نظيفة ومراجعة العربية وقياس الأداء الكامل.

---
Regenerate with `python tools/github-report.py`. Check with `python tools/github-report.py --check`.
