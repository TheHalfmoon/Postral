# Postral personal web studio

P12 adds a local web client for one owner on one machine. It runs the same Rust scheduling library as the native app and embeds the shared studio from `prototype/index.html`. X and Threads are rehearsal targets. The worker records simulated outcomes only. Closing the browser leaves the worker running while the server process and machine stay up.

The PostgreSQL reference deployment, desktop profile and personal server are independent. The bearer token grants access to **every brand in this personal profile**. Do not share it, forward this listener, expose it through a proxy or use it for team accounts. The server binds only to `127.0.0.1`. This edition supplies no TLS, account management, per-user roles, remote pairing or synchronization.

## Build and run on Windows

Use a local drive and an owner-only directory under your Windows profile. Keep this directory outside the repository and cloud sync. The executable embeds the studio, notices and license. It needs no runtime Node.js or Docker. Building requires Rust, Cargo, the MSVC toolchain and access to the locked crates, which were cached during qualification.

Run in PowerShell from the repository root. The example uses the development build directory from qualification.

```powershell
$env:CARGO_TARGET_DIR = Join-Path (Get-Location) '.postral-work/target'
rtk proxy cargo build --manifest-path server/Cargo.toml --locked -j 1
```

Generate a **random 32-byte secret encoded as 64 hexadecimal characters** with a trusted local password manager. Keep that value available for the browser. Enter it at the masked terminal prompt below. Never place a token in a URL, command line, source file or log.

```powershell
$env:POSTRAL_SERVER_HOME = Join-Path $env:LOCALAPPDATA 'PostralPersonal'
$env:POSTRAL_SERVER_PORT = '3737'
$secret = Read-Host 'Personal server token' -AsSecureString
try {
  $env:POSTRAL_SERVER_TOKEN = [System.Net.NetworkCredential]::new('', $secret).Password
  rtk proxy .postral-work/target/debug/postral-personal.exe
} finally {
  Remove-Item Env:POSTRAL_SERVER_TOKEN -ErrorAction SilentlyContinue
  $secret.Dispose()
}
```

1. Open the exact numeric loopback address printed at startup, normally [http://127.0.0.1:3737](http://127.0.0.1:3737). Port `0` requests an available port.
2. Enter the same token in the masked field. Decline browser password saving. Create a brand, draft and approve a revision, then choose a rehearsal time. The browser offers English, Arabic, Riyadh time and UTC.
3. Select **Lock** or reload to clear this page's access. Other open tabs keep their own access. Browser storage holds studio preferences such as language and the selected brand identifier. The client keeps the token in memory and passes it only in the Authorization header of same-origin commands.
4. Use Ctrl+C in the terminal to stop the server. Restart with a new secret to revoke the old one. Do not reuse the old token after a suspected disclosure.

## Data and recovery

The server requires an absolute `POSTRAL_SERVER_HOME`. It opens `personal.sqlite3` under that directory and holds an OS lock on `personal.lock`. It ignores `POSTRAL_DB`. Keep the database, WAL and credentials private. Database files are plain SQLite and the OS account is the storage boundary. Local administrators and other processes with access to this account or its environment are trusted.

The worker checks for due jobs on startup and about every three seconds. Each tick handles up to 64 due attempts. The shared scheduler marks jobs over 15 minutes late as missed and treats expired claims as uncertain. Review the audit history before rescheduling. Closing a tab or locking it does not cancel a saved schedule.

For backup or recovery, stop the server and use the native CLI with explicit absolute paths. Choose a new backup filename and a separate fresh restore directory. `postral --db FILE backup NEW` uses SQLite backup. `postral restore BACKUP NEW` fences restored scheduled and claimed work as uncertain. Run `postral --db NEW verify` and inspect the results before pointing `POSTRAL_SERVER_HOME` to the fresh directory containing the restored `personal.sqlite3`. Retain the original directory untouched for rollback. Never run another worker against this profile. The web API accepts no file paths or restore commands.

## Local HTTP interface

| Route | Contract |
| --- | --- |
| `GET /health` | Empty 200 after a successful worker tick. Empty 503 before startup completes, after a tick error or after 12 seconds without a fresh success. |
| `GET /` | Public sign-in shell on the loopback origin. Assets are bundled into the executable. |
| `GET /license`, `GET /notices` | Project license and shared studio notices. |
| `POST /api/command` | Exact `Content-Type: application/json` and `Authorization: Bearer <owner-token>`. The entire request body is one native command, up to 64 KiB. Success returns its JSON result. |

Use the printed authority as Host. Requests with query strings or foreign origins are denied. Non-browser clients may omit Origin. Browser callers must use the same origin. The server sends no CORS grants or cookies. It disables response caching and embedding.

The API allows `snapshot`, `brand`, `draft`, `edit`, `approve`, `schedule`, `reschedule`, `cancel`, `reopen` and `history`. For example, `{"op":"snapshot"}` returns all owner brands and posts. Add `brand` to scope a snapshot. Pass the current `rev`, `id` and `brand` for changes to existing posts. Schedule times use Unix seconds. A stale revision or invalid transition returns 409. Refresh before deciding whether to retry. The server bounds queued requests to 16 and signals saturation or busy storage with 503.

## Reproduce the integration tests

Use Node.js with its built-in test runner. Set `POSTRAL_TEST_BROWSER=1` for the browser case, which uses the repository's Playwright dependency and an installed Edge browser. Set `POSTRAL_PLAYWRIGHT` to an alternate local Playwright package path if required. Run from the repository root after building with the same `CARGO_TARGET_DIR`.

```powershell
$env:POSTRAL_TEST_BROWSER = '1'
rtk proxy node --test --test-reporter=tap server/tests/loopback.cjs
```

The test runner generates temporary synthetic tokens and a disposable profile, launches the actual executable on an ephemeral loopback port, and stops its children on completion. See [qualification notes](../evidence/P12/personal-server.md) and [recorded TAP output](../evidence/P12/loopback.tap).
