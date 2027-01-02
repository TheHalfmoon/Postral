# RC5 engineering completion report

**Release held pending external commercial prerequisites.** Independently achievable engineering across databases, APIs, providers, UI contrast/accessibility, and native Rust security is implemented and CI-verified on `d0902532b9aa4a10aa6ef3776e71aa5e6cc2f81e`. Live social providers, merchant sandboxes, signed mobile builds, legal distribution rights and production hosting remain separate founder-controlled gates.

**الإطلاق العام معلّق لحين استكمال المتطلبات الخارجية.** تم التحقق من ٢٢٢ متطلبًا من أصل ٩٧١ وتنفيذ ٧٥ متطلبًا مفتوحًا أو غير مبدوء مع الحفاظ الكامل على دقة معايير القبول. لم يتم نشر محتوى حقيقي أو تفعيل مدفوعات أو تشغيل بنية إنتاجية عامة.

[RC4 baseline](https://github.com/TheHalfmoon/Postral/commit/2c11d6348537d4370a912ab2c8b74d8ca7f16f77) · [Tested RC5 implementation](https://github.com/TheHalfmoon/Postral/commit/d0902532b9aa4a10aa6ef3776e71aa5e6cc2f81e) · [Changes](https://github.com/TheHalfmoon/Postral/compare/2c11d634...d0902532) · [20-discipline EGM review](rc5-review.md) · [Implementation evidence](rc5-evidence.md) · [Workflow receipts](rc5-ci.json)

## Acceptance (Before → After RC5)

| Register | Verified | Partial | Open or unstarted | External |
| --- | ---: | ---: | ---: | ---: |
| Original 455 | 45 → 54 (+9) | 316 → 338 (+22) | 87 → 56 (-31) | 7 → 7 |
| Commercial 516 | 156 → 168 (+12) | 198 → 230 (+32) | 160 → 116 (-44) | 2 → 2 |
| Combined 971 | 201 → 222 (+21) | 514 → 568 (+54) | 247 → 172 (-75) | 9 → 9 |

The [full register](execution.jsonl) preserves every ID and acceptance condition across all 971 records. The [RC4 cohort](rc4-queue.jsonl) remains frozen (SHA-256 `2e039717f5152d80eef563b8cb9de780b9f820a83ce51228f576d9c97d130e2c`), while the live [761-record RC5 queue](rc5-queue.jsonl) tracks priority ordering, dependency chains, owners and nine-state closure classifications. Across RC5, 21 requirements transitioned to `VERIFIED` (9 original + 12 commercial) and 54 previously unstarted/open requirements gained executed code, migrations, routes or tests and moved honestly to `PARTIAL` (total 75 open/unstarted records addressed; zero unfinished internal work reclassified as `BLOCKED_EXTERNAL`).

[Original register](../master-plan-v1/register.json) · [Commercial matrix](matrix.json) · [Bilingual dashboard](dashboard.html) · [Founder action center](founder-actions.html) · [Provider setup](provider-setup.md) · [Publishing qualification](rc4-providers.json)

### Customer experience & accessibility

[English desktop workspace](../../evidence/P20/rc5-en-1366-workspace.png) · [Arabic desktop workspace](../../evidence/P20/rc5-ar-1366-workspace.png) · [English desktop history & queue](../../evidence/P20/rc5-en-1366-history.png) · [Arabic mobile workspace (375px)](../../evidence/P20/rc5-ar-375-workspace.png)

RC5 replaced the global `outline: none !important` focus suppression with WCAG 2.1 AA `:focus-visible` rings, fixed Arabic RTL form/code directionality in [`global.scss`](../../apps/frontend/src/app/global.scss), exposed `/studio` (`AI Studio` / `الاستوديو`) in Cloud preview navigation ([`top.menu.tsx`](../../apps/frontend/src/components/layout/top.menu.tsx)), added `Crop 1:1` and `Delete` (`DELTA-ERASE`) actions to [`media.tsx`](../../apps/frontend/src/components/commercial/media.tsx), and mounted lazy bilingual workspace/brand/support/pairing controls ([`workspace-tools.tsx`](../../apps/frontend/src/components/commercial/workspace-tools.tsx)). Direct visual inspection of captured `cloud.yml` screenshots caught a dark-mode surface contrast regression in `console.module.css`; reverting `.console` to consistent WCAG AAA light surfaces inside dark app chrome restored >11:1 legibility across all EN and AR views at 1366px and 375px, verified by fresh captures on `d0902532`.

### Runtime parity & social publishing

[All 68 parity classifications](classifications.json) · [Paired runtime observations](../../evidence/P05/paired.json)

Strict runtime equality stayed at **56/68** (`verify_evidence.py` confirmed 56 registered, 20 supporting, 5 differing on run [`53330122551`](https://github.com/TheHalfmoon/Postral/actions/runs/53330122551)). Deliberate, independently verified improvements expanded from **3 to 7** (preserving webhook, feed-interval and extension improvements while formally classifying `PR-FUNC-1632` and billing boundary improvements `SRC-c888fca02f`, `SRC-b810080db8`, `SRC-fc9d2dfe16`), leaving **2** reference defects, **2** partial implementations, **1** external dependency and **0** unresolved rows.

All **32 isolated publishing pathways** are preserved. RC5 repaired receipt fabrication and error handling in `kick.provider.ts`, `mewe.provider.ts` and `nostr.provider.ts` via replay-verified overlays (`identity_test.py` 8/8 OK) and reconciled `evidence/P05/parity.json` (`162 MATCH`, `14 DIFFERENT`, 33 exact controllers). Zero providers are live-qualified; live credentials remain founder-held.

### Commercial gates, customer journeys & billing

- **Commercial gates**: **19/32 VERIFIED** (`CG22` preserved), **9 OPEN** (`CG01, CG07, CG10, CG14, CG26, CG27, CG28, CG29, CG31`), **4 BLOCKED_EXTERNAL** (`CG08, CG15, CG24, CG30`). Independently achievable engineering inside open gates advanced substantially (134-table migrations `031`–`035`, `DELTA-ERASE`, `DELTA-GRANT`, `DELTA-CANCEL`, `DELTA-RENEW`, `CP-05-X06/X07`, VAT/ZATCA `estimateTax`, Lemon Squeezy shutdown refusal, `support_ticket`, `retention_policy`, `operator_revenue_summary`), while remaining gate closure requires external legal rights, live provider sandboxes, merchant sandbox accounts, staffed support drills and multi-host production operation.
- **Customer journeys**: **19/25 VERIFIED**; the remaining 6 (`CJ06, CJ11, CJ17–CJ20`) require live social OAuth/delivery and an approved merchant sandbox.

### Integrated CI qualification & operational measurements

All **7 multi-platform CI workflows** passed on attempt 1 against [`d0902532b9aa4a10aa6ef3776e71aa5e6cc2f81e`](https://github.com/TheHalfmoon/Postral/commit/d0902532b9aa4a10aa6ef3776e71aa5e6cc2f81e) ([`rc5-ci.json`](rc5-ci.json)):

- [Engineering checks (`53330115009`)](https://github.com/TheHalfmoon/Postral/actions/runs/53330115009): Linux, Windows x64, macOS Apple Silicon, `drafts` (migrations `001`–`035`, `rc5-contracts.sql`, byte-exact 134-table `pg_dump`/`pg_restore`, backend `tsc`, `console/test.cjs`, `providers/check.cjs`, `pg-roundtrip.sh`, `marketing/test.mjs`, `storage.cjs`) and second-host Windows x64 install all passed.
- [Intel macOS build (`53330118649`)](https://github.com/TheHalfmoon/Postral/actions/runs/53330118649), [Clean Intel macOS install (`53330930689`)](https://github.com/TheHalfmoon/Postral/actions/runs/53330930689), and [Clean Apple Silicon macOS install (`53330926918`)](https://github.com/TheHalfmoon/Postral/actions/runs/53330926918) all passed.
- [Paired runtime (`53330122551`)](https://github.com/TheHalfmoon/Postral/actions/runs/53330122551) passed `reference`, `candidate` and `compare`, adding `scopedV1Lifecycle`.
- [Source recovery (`53330130540`)](https://github.com/TheHalfmoon/Postral/actions/runs/53330130540) passed `archive` and `restore` (`CG31 != 'VERIFIED'` preserved).
- [Cloud stack (`53330126762`)](https://github.com/TheHalfmoon/Postral/actions/runs/53330126762) sustained 5 clients across 2 tenants for `240.59s`: `1,865` calendar reads (`p95 10.74 ms`), `1,864` profile reads (`p95 10.12 ms`), `315` preference round trips (`p95 18.12 ms`), `24.35 s` backend CPU, `4.25 s` worker drill, and clean `template0` restoration of a `676,793`-byte dump in **`9.84 seconds`** (faster than RC4's `13.91 s` baseline for `606,121` bytes).
