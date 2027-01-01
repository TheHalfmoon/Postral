# RC2 engineering results

**Hold commercial release.** [RC1 baseline](rc1-execution.md) · [Execution review and owners](rc2-review.md) · [Bilingual actions](founder-actions.html) · [Actions in GitHub](founder-actions.md)

The [comparison](../../commercial/stack/compare.py) receives observations from independent installations of the [preserved revision](https://github.com/TheHalfmoon/Postral/commit/b951c4a4d88371733c160b680253590bb045d373) and the candidate. Each runs its own browser profile, Nest services, PostgreSQL, Redis, storage and Temporal in a network namespace with loopback only. The original application remains untouched. The installed Postral CLI is a common client against each service. The upstream operator command is a separate executable.

| Measure | RC1 | RC2 |
| --- | --- | --- |
| [Original](../progress.md) | 39 verified, 239 partial, 170 unstarted, 7 external | Unchanged |
| [Commercial](readiness.md) | 84 verified, 156 partial, 274 open, 2 external | 96 verified, 167 partial, 251 open, 2 external |
| [Paired cases](../../evidence/P05/paired.json) | 15 verified, 50 partial, 3 external | 51 verified, 15 partial, 2 external |
| Customer journeys | 19 verified | 19 verified, 6 external |
| Commercial gates | 18 verified | 18 verified, 10 open, 4 external |
| Providers | 439 offline checks, 0 live | 439 offline checks plus isolated workflow evidence, 0 live |
| Billing | Internal ledger | Catalog checks and customer-visible plan changes, no merchant qualification |
| Native | Engineering kits | Additional receipt rollback check, production delivery disabled |

## Reproduction and limits

- [First 50 comparisons](https://github.com/TheHalfmoon/Postral/actions/runs/53174070374) · [Cross-platform engineering](https://github.com/TheHalfmoon/Postral/actions/runs/53174074333). Run `python -B commercial/stack/verify_evidence.py` with GitHub CLI access while logs are retained. The verifier checks the candidate SHA, all three jobs and the recorded observations. The [register](../master-plan-v1/register.json) retains separate acceptance criteria for complete workflows.
- [Hosted media comparison](https://github.com/TheHalfmoon/Postral/actions/runs/53174346506) exercised PNG and 48-frame H.264 uploads. [Reviewed case evidence](https://github.com/TheHalfmoon/Postral/actions/runs/53174835529) also checks a rejected video with a single persisted error, no receipt and no activity retry. The full product video requirement still needs approved provider access. The installed CLI reproduced the weekly total of 16, an empty day and subsequent denial after grant withdrawal.
- [Consent and delivery](../../commercial/stack/delivery_pair.py) cover cancellation, successful scoped connection, schedule, worker execution, an isolated Threads receipt, five metrics including a true zero, a cached read and removal. [Worker recovery](../../commercial/db/worker-test.cjs) exercises a separate transaction and restart path. The entire Cloud approval-to-provider sequence still needs one trace across those implementations. The native scheduler remains gated. Do not infer authorization from an offline success.
- [Developer clients](../../commercial/stack/developer_pair.py) use one revoked grant across the public API, SDK, packed CLI and MCP. The CLI verified draft and PNG persistence. The SDK removed a separate CLI draft. MCP negotiated capabilities, listed tools and read the channel. Other tools and third-party hosts, independent SDK distribution, browser extension and desktop interoperability remain open. Client isolation tests combine [two clients](../../commercial/db/clients-test.cjs) with the [team and calendar flow](../../commercial/stack/paired.py).
- [Integrated Cloud run](https://github.com/TheHalfmoon/Postral/actions/runs/53174350767) · [Cloud measurements](../../evidence/P20/cloud-reads.json) include 16 local mail workflows, 200 reads, five restarts and 171,216 bytes of retained media. The four-client profile p95 was 15.04 ms. Database growth includes media. CPU sampling excludes replaced processes. These measurements cannot support a production SLA or a fixed price. [Sizing assumptions](../../commercial/economics/README.md) still need sustained mixed traffic, remote recovery and vendor terms.
- [Customer screens](rc2-experience.md) cover a sample of Arabic and English routes. A complete visual review against authenticated reference screens remains open. [Provider setup](provider-setup.md) covers 36 adapters. Verify current permissions, availability, fees and account review with each platform, particularly unresolved VK and Hashnode portal access. [Merchant eligibility](../../commercial/payment/eligibility.md) remains conditional on the actual entity.
- [Distribution](../desktop.md) still requires corresponding source and license verification per package, physical mobile device testing, signing and release permission. The retained acquisition and two unmerged branches were preserved. No production publication, charge or deployment took place.

## Case decisions outside the matched set

| Identifier | Boundary |
| --- | --- |
| PR-FUNC-1602 | Reset, login, old-session refusal, logout and callback URL exercised. Verify the return on an authorized device. |
| PR-FUNC-1608 | A recording endpoint covers consent, cancellation and disconnect. An authorized sandbox account is outstanding. |
| PR-FUNC-1609 | Original public preview returned HTTP 500 twice. Postral returned 200, decoded the PNG and retained Arabic direction, English and the link. Keep the divergence visible. |
| PR-FUNC-1614 | Stored midnight rescheduling does not demonstrate a browser drag across zones and both calendar reloads. |
| PR-FUNC-1617 | Threads and Mastodon length and validation boundaries cover only two channels. |
| PR-FUNC-1620 | Image upload and reuse do not establish inline versus attached provider payloads, alt text and multi-image rejection. |
| PR-FUNC-1622, SRC-7ba2cfab1a | Unconfigured reference calls timed out. Postral returned 503 with unchanged credit. Replay a successful stream and interruption through both original writing clients. |
| PR-FUNC-1627, SRC-467fddd76c | The original acknowledged rejected and interrupted requests. Postral refuses them and disallows redirects. |
| PR-FUNC-1630 | Reference graph compilation and Temporal injection failed. Postral ran help and configuration checks and refused research without opt-in. |
| PR-FUNC-1632 | Acquired cookie permissions and absent popup prevent a like-for-like popup test with the local draft extension. |
| SRC-89dfffe507 | Verified feed edit and pause with one fixed hourly timer. A configurable interval is absent. |
| SRC-e836a030de | Local submission returned 503. Processing and failure reads used a seeded job. A successful clip submission is outstanding. |
| SRC-fc9d2dfe16, SRC-b810080db8, SRC-c888fca02f | [Billing boundaries](../../commercial/stack/billing_pair.py) verify the original handlers against controlled inputs and Postral's disabled transports. Signed provider events, renewal, cancellation, mail and statement reconciliation need authorized qualification. |

## ملخص للمؤسس

لم يحصل المنتج على موافقة الإطلاق التجاري. جرت اختبارات النشر والدفع في بيئة معزولة دون نشر محتوى أو تحصيل أموال. يوضّح [سجل المتطلبات](readiness.md) نطاق التحقق، وتتضمن [لوحة القرارات](founder-actions.html) الإجراءات المطلوبة من المؤسس. لا تضع مفاتيح الوصول أو بيانات الشركة الخاصة في المستودع العام.
