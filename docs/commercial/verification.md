# Commercial engineering evidence

**No customer launch.** This extends [the founder-reviewed revision](https://github.com/TheHalfmoon/Postral/commit/beec674fb570e776c8bb8cabf77940fa49f012f2). The [current register and decision](readiness.md) and [searchable bilingual dashboard](dashboard.html) are generated from the same data. Open the HTML from a source checkout. Neither a local proof nor the existence of a feature grants commercial acceptance.

## Client reports and workspace archives

[Report implementation](https://github.com/TheHalfmoon/Postral/commit/ba684a8e1063ef5a14aae4e6dff8d478b9d7e7cc) passed the [built application check](https://github.com/TheHalfmoon/Postral/actions/runs/53011776057). [Workspace export](https://github.com/TheHalfmoon/Postral/commit/a0032b1abcb23d410e9e34cd7e992d8f53a07f36) passed [44 Chromium stages](https://github.com/TheHalfmoon/Postral/actions/runs/53012579422). Each of the four English and Arabic runs at 375 and 1366 pixels switched between two clients within one organization. The browser saved distinct drafts through Nest, checked 7 and 30 day summaries against seeded receipts, downloaded both archives and read their contents independently. Private WebP digests matched. No other client's identifiers or media were found.

- **CJ23 and CG16** cover workspace isolation and arithmetic. Windows select posts by confirmation time. Totals cover the latest available public counters for those posts, including true zeroes. Missing observations do not increase coverage. **CJ13 stays open** because the fixtures cannot attest to provider-period engagement.
- **CJ21 and CP-08-16** cover exporting the selected Cloud workspace. The owner gets a USTAR file with `workspace.json` and private WebP bytes. The manifest covers brands, channels, saved posts with matching workspace and channel records, reviews, delivery and archived attempt metadata, invitations, contributions and Studio usage. Billing, credentials, unassigned legacy posts and disconnected or remapped posts without a current match are outside this scope. The browser assembles the file in memory. No large-tenant capacity claim. A recorded manifest request does not establish that a download completed.
- **Access checks** in [clients-test.cjs](../../commercial/db/clients-test.cjs) cover separate contributors, revocation, owner suspension, media denial and one audit event per successful manifest. The [worker test](../../commercial/db/worker-test.cjs) checks restored consent and receipt state. A 102-row history addition tests page limits, 7 and 30 day membership, exact sums beyond JavaScript integer precision and complete export.
- The [shared observation view](https://github.com/TheHalfmoon/Postral/commit/8843d0d3ba1e6b38aaa54ca153eb7b360e86949d) applies one access rule to calendar, reports and exports. The [first restore comparison](https://github.com/TheHalfmoon/Postral/actions/runs/53013082598) detected that PostgreSQL flattened parentheses around the numeric bounds after restore. [Explicit bounds](https://github.com/TheHalfmoon/Postral/commit/782082a509f894168f9f216799d8ddd9939e5751) preserved the definition byte for byte in the disposable local cluster. The equality test remains unchanged. The [hosted application engineering rerun](https://github.com/TheHalfmoon/Postral/actions/runs/53013880013) passed, including logical restore, retention, quota, rollback, browser navigation and controller checks.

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

### Integrated delivery, recovery and review

The starting point for this sprint was [59463c23](https://github.com/TheHalfmoon/Postral/commit/59463c23a9b84cf9a653ba6f85e9458aca4b722c). [The operating procedure](operations.md) describes the direct-session boundary, recovery limits and actions that stay disabled. [The stack instructions](../../commercial/stack/README.md) list entry points and the precise startup and shutdown procedure.

| Revision and run | Verified observations |
| --- | --- |
| [4837b7fd](https://github.com/TheHalfmoon/Postral/commit/4837b7fd4d04cb234f1dbbb850d160377abb22e9) · [application and database job](https://github.com/TheHalfmoon/Postral/actions/runs/52868955836/job/163669234465) | Connected the single-text Mastodon adapter to the Cloud orchestrator and bound fresh credentials to an exact grant. A durable claim precedes the request. The receipt is checked against account and status. Analytics are fetched separately. The complete workflow failed because GitHub could not assign the Arm Mac after 15 minutes. |
| [5af437dd](https://github.com/TheHalfmoon/Postral/commit/5af437ddafa5159a238060fb1ad6a8e31081c36b) · [Cloud run](https://github.com/TheHalfmoon/Postral/actions/runs/52871352556) | All 24 Chromium stages passed. Concurrent tabs forced stale approval denial. Sharp and libvips rejected a corrupted PNG with readable metadata. After a quota failure and retry, a 4096×2048 source became one smaller 3072×1536 WebP. The decoded download kept its digest across restart. A synthetic archived rejection was visible in publishing history. The operator inspected it with one redacted audit and no new send. |
| [32620f82](https://github.com/TheHalfmoon/Postral/commit/32620f82401d8348960801156a64612c6150719c) · [engineering run](https://github.com/TheHalfmoon/Postral/actions/runs/52871566028) | All four jobs succeeded. The [database and web job](https://github.com/TheHalfmoon/Postral/actions/runs/52871566028/job/163678045895) also proved that the shared library excludes private metadata, counts and writes, with Community reads unchanged. All 116 website renders passed the selected axe rules, keyboard and configuration checks. A real worker timer with no browser processed a due operation across restart. An abandoned claim and an acknowledgement loss caused no retransmission. |
| [2d48c5c0](https://github.com/TheHalfmoon/Postral/commit/2d48c5c0b04882098b4f1fea12ce1d9cffccc966) · [Cloud run](https://github.com/TheHalfmoon/Postral/actions/runs/52872610813) | All 28 Chromium stages passed, seven for each language and viewport. A single request saved the Threads and Mastodon drafts atomically. Replay returned both IDs. Editing the Threads copy left the Mastodon text intact. The two approved revisions, held UTC dates and history remained identical after restart. Suspension denied an existing session. A foreign tenant could not enroll the same workspace. One enrollment audit remained. |
| [0281329c](https://github.com/TheHalfmoon/Postral/commit/0281329cafd1997fe86a5ede9e4e81deaba35a08) · [Cloud recovery job](https://github.com/TheHalfmoon/Postral/actions/runs/52873615128/job/163684920546) | All 28 browser stages passed. The job checked direct sessions, aggregate trial states and publishing queue counts. The storage step restored two logical backups to fresh databases. The first snapshot preceded a single in-memory POST with a lost acknowledgement. Before and after competing worker polls, withdrawal and reconsent failed. The persisted state was `restore_review`, without an attempt or receipt on the restored copy. The second restore preserved the synthetic confirmed receipt and the distinction between zero and missing metrics. Both recovered the same image digest, owner access and member and foreign-tenant denials. |

The independent decisions cover CJ10, CJ12, CJ16 and CJ24, and CG11, CG13, CG20, CG21, CG25 and CG32. They also cover CP-08-11, CP-13-01/02/03/08/09/15/22/23/26, CP-14-01/02/06/12/16, CP-18-03/04/10/12/15 and CP-21-X01/X02. A workspace owner acted as the approving manager. The tests used tokenless destinations, a synthetic failure for support, and a separate worker with controlled HTTP responses. Those earlier cases do not establish contributor submission, live delivery, provider analytics totals, a working physical-clone fence or disaster recovery on another host.

[Dribbble credential handling](https://github.com/TheHalfmoon/Postral/commit/08e41e75c7e0e9cd0e3a68d1de83030846a47c0b) passed [the initial application run](https://github.com/TheHalfmoon/Postral/actions/runs/52878524274). Review then found that an accepted upload could be mistaken for a completed shot. The adapter now requires a created shot with a valid location or a matching published shot and author after asynchronous acceptance. It sends a generated filename and never repeats the create in that check.

The [offline contracts](../../commercial/providers/README.md) exercise 105 scenarios across eight adapters. Seventeen checks cover Dribbble reconnection without credential transfer, a form-based exchange, redirects, required scopes, identity, upload metadata and receipt validation. The 20 Facebook scenarios include lost acknowledgements, explicit preset rejection, rate limits, page-bound feed receipts and missing metrics. No provider returned a live receipt.

### Workspace access and editorial decisions

| Change | Evidence |
| --- | --- |
| [217ff22a](https://github.com/TheHalfmoon/Postral/commit/217ff22a8fae5b345a20a4da86deff7a271d6524) | [All four engineering jobs](https://github.com/TheHalfmoon/Postral/actions/runs/52874902513) passed. The native builds covered Windows, Ubuntu and Intel macOS. The backend compiler and isolated database checks also passed. |
| [dff07ac3](https://github.com/TheHalfmoon/Postral/commit/dff07ac32e86ae105e10075739f7124386a7f439) | [32 Chromium stages](https://github.com/TheHalfmoon/Postral/actions/runs/52875893752/job/163692458105) passed. The owner and contributor registered separately. One acceptance survived reload. Wrong-recipient, repeat and withdrawn invitations failed. Revocation removed the brand from the inbox. |
| [55a4267a](https://github.com/TheHalfmoon/Postral/commit/55a4267aba96d36a5a4c550b847e0694149ea064) and [c5293921](https://github.com/TheHalfmoon/Postral/commit/c5293921c343729bde53786266472d1c57d6dc98) | [Cloud application](https://github.com/TheHalfmoon/Postral/actions/runs/52877211852/job/163696871618) at `c5293921` checked 36 Chromium stages. The contributor could retrieve just the selected WebP. Its bytes matched the owner’s digest. A different text or digest could not be approved. A subsequent return failed. The original revision, decision and ordered audit survived restart. |
| [5f313e4c](https://github.com/TheHalfmoon/Postral/commit/5f313e4c2fbbce8a171a99d89b664fce23bf8536) | [Application checks](https://github.com/TheHalfmoon/Postral/actions/runs/52877601817/job/163698187005) cover two clients under one organization, 70 offline component and service tests, 88 provider scenarios, admission races and a fresh 111-table PostgreSQL restore. Native packaging was intentionally skipped in this application-only run. |

Independent review supports CJ14, CJ15, CG06, CG18, CP-08-12/13/14, CP-10-02 and CP-17-02/03/04/05/11 for these cases. The browser test uses a controlled Professional fixture between two Creator seat refusals. The [database test](../../commercial/db/test.sh) holds the last seat while the retained join waits. After a downgrade and restart, reactivation fails. The admission checks use PostgreSQL’s default read committed isolation and preserve pre-enrollment memberships. A suspended owner retains their seat.

The [two-client test](../../commercial/db/clients-test.cjs) seeds the Agency plan and second workspace. Each workspace has one brand. The two contributors use separate accounts. Cross-client assignment and preview fail. One loses access while the other’s text, attachment and audit remain intact and the owner can still approve. No customer can infer authorization to publish from that decision. This does not cover same-workspace brand isolation, client-side approvals, a self-service second workspace, metrics switching or exports.

### Native and storage evidence

[The kit builder](../../tools/ci-kit.py) binds each manifest to the checked-out SHA, verifies SQLite recovery in a new directory, then reopens the archive and checks the allowed members and hashes. The [Intel Mac job](https://github.com/TheHalfmoon/Postral/actions/runs/52871566028/job/163678046353) reported an x86_64 Mach-O desktop executable, 25 passing native tests and seven passing server tests. Linux exercised the CLI and server. Windows also built the GUI and engineering installer. No installer or binary was added to the repository. The following GitHub artifact records are for `32620f82`. Their scheduled expiries are in UTC on 1 January 2027. The times are retention settings, not proof of deletion.

| Runner | Artifact | SHA-256 | Expires |
| --- | --- | --- | --- |
| Ubuntu | 18290836909 | `dc6a47d0190296ee912c44a3732bc2efca1ef74bf5b98cb610f2e1593f6aa026` | 00:36:43 |
| Windows | 18290948875 | `46f5a68d98cf63a105f7212a38d06f7e3b6d2f72012d2087e27635f30e056467` | 00:38:25 |
| Intel macOS | 18291156795 | `da87c9779bd1e5398da974074dd10319daf2e8c6ffbe6adda9c3148c5c4a299b` | 00:41:40 |

No system has passed signed installation, upgrade and removal on the basis of this build. The engineering workflow defaults to Arm macOS. Selecting the Intel runner uses the same checks on another architecture. Neither arm64 qualification nor a new Rust cutover is claimed.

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
node --experimental-strip-types --test --test-concurrency=1 commercial/analytics/report.test.mjs commercial/studio/test.cjs commercial/console/test.cjs commercial/reviews/test.cjs commercial/history/test.cjs marketing/test.mjs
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
