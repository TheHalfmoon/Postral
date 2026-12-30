# Feasibility log • pre-cutover

All observations refer to this Windows 11 x64 development machine, 16 GiB, i5-13420H, Rust 1.100. Reproduce from a clean isolated profile. The procedure is also the proposed test where there is no measurement. Unrun rows supply no favorable evidence. See qualification.json for subsequent runs.

|EXP|Hypothesis and reproduction|Planning observation, limitation and decision|
|---|---|---|
|01|Frozen pnpm install, explicit Prisma generation, then pnpm build and test|7 projects, 3,524 packages targeted. Install in progress at design review. No blanket build claim|
|02|Measure process tree at 30s idle after synthetic sign-in|No running stack, Docker engine offline. Retain server services|
|03|Run the Rust probe described below|100,000 inserts in 401 ms once. Storage feasibility only|
|04|Close SQLite after a committed claim and reopen|Conditional repeated change affected 0 rows. Adopt WAL and FULL provisionally|
|05|Run identical fixtures in local PostgreSQL with two clients|No host psql on PATH during intake. Keep Prisma authoritative on server|
|06|Build probe with Tauri feature, then launch actual package|Dependency build started. A library build cannot prove WebView startup|
|07|Run prototype/verify.cjs and exercise a typed JSON snapshot|Six counter assertions passed. IPC requires its own test|
|08|Print rusqlite::version() from the linked probe|3.54.1. Accept bundled C via safe bindings|
|09|Generate a local color bar, request thumbnail and malformed input|FFmpeg installed. Require actual conversion before promotion|
|10|Run tools/providers.mjs and tools/providers.contracts.mjs|36 source files, 35 enabled. Contracts cover a subset only. Keep TS|
|11|Reopen inflight probe and move to uncertain|1 held. Clean reopen, still require crash injection|
|12|Claim the same job twice|1 then 0, sequential. Require concurrent workers and provider receipts separately|
|13|Launch without a network and switch brands, then reconnect|Offline authoring candidate. No synchronization claim|
|14|Send a synthetic input to a loopback model with consent then deny|Model selection unconfirmed. Keep disabled|
|15|Start stdio, initialize, list tools and refuse unauthorized mutation|Reference MCP files identified. Require native transcript|
|16|Compare keys and compose mixed Arabic and English in RTL|1,190 keys in each upstream catalog, 41 Arabic values retain old Latin branding. Human review open|
|17|Separate engine ready time from full window visible, log memory|Unmeasured at planning, no target promotion|
|18|Launch portable build with Docker offline|Engine endpoint unavailable. Verify running instance separately|
|19|Repeat with runtime PATH excluding Node|Build requires JS tooling. No runtime claim until exercised|
|20|Build locked Windows x64 and macOS arm64 packages|Windows available, macOS unavailable. Keep per-OS gates|
|21|Close WebView with a separate worker and wait for a due fixture|Requires opt-in worker lifecycle. UI-only mode stops on exit|
|22|Advance test clock beyond grace, then suspend a physical host|No physical suspend authorized on shared machine. Keep simulated and physical results distinct|
|23|Use a beta predicate on an alpha claim|0 changes. Require API-level isolation before acceptance|
|24|Interrupt schema change then restore into another profile|Backup and down-migration proof required before switching stores|

## Reproducing the storage probe

In a disposable directory create a Rust 2024 package and put evidence/P00/probe.rs at src/main.rs. Use rusqlite 0.43.0 with bundled and backup features, dev debug=0, run cargo run. This experiment replaces a table in durability-test.db, so run only in a new directory. See evidence/P00/probe.txt. It measured the insert transaction, excluding initialization. It did not simulate a social network, end-to-end scheduling, sustained load or a crash.

## Later observations

Use the procedures in [verification.md](../verification.md). The table above preserves the evidence available at the planning decision. These observations are from the subsequent implementation on the same Windows machine and its Ubuntu WSL2 environment. Files below are under evidence/. The [engineering report](../founder-report.md) records sample counts and limitations.

|Experiments|Measured follow-up|Decision|
|---|---|---|
|01–02|P02 and P05/build contain per-component results. Both Compose files validated. No complete service process tree was observed.|Keep full-stack operations and resource consumption open.|
|03–04, 08|P06 includes concurrent scheduling, capped SQLite storage and interruption during restore. P20/bench.json records 110,001 posts and a 39.426 ms p95 future queue tick.|Use SQLite through the Rust binding for a single writer domain per profile. No general server-store equivalence.|
|05, 24|P08 includes a fresh 91-table schema, dump and restore, refusal to overwrite an export, and two-brand import. The source schedule became a held-back draft.|Allow controlled staging only. Keep the original writer authoritative.|
|06–07, 21|P11 records the actual WebView2 executable extracted from setup. A close followed by a scheduled tick, a forced exit and reopen preserved the outcome. P20/ui.json recorded 7.9 ms IPC p95.|Retain Tauri for Windows testing. No clean installation or sleep guarantee.|
|09|P17/release.txt includes PNG and MP4 checks, original integrity and rejection of malformed input.|Allow opt-in local FFmpeg. Do not redistribute codec binaries.|
|10|providers/limits.json covers 42 cases over the 36 original adapter entries. P05/counter.json covers 12 CLI decisions.|Keep adapters in TypeScript. No live cutover.|
|11–12, 22|P06 records abrupt child termination, missed and uncertain transitions. P20/short-soak.json records 120 simulations with two processes and one restart. No duplicate receipts occurred.|Do not replay uncertain calls. Physical suspension and long endurance still require independent runs.|
|13, 23|P18/browser.json and P12/loopback.tap cover offline authoring and rejection of a cross-brand mutation. The combined overview is owner-wide.|Keep separate owner profiles. No synchronization or multi-tenant claim.|
|14–15|P06 covers synthetic Ollama responses and required consent. P17 covers scoped MCP requests, denial, revocation and repeat draft IDs.|Keep inference disabled by default. No inference quality or external action claim.|
|16|P18 records 70 Studio pairs, eight localized states and identical sets of 1,186 Arabic and English reference keys. P20/loopback.json includes an Arabic month transition p95 of 49.8 ms.|Require native-language review beyond automation.|
|17–20|P20 records 5.44 MB engine RSS and 200.8 MB private desktop memory. P11 proves extraction and startup on the development host. P21 records Rust and HTTP tests on Ubuntu. CLI PATH excluded Node in the benchmark.|Desktop memory budget missed. Clean Windows, macOS and native mobile remain open.|
