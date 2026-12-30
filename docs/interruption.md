# Interrupting a live SQLite writer

Two Windows Rust CLI subprocesses were forcibly terminated during separate write transactions. Both recovered the exact prior SQL state. The [recorded run](../evidence/P20/interruption.json) took **37.459 seconds** including startup and retries. The report identifies the debug executable by SHA-256.

| Case | Observed before recovery | Result after reopening and retrying |
| --- | --- | --- |
| PR-PERF-3315 · migration | 276 complete write-ahead log frames, zero commit frames | Recovered v1 with all 121 posts, revisions and audit entries. Retrying `snapshot` applied v2, linked 120 historical attempts and preserved the future schedule. |
| PR-PERF-3309 · database write | 240 complete write-ahead log frames, zero commit frames | Recovered v2 with no partial batch. Retrying the same 120 drafts produced exactly 241 posts, 241 revisions and 241 audit entries. A fresh tick completed zero jobs. |

## Reproduce

From the repository root, supply an existing v2 owner CLI to [the harness](../tools/interruption.py). For example, run

```powershell
python -X utf8 tools/interruption.py .postral-work/target/debug/postral.exe
```

The harness creates a disposable WAL database under `.postral-work` from [001.sql](../native/migrations/001.sql). It seeds one synthetic brand, 120 historical simulation rows and a future schedule. The Rust CLI runs its embedded [002.sql](../native/migrations/002.sql) on writable open and executes a separate `bulk` request through its owner JSON API.

Two extra triggers exist only inside the temporary fixture. They run during the audit backfill for `old119` and insertion of draft `new119`. Each writes a 4 MiB scratch blob and performs a bounded calculation to allow SQLite to spill dirty pages before commit. On normal completion the trigger deletes the blob. Both retries keep these triggers installed. The source migrations and executable stay unchanged.

The harness requires an initially empty or absent WAL. It stops the writer after observing at least two complete frames and checks the terminated child, frame page numbers, matching WAL salts and absence of any commit marker. An early exit, a commit, or no spill within 30 seconds fails the run. The precise frame count varies with scheduling. CLI `verify` must succeed on restart. The application ID, user version, SQLite schema and every table row must match their pre-interruption values before retry. The report is replaced only after both cases pass and the temporary directory is removed.

These checks cover abrupt process termination on a local WAL database at two precommit points. They do not exercise power loss, disk failure, suspension, a torn commit, remote providers or prolonged operation. The synthetic historical rows do not represent actual deliveries.
