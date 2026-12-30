# Execution checkpoint · 30 December 2026

## Commercial extension after beec674f

Follow the [commercial work orders](commercial/Plan.md) and [current release decision](commercial/readiness.md). The [test record](commercial/verification.md) identifies the linked Cloud changes, unresolved findings and limits. Keep earlier evidence and statuses separate.

## Continuation from 03ef5998

The [continuation results](continuation-results.md) link the tested commit, workflow run, requirement counts, independent reviews and remaining verification work.

Use the [current evidence index](progress.md) for requirement counts and the [register](master-plan-v1/register.json) for each work order's success case, failure case and source files. The [EGM review](master-plan-v1/implementation_readiness_report.md) and [independent recheck](../evidence/P22/continuation-recheck.md) describe the accepted changes and remaining limits.

All 68 comparisons now have [paired records](parity.md). A [PostgreSQL test](pg-roundtrip.md) compares selected real draft and calendar operations with no real Temporal worker. The [v2 scheduler](scheduling.md) and [client](sdk.md) handle ambiguous wall times and approved revisions. The new [Windows executable](../evidence/P11/continuation-webview.json) matches the [extracted installer payload](../evidence/P11/continuation-package.json). [Load](reliability.md), [interrupted writes](interruption.md) and [Linux media conversion](native-media.md) are separate test scopes. The [Mastodon adapter](provider-delivery.md) is opt-in and separate from the local simulation worker.

Recheck the [hosted runs](https://github.com/TheHalfmoon/Postral/actions/workflows/engineering.yml) on the exact revision before crediting any platform. Full service startup, logged-in parity, live qualification and distribution remain open.

## Earlier engineering records

The Windows portable kit was built and verified at 473bfa79. See [repository checks](repository.md) and [current progress](progress.md). The hosted run is tracked separately from local evidence. Check its result before claiming macOS support.

The source of truth is https://github.com/TheHalfmoon/Postral on main. The reviewed plan is tagged postral-plan-public-v1. The localized frontend passed on the public commit f9bdd601. A verified tree of the v2.31.0 acquisition is the parent of the planning tag. This is sufficient for source comparison from a full GitHub clone. The tested Windows sources, restore interruption repair and test project are at c462acc4. Later commits capture the verification tools and evidence. See public-history.json for revision correspondence. Keep the source checkout. Generated work directories are disposable after reproducibility checks.

P01 primary acquisition is complete. P00 and P02–P18, P20–P25 have scoped results and open work. P19 needs device and integration qualification. P25 passed a scoped archive and restore exercise at aa6555de. Complete release acceptance is held. Use docs/master-plan-v1/register.json and qualification.json for exact credit and outstanding work. A local Windows rehearsal has been exercised. Live providers, team server parity, reliable transfer of media, clean installation and release readiness remain open.

Resume by checking git status and git rev-parse HEAD. Follow README.md for the locked builds. Run rtk proxy python tools/build-web.py with memory headroom and inspect evidence/P05/build/frontend.json and memory.json. Next, qualify the reference service graph in isolation and verify one full draft calendar roundtrip. Run rtk proxy python tools/milestones.py, then tools/plan.py, tools/check_start.py, tools/dashboard.py and tools/github-report.py in that order after refreshing evidence. Never schedule a real external action from this build.
