# Commercial engineering evidence

**No customer launch.** This extends [the founder-reviewed revision](https://github.com/TheHalfmoon/Postral/commit/beec674fb570e776c8bb8cabf77940fa49f012f2). The [current register and decision](readiness.md) and [searchable bilingual dashboard](dashboard.html) are generated from the same data. Open the HTML from a source checkout. Neither a local proof nor the existence of a feature grants commercial acceptance.

## Delivery record

| Remote revision | Scope |
| --- | --- |
| [2d050a51](https://github.com/TheHalfmoon/Postral/commit/2d050a51116954673943b0abb3069faf8620db43) | Independent commercial EGM assessment and extension of the work orders |
| [75892518](https://github.com/TheHalfmoon/Postral/commit/75892518e122d26aadb3d5be3320b3470db76913) | [Market and cost model](market.md), 176 documentation topics, post-tag changes and experimental catalog |
| [c92d8abb](https://github.com/TheHalfmoon/Postral/commit/c92d8abb9e2067d84021f084585f68fcd47797ac) | Server payment controls and offline denial tests |
| [08d5810b](https://github.com/TheHalfmoon/Postral/commit/08d5810bad44256cae933d8159317648450f8dd1) | Original bilingual [public site](../../marketing/README.md) |
| [fdd43bb1](https://github.com/TheHalfmoon/Postral/commit/fdd43bb1dae92c50a07aa6df777bf7cd84b1ca4f) | Required billing admin policy in declaration comparisons and site test follow-up |
| [886c7a79](https://github.com/TheHalfmoon/Postral/commit/886c7a7985724678262209277825c6ae967b0a17) | Cloud schema, account console, audited operator reports, concurrency and restart checks |
| [b32a87e3](https://github.com/TheHalfmoon/Postral/commit/b32a87e37b60e2feca549dbfd0a99b9df64b6697) | [Analytics reports](../../commercial/analytics/README.md) and hosted stack harness |
| [09c977db](https://github.com/TheHalfmoon/Postral/commit/09c977dbe226e5a68dfe2b248adc5dc1bd8121c0) | AI Studio, owner consent, daily metering and logical restore drill |
| [a44e69fc](https://github.com/TheHalfmoon/Postral/commit/a44e69fc0852f9aa5060d2db824eb7a2915df1ff) | Cloud profiles and permission checks, auth locale handoff, provider retries, receipt validation and missing analytics values |
| [01f8a34e](https://github.com/TheHalfmoon/Postral/commit/01f8a34e415464e5e9c74e0bcddabeac50ce76ae) | Commercial register, English and Arabic dashboards, operations and acceptance follow-up |
| [6ec2f0cd](https://github.com/TheHalfmoon/Postral/commit/6ec2f0cd1816f1b6b7d8cbba60e674a99c0cfc71) | Owner review of single text drafts, PostgreSQL decision conflicts, browser component checks and a third Cloud migration |

## What ran

| Evidence | Observation and boundary |
| --- | --- |
| [Original register](../master-plan-v1/register.json) and [parity](../parity.md) | 455 original requirements, 24 verified, 210 partial, 214 unstarted, seven external. All 68 comparisons have isolated fixtures. 132 of 142 paired examples matched. Ten deliberate differences. One stricter permission declaration, six changed handler bodies, zero paired full-stack flows. |
| [Public site QA](../../marketing/QA.md) | 29 pages in both languages and 116 desktop and mobile renders. Manual browser teardown was needed. The subsequent locale change has 12 proxy cases. The final HTTP and proxy rerun omitted the browser stage. |
| [Database record](../../commercial/db/results.txt) | 20 checks in disposable PostgreSQL. These include two competing final-slot transactions, real Prisma statements for overview and operations, before and after trial policy checks, model failure, renewal, cancellation, scoped decisions over 40 synthetic drafts and restoring 101 tables. Test calls bind controller arguments directly. No complete authentication flow is inferred. |
| [Provider evidence](../../commercial/providers/evidence.json) | 68 offline scenarios in six TypeScript adapters. This count is independent of the 68 V1 comparisons. One create request on an ambiguous LinkedIn failure, receipt checks and missing metric regression cases. No external login, SDK transport qualification, actual post or remote metric. |
| [Payment evidence](../../commercial/payment/evidence.json) | 195 synthetic denials, 12 reads and three unbilled deletion preflights with no observed side effects. Test and live credentials cannot activate transport. Internal fixture events do not establish sandbox purchases. |
| [Studio](../../commercial/studio/test.cjs), [consoles](../../commercial/console/test.cjs), [draft reviews](../../commercial/reviews/test.cjs), [reports](../../commercial/analytics/README.md) | Five Studio, ten console, seven draft review and eight reporting cases. With the website and locale checks the combined run passed 32 tests with one optional browser test skipped. The local model transport was substituted in tests. No model or paid AI was called. |
| [Commercial type check](../../commercial/tsconfig.json) and [identity replay](../../tools/identity_test.py) | Targeted no-emit type check and seven identity tests passed. Full frontend, Nest and worker builds require the hosted check. |
| [Native evidence](../continuation-results.md) | Existing Rust and SQLite scheduling, Windows rehearsal, Rust and C image processing and desktop tooling retained. No new native cutover. Desktop installation on clean devices, macOS, mobile rights and native pairing remain open. |

The [draft review API](../../apps/backend/src/api/routes/commercial.routes.ts) and [owner panel](../../apps/frontend/src/components/commercial/reviews.tsx) use the [Cloud text review migration](../../commercial/db/003.sql). Joined workspace and brand scopes, latest 30 ordering, a simultaneous decision race, revoked access, edits and a returned revision were exercised with real PostgreSQL. All 40 synthetic posts remained drafts. Media, threads, automatic dispatch and a full owner to worker journey remain open.

Both dashboard suites ran locally. The original suite covered 36 views and 463 local links. The commercial suite checked six language and viewport combinations down to 320 pixels, keyboard controls, filters, search, deep links and horizontal overflow. Later changes to capability descriptions and evidence paths use the same templates. Rerun before release.

## Hosted verification and release holds

At 23:25 UTC on 30 December 2026 the [Cloud application check for 6ec2f0cd](https://github.com/TheHalfmoon/Postral/actions/runs/52861649432) had no assigned runner. All three Cloud runs and four earlier engineering runs were queued. No hosted success or failure is inferred. The revision was verified on remote main with a clean checkout. Temporary research extracts and the synthetic PostgreSQL cluster were cleared. The checkout, existing tools and original reference occupied roughly 3.50 GB in logical file sizes, including 2.86 GB of previously measured workspace dependencies. Physical allocation can differ because of hard links. Shared caches and the host virtual disk are excluded.

[Earlier engineering run](https://github.com/TheHalfmoon/Postral/actions/runs/52852397405) and [initial Cloud run](https://github.com/TheHalfmoon/Postral/actions/runs/52857647037) were queued during a [GitHub runner assignment incident](https://www.githubstatus.com/incidents/7tc25rmr251l). The [registry revision check](https://github.com/TheHalfmoon/Postral/actions/runs/52860512981) was also queued. See [Cloud history](https://github.com/TheHalfmoon/Postral/actions/workflows/cloud.yml) for the current state and commit. A dispatch alone is zero passing checks. Inspect the exact SHA and result before crediting the [retained stack](../../commercial/stack/README.md). The isolated runner uses synthetic accounts, a closed network namespace, SMTP capture and a disconnected social channel.

The [acceptance review](acceptance.md) and [operating procedure](operations.md) identify the boundaries. Prioritize authenticated account creation to first draft, review and worker dispatch with approval revalidation. Resolve per-client storage isolation, idempotent finalization across worker crashes and ambiguous provider outcomes, and full customer export and deletion. Validate the purchase lifecycle with approved test accounts, production economics with quotes and telemetry, media restore and a separate always-on execution host. No full regulatory, accessibility, support, redistribution or production approval is asserted.

## Reproduce from the official checkout

Use the locked workspace and Node 22.24, Python 3.11 or newer, Linux PostgreSQL tools and matching Prisma engines. The two browser suites additionally require Playwright and Edge. The P05 comparison requires the retained reference tree and Compose tooling. No merchant, social or model credentials are required.

```sh
python -B tools/check_start.py
python -B tools/github-report.py --check
python -B tools/identity_test.py -v
node tools/compare-reference.cjs --check
node node_modules/typescript/bin/tsc -p commercial/tsconfig.json
node --experimental-strip-types --test --test-concurrency=1 commercial/analytics/report.test.mjs commercial/studio/test.cjs commercial/console/test.cjs commercial/reviews/test.cjs marketing/test.mjs
node commercial/providers/check.cjs --check
node commercial/payment/verify.cjs
bash commercial/db/test.sh
python -B commercial/economics/model.py --check
python -B commercial/matrix.py --check
python -B commercial/report.py --check
python -B commercial/report_test.py
```
