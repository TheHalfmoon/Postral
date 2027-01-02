# RC5 engineering completion report

**Release held pending external commercial prerequisites.** Independently achievable engineering across databases, compiled HTTP controllers, providers, UI contrast/accessibility, and native Rust durability/search/redaction is implemented, independently audited (`Team L`), remediated and CI-verified on `a1f936c0c874338ab8b89ed003ee0f55ff7d6761`. Live social providers, merchant sandboxes, signed mobile builds, legal distribution rights and production hosting remain separate founder-controlled gates.

**الإطلاق العام معلّق لحين استكمال المتطلبات الخارجية.** تم التحقق من ٢١٧ متطلبًا من أصل ٩٧١ وتنفيذ ٧٤ متطلبًا مفتوحًا أو غير مبدوء مع الحفاظ الكامل على دقة معايير القبول بعد المراجعة المستقلة. لم يتم نشر محتوى حقيقي أو تفعيل مدفوعات أو تشغيل بنية إنتاجية عامة.

[RC4 baseline](https://github.com/TheHalfmoon/Postral/commit/2c11d6348537d4370a912ab2c8b74d8ca7f16f77) · [Tested RC5 implementation](https://github.com/TheHalfmoon/Postral/commit/a1f936c0c874338ab8b89ed003ee0f55ff7d6761) · [Changes](https://github.com/TheHalfmoon/Postral/compare/2c11d634...a1f936c0) · [20-discipline EGM review](rc5-review.md) · [Implementation evidence](rc5-evidence.md) · [Workflow receipts](rc5-ci.json)

## Acceptance (Before → After RC5)

| Register | Verified | Partial | Open or unstarted | External |
| --- | ---: | ---: | ---: | ---: |
| Original 455 | 45 → 50 (+5) | 316 → 341 (+25) | 87 → 57 (-30) | 7 → 7 |
| Commercial 516 | 156 → 167 (+11) | 198 → 231 (+33) | 160 → 116 (-44) | 2 → 2 |
| Combined 971 | 201 → 217 (+16) | 514 → 572 (+58) | 247 → 173 (-74) | 9 → 9 |

The [full register](execution.jsonl) preserves every ID and acceptance condition across all 971 records. The [RC4 cohort](rc4-queue.jsonl) remains frozen (SHA-256 `2e039717f5152d80eef563b8cb9de780b9f820a83ce51228f576d9c97d130e2c`), while the live [761-record RC5 queue](rc5-queue.jsonl) tracks priority ordering, dependency chains, owners and nine-state closure classifications. Across RC5, 16 requirements transitioned to `VERIFIED` (5 original + 11 commercial) and 58 previously unstarted/open requirements gained executed code, migrations, routes or tests and moved honestly to `PARTIAL` (total 74 open/unstarted records addressed; zero unfinished internal work reclassified as `BLOCKED_EXTERNAL`; zero custom cryptography retained).

[Original register](../master-plan-v1/register.json) · [Commercial matrix](matrix.json) · [Bilingual dashboard](dashboard.html) · [Founder action center](founder-actions.html) · [Provider setup](provider-setup.md) · [Publishing qualification](rc4-providers.json)

### Customer experience & accessibility

[English desktop workspace](../../evidence/P20/rc5-en-1366-workspace.png) · [Arabic desktop workspace](../../evidence/P20/rc5-ar-1366-workspace.png) · [English desktop history & queue](../../evidence/P20/rc5-en-1366-history.png) · [Arabic mobile workspace (375px)](../../evidence/P20/rc5-ar-375-workspace.png)

RC5 replaced the global `outline: none !important` focus suppression with WCAG 2.1 AA `:focus-visible` rings, fixed Arabic RTL form/code directionality in [`global.scss`](../../apps/frontend/src/app/global.scss), exposed `/studio` (`AI Studio` / `الاستوديو`) in Cloud preview navigation ([`top.menu.tsx`](../../apps/frontend/src/components/layout/top.menu.tsx)), added `Crop 1:1` and `Delete` (`DELTA-ERASE`) actions to [`media.tsx`](../../apps/frontend/src/components/commercial/media.tsx), and mounted lazy bilingual workspace/brand/support/pairing controls ([`workspace-tools.tsx`](../../apps/frontend/src/components/commercial/workspace-tools.tsx)). Direct visual inspection of captured `cloud.yml` screenshots caught a dark-mode surface contrast regression in `console.module.css`; reverting `.console` to consistent WCAG AAA light surfaces inside dark app chrome restored >11:1 legibility across all EN and AR views at 1366px and 375px, re-verified by fresh captures on `a1f936c0`.

### Runtime parity & social publishing

[All 68 parity classifications](classifications.json) · [Paired runtime observations](../../evidence/P05/paired.json)

Strict runtime equality stayed at **56/68** (`verify_evidence.py` confirmed 56 registered, 20 supporting, 5 differing on run [`53336438950`](https://github.com/TheHalfmoon/Postral/actions/runs/53336438950)). Deliberate, independently verified improvements expanded from **3 to 7** (preserving webhook, feed-interval and extension improvements while formally classifying `PR-FUNC-1632` and billing boundary improvements `SRC-c888fca02f`, `SRC-b810080db8`, `SRC-fc9d2dfe16`), leaving **2** reference defects, **2** partial implementations, **1** external dependency and **0** unresolved rows.

All **32 isolated publishing pathways** are preserved. RC5 repaired receipt fabrication and error handling in `kick.provider.ts`, `mewe.provider.ts` and `nostr.provider.ts` (including strict `all?.id === event.id` relay confirmation) via replay-verified overlays (`identity_test.py` 8/8 OK) and reconciled `evidence/P05/parity.json` (`162 MATCH`, `14 DIFFERENT`, 33 exact controllers). Zero providers are live-qualified; live credentials remain founder-held.

### Commercial gates, customer journeys & billing

- **Commercial gates**: **19/32 VERIFIED** (`CG22` preserved), **9 OPEN** (`CG01, CG07, CG10, CG14, CG26, CG27, CG28, CG29, CG31`), **4 BLOCKED_EXTERNAL** (`CG08, CG15, CG24, CG30`). Independently achievable engineering inside open gates advanced substantially (134-table migrations `031`–`035`, compiled HTTP controller tests in `rc5-controller-test.cjs`, `DELTA-ERASE`, `DELTA-GRANT`, `DELTA-CANCEL`, `CP-05-X06/X07`, VAT/ZATCA `estimateTax`, Lemon Squeezy shutdown refusal, `support_ticket`, `retention_policy`, `operator_revenue_summary`), while remaining gate closure requires external legal rights, live provider sandboxes, merchant sandbox accounts, staffed support drills and multi-host production operation.
- **Customer journeys**: **19/25 VERIFIED**; the remaining 6 (`CJ06, CJ11, CJ17–CJ20`) require live social OAuth/delivery and an approved merchant sandbox.

### Integrated CI qualification & operational measurements

All **7 multi-platform CI workflows** passed on attempt 1 against [`a1f936c0c874338ab8b89ed003ee0f55ff7d6761`](https://github.com/TheHalfmoon/Postral/commit/a1f936c0c874338ab8b89ed003ee0f55ff7d6761) ([`rc5-ci.json`](rc5-ci.json)):

- [Engineering checks (`53338533587`)](https://github.com/TheHalfmoon/Postral/actions/runs/53338533587): Linux, Windows x64, macOS Apple Silicon, `drafts` (migrations `001`–`035`, `rc5-contracts.sql`, compiled `rc5-controller-test.cjs`, byte-exact 134-table `pg_dump`/`pg_restore`, backend `tsc`, `console/test.cjs`, `providers/check.cjs`, `pg-roundtrip.sh`, `marketing/test.mjs`, `storage.cjs`) and second-host Windows x64 install all passed.
- [Intel macOS build (`53336434971`)](https://github.com/TheHalfmoon/Postral/actions/runs/53336434971), [Clean Intel macOS install (`53337446705`)](https://github.com/TheHalfmoon/Postral/actions/runs/53337446705), and [Clean Apple Silicon macOS install (`53340500333`)](https://github.com/TheHalfmoon/Postral/actions/runs/53340500333) all passed.
- [Paired runtime (`53336438950`)](https://github.com/TheHalfmoon/Postral/actions/runs/53336438950) passed `reference`, `candidate` and `compare`, verifying `scopedV1Lifecycle` (`reconnectFlag: false`, DB `made_with_ai` persistence, `QUEUE -> DRAFT`, `rel-rc5-1`, soft-delete, and `401` post-withdrawal denials).
- [Source recovery (`53336447206`)](https://github.com/TheHalfmoon/Postral/actions/runs/53336447206) passed `archive` and `restore` (`CG31 != 'VERIFIED'` preserved).
- [Cloud stack (`53336442853`)](https://github.com/TheHalfmoon/Postral/actions/runs/53336442853) sustained 5 clients across 2 tenants for `240.76s`: `1,864` calendar reads (`p95 10.76 ms`), `1,863` profile reads (`p95 10.19 ms`), `314` preference round trips (`p95 21.39 ms`), `32.34 s` backend CPU, `7.39 s` worker drill, and clean `template0` restoration of a `677,375`-byte dump in **`16.18 seconds`** (prior RC5 run `53330126762` measured `9.84 s` for `676,793` bytes; RC4 baseline was `13.91 s` for `606,121` bytes).
