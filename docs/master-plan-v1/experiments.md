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
