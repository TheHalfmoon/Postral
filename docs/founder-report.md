# Postral engineering handoff

The [continuation checkpoint](checkpoint.md) and [live register summary](progress.md) supersede the counts and build state in this historical evaluation. Review [the actual comparisons](parity.md), [database persistence](pg-roundtrip.md), [durable scheduling](scheduling.md) and [Mastodon delivery boundaries](provider-delivery.md) before using an engineering build.

## Earlier evaluation

**30 December 2026 · Engineering evaluation**

Use this build to rehearse a multi-brand publishing day with synthetic drafts. The Windows desktop, personal web studio and CLI can save and revise text, tie approval to a revision, schedule work and record a simulated outcome. They have no live social delivery path. The original full application is retained for migration and comparison. **Do not adopt the build as the production publisher.**

## What to open

Build using README.md or reproduce the archives using docs/verification.md. Archived machine-specific executables are excluded from Git. Extract Postral-Windows-x64.zip and launch Postral/postral-desktop.exe with WebView2 installed. The Windows setup program is a separate unsigned alternative for an isolated test machine. Postral-Studio.html opens the offline prototype in a browser. Each of the desktop, web server and standalone browser versions has independent storage. Do not expect synchronization. Use Postral-Dashboard.html for the latest saved engineering decisions. The local dashboard links to the repository root. If relocating the project, open docs/master-plan-v1/dashboard.html in the extracted source tree.

Use two sample brands. Save an Arabic draft under the first, switch brands, then return to check the intended target. Approve the revision, set a Riyadh rehearsal time and close the desktop window. Reopen from the tray to inspect the result. Quit from the tray to stop the worker. A sleeping or powered-off machine cannot execute schedules. Expired claims require review and work over fifteen minutes late is marked missed.

**تجربة داخلية** — أنشئ علامة تجارية تجريبية، ثم اكتب مسودة بالعربية وراجع الوجهة والوقت قبل الاعتماد. تُسجَّل نتيجة محاكاة محلية فقط. لا يتصل التطبيق بحسابات التواصل الاجتماعي. استخدم بيانات تجريبية، فملفات العمل والنسخ الاحتياطية غير مشفّرة. افتح لوحة المتابعة واختر العربية للاطّلاع على حالة كل بند.

## Independent readiness decisions

|Gate|Decision|Evidence and remaining work|
|---|---|---|
|A · Planning|PARTIAL|Two clean fresh-context reviews admitted the first reversible implementation. The full delivery backlog still needs detailed acceptance procedures.|
|B · Primary source|PASS|All 1,115 tracked files match the v2.31.0 Git tree. The full upstream history was verified separately. Auxiliary discovery includes metadata-only sources.|
|C · Identity|PARTIAL|Replay and static checks passed in their declared scope. Full rendering, operator traffic, binary and asset rights remain open.|
|D · Functional parity|PARTIAL|The retained application and the local workflows overlap. No end-to-end parity claim for any complete baseline workflow.|
|E · Native engineering|PARTIAL|Rust, SQLite through C bindings, scheduling, local tools and recovery work in selected tests. Live delivery and team migration remain open.|
|F · Desktop|PARTIAL|A real WebView2 session ran from the extracted Windows installer payload. The debug build is unsigned. Clean installation, upgrade, removal and performance are unqualified.|
|G · Server|PARTIAL|The one-owner web studio and worker passed private loopback tests. The full multi-user PostgreSQL, Redis and Temporal service graph has no verified roundtrip.|
|H · Providers|BLOCKED|No developer authorization, approved sandbox account or live receipt. No social content sent.|
|I · Mobile|BLOCKED|Phone-width browser checks only. Native rights, pairing, notifications, Android and iOS builds and device tests remain open.|
|J · Public release|BLOCKED|No publication authority. Rights, provider, privacy, parity and deployment gates are still open.|

## What was preserved and changed

