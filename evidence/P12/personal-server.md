# P12 personal server qualification

**PASS for the Windows single-owner loopback integration test. PARTIAL for server readiness.** The PostgreSQL multi-user migration remains a separate gate.

The experiment tests whether the shared studio can drive the native rehearsal scheduler on a private loopback origin, recover pending work after process termination, and keep credentials out of URLs and browser storage.

## Tested build

| Field | Observed value |
| --- | --- |
| Platform | Windows_NT 10.0.26300 x64 |
| Compiler | rustc 1.100.0 (0ef1bc386 2026-11-09), Cargo 1.100.0 (3acc79c0c 2026-11-05) |
| Dependencies | Axum 0.8.9, Tokio 1.54.1, rusqlite 0.43.0, subtle 2.6.1, path dependency `../native` |
| Runner | Node 22.24.0 (final run), Playwright 1.58.2, headless Edge 159.0.4402.78 |
| Profile | dev, debug information disabled, incremental disabled, one build job, cached crates |
| Initial offline build | 1 minute 35 seconds with a shared Cargo target cache |
| Locked rebuild | 0.72 seconds, no recompilation |
| Executable | `D:/Postral-work/target/debug/postral-personal.exe`, 4,775,424 bytes |
| Executable SHA-256 | `66cf6526194e249a11bc64805708d69396d9f7f66246f7d3cbb596765190d10b` |
| Cargo.lock SHA-256 | `06907a5522358b6c5059203d1e8bfebb1122aa2aa270f2da3bfefbf3d24daaf6` |
| Shared studio SHA-256 | `56c6005c027ab5c418ce5d16c64b1485c2a4f72d9a394eb78945ab244d859157` |
| Native lib.rs SHA-256 | `e664f6476126e6223076e6964705c45e58c1d5d043f869b0f18752ca746f6fd0` |

## Reproduction

From `D:/Postral/server` on the qualified machine with cached dependencies and Microsoft Edge installed, run the following in PowerShell.

```powershell
$env:CARGO_TARGET_DIR = 'D:\Postral-work\target'
rtk proxy cargo build -j 1 --offline --locked
rtk proxy cargo fmt --check
rtk proxy node --check web/owner.js
$env:POSTRAL_TEST_BROWSER = '1'
rtk proxy node --test --test-reporter=tap tests/loopback.cjs
```

Build, Rust format and JS syntax checks passed. [TAP output](loopback.tap) records **seven passing scenarios plus their parent test**, zero failures, zero skipped, 25654.0678 ms in total. The harness used disposable synthetic credentials and a temporary SQLite profile.

1. Missing and malformed tokens prevented startup before storage was created.
2. A concurrent server could not claim the same profile. The process ignored the supplied desktop database path. The health body was empty and the embedded web assets, license and notices loaded.
3. Missing or incorrect authorization, alternate origin or host, query strings, invalid media type, malformed or oversized JSON and an unsupported operation were denied. An authorized snapshot returned an empty fresh profile.
4. An Arabic draft appeared only under its brand. Stale revisions and a mismatched brand were rejected. Editing an approved revision returned the post to draft.
5. Rescheduling, cancellation and reopening succeeded. Scheduling a reopened draft required a new approval.
6. A pending job was scheduled two seconds ahead. The binary was terminated and restarted, ran without a connected client for 6.4 seconds and recorded a simulated completion. A second restart preserved that result with one simulated event in history.
7. The shared studio rejected an incorrect token, accepted the temporary owner token, changed to RTL, saved an Arabic draft visible through the API and locked and reopened successfully at 390 × 800. The test checked page requests for off-origin URLs and tokens in URLs or bodies, inspected browser storage and cookies, checked horizontal overflow and observed zero page errors.

The implementation author ran these tests. No independent release review, live provider publication, TLS deployment, full network capture, desktop-to-server migration, multi-user access tests, load or endurance tests, signed release packaging or non-Windows qualification is claimed. The browser credential is private to the page while it is open. Local OS account protection is required for the environment, browser and unencrypted database. See the [operator guide](../../docs/personal-server.md).


## Requalification

After text-counter and staged restore changes the server was rebuilt and tested again. One browser run found the saved excerpt and its preview at the same time. The regression now waits for the editor to close and verifies the exact queue excerpt. See loopback.tap for the final 8/8 result. Original build timings above are historical. The hashes in the table are for the final executable.
