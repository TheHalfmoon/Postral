# RC3 engineering checkpoint

**Commercial release remains on hold.** The baseline is [1d0d9635](https://github.com/TheHalfmoon/Postral/commit/1d0d9635edfde2596e9375af180f8bb37c9bbac4). [Review and gate tasks](rc3-review.md) · [Evidence](rc3-evidence.md) · [Individual queue](execution.jsonl) · [Founder actions](founder-actions.md) · [Provider setup](provider-setup.md)

## Scope and acceptance

| Measure | RC2 | RC3 |
| --- | --- | --- |
| [Original requirements](../progress.md) | 39 verified, 239 partial, 170 unstarted, 7 external | 44 verified, 259 partial, 145 unstarted, 7 external |
| [Commercial requirements](readiness.md) | 96 verified, 167 partial, 251 open, 2 external | 115 verified, 175 partial, 224 open, 2 external |
| [Strict comparisons](classifications.json) | 51 matched, 15 partial, 2 external | 56 matched, 11 partial, 1 external |
| Customer journeys | 19 verified, 6 external | 19 verified, 6 external |
| Commercial gates | 18 verified, 10 open, 4 external | 18 verified, 10 open, 4 external |
| Live providers | 0 qualified | 0 qualified |

The registers overlap. The same feature can have separate implementation, comparison and authorization requirements. Inspect any obligation with `python -B commercial/execution.py --id PR-FUNC-1617`. The [original register](../master-plan-v1/register.json) and [commercial matrix](matrix.json) retain individual decisions. Dependency order does not mean all unfinished work is blocked on outside accounts.

The five original acceptances cover separate CLI media contracts PR-SYS-1809 and PR-SYS-1812 through 1815. Twenty-five previously unstarted rows gained evidence, while three previously partial and two unstarted rows became verified. The 19 commercial acceptances cover 13 scoped API and CLI records, four restored sessions and two overlapping video-processing checks. Four previously partial rows advanced to verified and twelve open rows gained partial evidence, leaving 175 partial. The seven original and two commercial external records retain their individual restrictions. No approved accounts, devices, authorizations or release rights were supplied.

## Runtime results

[Successful comparison](https://github.com/TheHalfmoon/Postral/actions/runs/53190142782) at [7e2833a4](https://github.com/TheHalfmoon/Postral/commit/7e2833a470fdd4d46d852288928e791cd5608946) produced [56 strict observations, 14 supporting cases and three recorded differences](../../evidence/P05/paired.json). All 51 previous strict IDs remain. New cases cover calendar drag, image payloads, writing, interrupted chat and clipping. The [independent source replay](https://github.com/TheHalfmoon/Postral/actions/runs/53190340305) and [Cloud check](https://github.com/TheHalfmoon/Postral/actions/runs/53190336512) passed at the same revision.

| Remaining runtime IDs | Disposition |
| --- | --- |
| PR-FUNC-1602 | Controlled mobile redirect. Device sign-in, reset, return and logout still need testing. |
| PR-FUNC-1608 | External. Threads consent and cancellation used a local transport. Real sandbox lifecycle still required. |
| PR-FUNC-1609, PR-FUNC-1630 | Reference defects. Original preview returned 500 twice and the original operator CLI failed compilation and injection. Preserve working Postral preview and diagnostics. |
| PR-FUNC-1617 | All 35 registered limits exercised. Browser variants and approved sandbox payloads remain. Listmonk hits the ingress limit and Dribbble requires a valid image. |
| PR-FUNC-1627, SRC-467fddd76c | Two verified improvements for the same correction. Postral refuses rejected or interrupted webhook acknowledgements. No strict credit. |
| PR-FUNC-1632 | Original extension lacks a comparable popup. The isolated local-draft extension does not import browser account cookies. |
| SRC-89dfffe507 | Original hourly behavior retained. Only Postral exposes the new interval. |
| SRC-c888fca02f, SRC-b810080db8, SRC-fc9d2dfe16 | The legacy merchant transports are disabled. Controlled notifications and internal statements do not prove receipt, renewal or cancellation parity. |

## Customer experience review

The [public reference](https://postiz.com/) and [pricing page](https://postiz.com/pricing) inspected on 1 January 2027 advertised agent and classic scheduling, a visual calendar, approval through automation, more than 30 networks, CLI, MCP and API access. The entry offer showed $29 monthly for five channels, a seven-day trial, three AI videos and 60 clipping minutes. These are public claims. No private reference workspace was accessed. Postral continues to show proposed prices, a fourteen-day trial and a no-payment notice. Unlimited paid use and real model availability are unproven.

Independent review of [the previous screens](rc2-experience.md) and [initial RC3 viewports](rc3-evidence.md) found raw byte counts difficult to scan, ambiguous Arabic dollar symbols, small plan controls and indistinguishable invoice button names. [Changes](https://github.com/TheHalfmoon/Postral/commit/41258485) group the controls, label plan names in both languages, distinguish unavailable annual billing and let customers expand exact storage values by keyboard. Arabic pricing isolates the currency code and localizes channel counts. Invoice and receipt controls include the date, amount and position for assistive technology. The reviewed [browser driver](../../commercial/browser/journeys.cjs) tests navigation, onboarding, pricing, plan comparison, status and approval in four language and width combinations. The [component checks](../../commercial/console/test.cjs) cover denied reads, interrupted downloads and failed actions. Full screen reader, touch-device, composer, asset picker, empty state and analytics usability review remains open.

## Release dependencies

- CJ06 and CJ11 still need authorized account consent and confirmation of the remote object. The recorded adapter calls cannot approve CG10, CG14 or CG15. No real content was sent.
- CJ17 through CJ20 still need an eligible merchant and authorized sandbox purchase, upgrade, invoice and cancellation. CG07 and CG08 require real provider statements. Internal ledger, signed fixture, refund and download checks cannot satisfy that condition.
- CG01, CG27 and CG31 require the complete acquisition, distribution grants, jurisdiction review, retention and corresponding source checks. The protected local branches and acquisition remain intact. The reviewed thirteen unique historical commits did not introduce application or native changes missing from the public import. No private refs were published.
- CG22 requires all supported clients through a shared approval and withdrawal lifecycle. CG24 needs authorized devices, signing and distribution accounts. Internal desktop artifacts and local media commands do not complete mobile or native delivery. Retained TypeScript remains the functional implementation.
- CG26, CG28, CG29 and CG30 require independent recovery infrastructure, sustained mixed traffic, measured costs and quotes, private staffed escalation, a controlled domain and sender, production security review and launch authorization. The [short load measurement](rc3-evidence.md) cannot establish endurance. [Operating procedure](operations.md) · [Economics](../../commercial/economics/README.md) · [Support](support.md)

## Integrated qualification

All five workflows passed at [e83643cc](https://github.com/TheHalfmoon/Postral/commit/e83643ccb5f43f694e37b76a443233f669a5f272). The [job record](rc3-ci.json) records the official run URLs, attempts and successful jobs. The prior engineering attempt on 7e2833a4 lost the queued macOS job. The [revision comparison](https://github.com/TheHalfmoon/Postral/compare/7e2833a4...e83643cc) changes only reports, evidence and registry generators.

| Hosted workflow | Result |
| --- | --- |
| [Engineering](https://github.com/TheHalfmoon/Postral/actions/runs/53191732182) | Application checks, PostgreSQL, Linux, Windows and macOS kits, separate Windows installer host passed. |
| [Cloud](https://github.com/TheHalfmoon/Postral/actions/runs/53191736855) | Retained customer stack, bilingual browser checks and updated registries passed. |
| [Paired comparison](https://github.com/TheHalfmoon/Postral/actions/runs/53191741638) | Both installations and comparison passed. All 56 strict, 14 supporting and three differing records reproduced without any changed payload. |
| [Source recovery](https://github.com/TheHalfmoon/Postral/actions/runs/53191746670) | Archive and separate restore passed. |
| [Clean macOS host](https://github.com/TheHalfmoon/Postral/actions/runs/53192717546) | The macOS 15 kit from the engineering run passed installation. |

The follow-up receipt commit changes this report and the JSON record only. Check with `git diff --name-only e83643cc HEAD` at the receipt revision. The release remains unsigned and internal. Temporary browser captures and local comparison dependencies were removed after verifying the saved copies and the hosted checks. Git repacking retained all 64,624 objects and all refs before the receipt commit. The checkout, pre-existing support files and acquisition together occupied approximately 535.2 MB in decimal file bytes.

The external rows are PR-FUNC-1608, PR-FUNC-1619, PR-FUNC-1620 and PR-REL-3417 for approved provider testing, PR-UX-3100 through PR-UX-3102 and CP-05-X04 for mobile qualification, and CP-19-X01 for a separate always-on host. Independent implementation work also remains across the partial and open groups.

## Reproduce

Use a main-branch checkout with GitHub CLI authorized for the official repository. Dispatch `gh workflow run cloud.yml --ref main` to start PostgreSQL, Redis, Temporal, Next and Nest with isolated accounts on an ephemeral Ubuntu runner. Run `gh workflow run paired.yml --ref main` for the separate original and candidate installations. Follow the [Cloud instructions](../../commercial/stack/README.md) and [active application checks](../../.github/workflows/cloud.yml). The isolated process ends with the test. There is no public service or retained customer login. For interactive local use see the [website](../../marketing/README.md), [single-owner studio](../personal-server.md) and [scoped CLI](../../commercial/cli/README.md). Those are distinct surfaces.

Use `python -B commercial/stack/verify_evidence.py` while GitHub logs are retained. Use `python -B commercial/execution.py --check` to validate the execution queue. [Registry verification](../../.github/workflows/cloud.yml) also runs on a clean checkout.