The fork started from gitroomhq/postiz-app at fac8de3eda2c79babfba1e962f0e4730479120e7. The official repository is [TheHalfmoon/Postral](https://github.com/TheHalfmoon/Postral) on main. The accepted intake is postral-plan-public-v1 at 31cd7341. See docs/public-history.json for the original evidence identifiers. Internal engineering reviews have no official Google affiliation. The founder authorization is recorded with the original directive. It provides no separate rights-holder waiver. Retain AGPL source and notices. Review external fonts, service marks, codecs, hosted features and SDK terms before distribution.

The frozen dependency installation targeted 3,524 packages. Upstream Prisma generation, SDK, backend and orchestrator builds succeeded. Original Jest stopped on its missing Nx configuration dependency. The commands app referenced a removed graph method. The fork uses a dedicated TypeScript test project, keeps Jest discovery and coverage enabled, and uses the current command API with explicit opt-in. The adapted SDK, backend, orchestrator and commands compiled. Ten regression cases passed across the two imported helpers. Whole-project coverage remains unknown. See evidence/P02 and evidence/P05/build, including individual exit codes. The full reference frontend and its service qualification remain separate from the working local web studio.

The source scan covered 998 files with zero unexplained matches inside the declared scope. Seven identity checks passed and 613 changed files parsed with 3,113 alias references checked. The visual sheet is in evidence/P03. Public interface compatibility identifiers, package coordinates, legal text and selected historic contracts remain. Sixteen inherited extension files are excluded from this audit and from runnable packages. Postral Draft is a separate manual text and JSON popup. It has no site access. Its automated browser check opened the extension URL. The native handoff check used the CLI. Toolbar and operating-system clipboard behavior remain open.

The engineering index in docs/master-plan-v1 maps 24 review disciplines, 38 source records, the competitive matrix, 455 requirement records, 26 work orders, 68 parity entries, 11 dependency levels, architecture alternatives and staged experiments. These are planning and evidence counts. Feature equivalence requires behavioral proof. The source registry distinguishes acquired code from documentation and unavailable materials. No TypeScript provider was retired. The native path remains a limited parallel implementation.

## What was exercised

|Surface|Observed result and limit|Evidence in the source archive|
|---|---|---|
|Native domain|15 Rust tests on Windows and Ubuntu WSL2. Competing edits and schedules, expired claims, interrupted restore, capped storage, regional time and transaction rollback.|evidence/P06/tests.txt, evidence/P21/linux.txt|
|Desktop|Arabic onboarding, draft, review, schedule, hidden worker, forced stop, reopen, uncertain states and exit. The extracted executable hash matches the package record.|evidence/P11, evidence/P20/launch.json|
|Personal server|Seven Windows scenarios plus their parent. Six Ubuntu scenarios plus their parent. A pending job survives restart. Edge checked RTL login and lock at 390 × 800 on Windows.|evidence/P12/loopback.tap, evidence/P21/linux.tap|
|Local browser|Eight English and Arabic screens with zero observed remote page requests, page errors or automated WCAG A/AA violations in the tested states. Keyboard, assistive technology and human linguistic review remain open.|evidence/P18/browser.json, evidence/P18/keys.json|
|Provider contracts|36 TypeScript files and 35 registrations. The original length methods matched the fork across 42 isolated cases, including inherited logic. Twelve original-counter and CLI boundary decisions matched. Other Unicode and URL cases remain unproven.|evidence/providers, evidence/P05/counter.json|
|CLI, SDK and agents|Scoped MCP initialization, read scope, explicit draft consent, denial, pagination, retry and revocation. Local attribution and Ecra request mapping have no transport. No agent can publish through the native build.|docs/local-api.md, evidence/P17, evidence/providers/contracts.json|
|Media and AI|Local FFmpeg and ffprobe processed PNG and MP4 fixtures and rejected malformed media. Ollama consent and response handling used a synthetic endpoint. No model quality or connected paid service was tested.|evidence/P17/release.txt, native/src/media.rs|
|Storage and deployment|A temporary, peer-authenticated PostgreSQL 18.7 cluster loaded 91 tables. Dump and restore produced matching exports. Both Compose files passed configuration validation only.|evidence/P08, evidence/P12/compose.txt|

A migration rehearsal staged two organizations, two provider references, two posts and a media record. Eligible queued text became a draft. The original date stayed in staging. The importer rejected a brand mismatch, protected an existing file and quarantined a post with attachments. Media bytes, identities and complete histories did not migrate. Never activate a cloned schedule as a second authority. The restore CLI writes a separate verified profile and holds work before making it available. See docs/migration-and-operations.md and evidence/P22/review.md.

The adapted TypeScript frontend completed a production build in 204.89 seconds. Edge rendered an English and Arabic public preview with a synthetic API. The viewer profile changed the UTC timestamp to the following month in Riyadh. Both views passed the language, direction and date checks without browser errors. The Arabic test also checked the localized comment action and an isolated left-to-right account handle. See evidence/P05/preview.json. The real multi-service workflow remains open.

## Performance and reliability

The Windows 11 x64 host had an i5-13420H and approximately 16 GiB of RAM. Results are local samples under varying host load. Worker and CLI timings use the release binary. The desktop and personal server use engineering builds. Milliseconds below use the nearest-rank percentiles for the stated samples.

|Measurement|Samples|p50|p95|p99|
|---|---:|---:|---:|---:|
|Small CLI snapshot including process launch|30|30.011|64.200|71.591|
|Tick against 100,000 future jobs|20|26.557|39.426|50.397|
|Indexed SQL calendar query, no rendering|100|0.162|0.187|0.222|
|WebView IPC snapshot with three records|50|6.5|7.9|8.9|
|Loopback draft creation|100|4.558|7.123|8.343|
|Loopback snapshot with 100 posts|100|6.934|10.858|14.691|
|Arabic calendar month change|50|33.3|49.8|95.1|

The HTTP measurements used one local owner, connection reuse and sequential requests. The calendar ran in headless Edge with 100 records including 30 scheduled items. A month change was timed from a synthetic click to the second animation frame. All three p95 results met the 100 ms goal in this fixture. These tests do not cover the full reference service graph, multiple clients or a large rendered calendar.

The database contained 100,000 future schedules, 10,000 drafts and one simulated post across three brands. Starting a process and initializing a new profile took 296.6 ms. The worker RSS sample was 5.44 MB. Its 7.15-second observation is insufficient to certify idle CPU. The two-worker exercise lasted 130.23 seconds with one worker restart, 120 simulated completions and zero duplicate receipts. External exactly-once delivery, physical suspension and long-duration endurance remain unverified.

First profile and reopen times for the final desktop hash were 2,101 and 637 ms, then 600 and 549 ms. These are hidden selector timings with debugging enabled, not clean boot distributions. An earlier build took 4,202 ms. During a 20.35-second hidden desktop sample, CPU was 0.614% of one core. The median sum of working sets was 435.3 MB and can double-count shared pages. Median private bytes were 200.8 MB. **The 200 MB desktop budget was missed on these measurements.** Keep this target open until a release build is measured under an agreed definition. Full evidence is in evidence/P20.

## Recovery, packaging and release work

The Windows portable ZIP contains the desktop, CLI, server, SDK files, guidance, notices and dependency inventory. The Linux tarball contains the CLI and server for Ubuntu x86-64. Keep the matching source ZIP and history bundle. The source ZIP retains deployment recipes and the original reference surfaces for review. Never run inherited publishing automation automatically. The history bundle restores main and the planning tag. Its root commit contains the full v2.31.0 source tree. Use an unused folder.

```powershell
rtk git clone -b main .\Postral-History.bundle .\Postral-restored
```

See [the verified package manifest](../evidence/P24/rehearsal-manifest.json) for the specific revision tested. Read README.md, docs/checkpoint.md, docs/desktop.md, docs/linux.md and docs/personal-server.md in the source tree. The component-level CycloneDX file in evidence/P24 includes development and target-specific packages. It is an inventory, not a rights clearance. Verification records distinguish signing, installing, extracting and executing.

1. Qualify the complete reference frontend and isolated services. Capture one controlled organization, draft, approval, calendar and recovery journey before enabling a replacement.
2. Preserve the original workflow authority until request and response fixtures, retries and ambiguous outcomes match. Test each provider independently with an approved environment. No real credentials belong in this project.
3. Complete team isolation, credential vault integration, backup protection, retention controls, network verification and migration of assets. Current profiles and exports are unencrypted.
4. Finish media, editorial, analytics, collaboration, inbox and agent parity. Test model quality and review Arabic with a qualified native speaker. The 70 local string pairs and 1,186 matched English and Arabic catalog keys establish structural coverage only.
5. Measure signed release builds on clean Windows and macOS machines. Test visibility, trays, upgrades, uninstall, suspension, low storage and endurance. Qualify native mobile pairing on devices. Seek separate founder authorization before public deployment or publication.
