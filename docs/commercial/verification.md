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

## Independent sprint verification

Release remains on hold. The register credits the individual acceptance tests below. A working public page only establishes the navigation requirement for that page. It cannot establish that a product mentioned there has shipped.

| Evidence | Result and scope |
| --- | --- |
| [Cloud run 52866946073](https://github.com/TheHalfmoon/Postral/actions/runs/52866946073) at [d8025392](https://github.com/TheHalfmoon/Postral/commit/d8025392f590cb8a906c8a29957a77312029e5ba) | Passed all three production builds on an isolated hosted runner. Next, Nest, Prisma, PostgreSQL, Redis, Temporal, the orchestrator and local SMTP ran together. Two accounts kept their identities across a worker restart and a fresh worker email arrived. |
| [Browser assertions](../../commercial/browser/journeys.cjs) and [service controls](../../commercial/stack/browser.py) | All 16 Chromium progress checks passed across English and Arabic at 1366 and 375 pixels with the opposite language preference. Customer actions used actual pages and browser-managed secure cookies. Tests compared the database and server state before and after restart. |
| [Engineering job 163661118661](https://github.com/TheHalfmoon/Postral/actions/runs/52866532452/job/163661118661) at [cec89bfa](https://github.com/TheHalfmoon/Postral/commit/cec89bfa9596250bd7ef6e9ff0a0efcf9a7e4c06) | Passed backend type checking, paired database behavior, all three website tests, upload and scheduling races, ledger checks and a 104-table logical restore. This evidence is specific to the successful job. Its Linux rehearsal sibling exposed a Mastodon analytics discrepancy. |
| [Website suite](../../marketing/test.mjs) | 29 routes × two languages × two widths. Each page loaded images, had the correct direction and heading, fit the viewport, passed the selected axe WCAG 2.1 A and AA rules, switched locale by keyboard and rejected a missing child route. A manual audit, final legal notices, service monitoring and real destination configuration remain open. |

An independent reviewer inspected source at both revisions, the criteria and the official logs. The customer register credits CJ01–05 and CJ07–09. The runs followed site links, checked both pricing tables against the server catalog and confirmed that duplicate registration, early login and activation replay fail. They resumed onboarding, created a single workspace, kept a second tenant isolated, retried a trial, and checked expired access. Each browser profile recovered a saved bilingual draft, verified the digest of a downloaded WebP after restart, approved the displayed revision and recovered the same channel and UTC instant in the held queue. No real customer, third-party mail, provider publication or payment was involved.

CG03, CG04 and CG05 cover the clean stack, two activated owners and resumed onboarding. CG12 covers the tested **still-image** path, including corrupt input, foreign and revoked access, quota races and recovery. It grants no credit for video processing, the acquired media editor or commercial storage operations. CP-06-01 through CP-06-03 and CP-06-05 through CP-06-07 cover the retained startup and restart test. Cloud activation bypasses the original onboarding page, so CP-06-04 stays partial. CP-07-01 through CP-07-29 cover the public routes only.

### Defect history

[The first build failure](https://github.com/TheHalfmoon/Postral/actions/runs/52860512981) and [the next compiler error](https://github.com/TheHalfmoon/Postral/actions/runs/52864960718) affected both Nest builds. The LinkedIn organization adapter now serializes finite observations in the shared string format. [The first Chromium run](https://github.com/TheHalfmoon/Postral/actions/runs/52865891983) passed the server stages but stopped at a secure-cookie assertion. The current check reads the full browser jar and verifies the exact domain, path and security flags before using the authenticated session. The application still issues secure HTTP-only cookies.

### Remaining boundaries

The [original comparison record](../parity.md) still has no verified full-stack pair. Of 142 matched inputs, 132 agree and ten classified differences remain. The [provider checks](../../commercial/providers/evidence.json) use isolated transports. Billing is disabled at the external boundary. Internal synthetic events and successful quota tests provide no sandbox purchase or invoice evidence. The Studio tests use a substituted model transport. [Native evidence](../continuation-results.md) covers prior Rust, SQLite, media and desktop rehearsals without a new cutover. Final licensing, data export and deletion, always-on hosting, production instrumentation, signed device tests, real merchant and provider approvals remain outstanding.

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
node commercial/browser/storage.cjs
node commercial/browser/journeys.cjs --site
python -B commercial/economics/model.py --check
python -B commercial/matrix.py --check
python -B commercial/report.py --check
python -B commercial/report_test.py
```
