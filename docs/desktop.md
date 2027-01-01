# Postral Studio for Windows and macOS

## Testing an upgrade between engineering builds

Use the optional `previous` input in [engineering](../.github/workflows/engineering.yml) for Windows or [clean macOS installation](../.github/workflows/macos-clean.yml) for each Mac architecture. Supply the run number of a successful main engineering build with an unexpired matching kit from an earlier commit. The Mac workflow also takes the new kit's run number in `build`. An empty `previous` tests reinstalling the same kit. The drivers reject a version downgrade. A change of revision can still use the same version number.

On a disposable host, the drivers check each archive against its revision, platform and manifest. The first installed app creates a workspace. Its companion CLI saves a bilingual draft. The current installer runs in place on Windows, while macOS replaces the app bundle in the temporary home. The new app opens the existing profile before the CLI compares the complete workspace snapshot. The installed worker then simulates a scheduled post in the background. The driver force-stops only that app after the commit, reopens it, compares the snapshot again and checks integrity and data retention after removal.

These checks cover local data only. Studio has no SaaS login or remote workspace connection. The desktop forced stop occurs after commit. The [RC4 recovery records](../evidence/P21/rc4-recovery.json) also exercise interrupted writes with the packaged CLI on Windows x64, Intel Mac and Apple Silicon. The clean driver refuses a damaged archive and checks that the installed binary and user database are unchanged. A fresh disposable database uses test triggers to hold a migration and a bulk transaction open while pages spill. The driver terminates the CLI, inspects uncommitted WAL frames, compares the exact schema and rows, then retries. This leaves interruption during a GUI write untested.

## macOS engineering bundle

The hosted build includes a nested `Postral.app.zip` with a local ad hoc signature, the AGPL text and studio notices. This is a test artifact without a Developer ID or notarization. The default local database is `~/Library/Application Support/Postral/postral.db`. An absolute `POSTRAL_DB` still overrides it. Removing the app leaves the database in place.

The [hosted rehearsal](../tools/macos-lifecycle.py) uses a temporary home, installs the archive into its Applications folder and starts the bundled executable. The debug-only `--verify-studio` switch exits after the embedded page requests the workspace snapshot. It checks an empty workspace, a CLI-created brand, a restart, replacement by the same revision and database integrity after removing the installed app. This does not exercise Finder, Gatekeeper, a prior release upgrade, an interactive publishing action or a production certificate.

### Independent installation evidence

The [retained build](https://github.com/TheHalfmoon/Postral/commit/62f2a83585e42bb00da4331bf72149e9fafe90f0) passed the [Apple Silicon build](https://github.com/TheHalfmoon/Postral/actions/runs/53153374491) and [Intel, Windows and Linux workflow](https://github.com/TheHalfmoon/Postral/actions/runs/53153441440). The [artifact and job record](../evidence/P11/desktop-hosts.json) lists revision, digests, tested hosts and remaining limits. GitHub retains test binaries for one day.

While a kit is available, dispatch [Postral clean macOS installation](../.github/workflows/macos-clean.yml) on main with the successful engineering run number and matching platform. The [driver](../tools/macos-clean.py) has no source build. It checks every kit hash, installs the app in a fresh home, verifies the signature and CPU architecture, opens a new profile, writes a bilingual brand with the packaged CLI, restarts and removes the app. A final read compares the entire workspace and verifies SQLite integrity. The debug app exits on the native snapshot request. This confirms IPC. Rendered appearance needs separate review.

The [Apple Silicon clean installation](https://github.com/TheHalfmoon/Postral/actions/runs/53154208616/job/164605582401), [Intel clean installation](https://github.com/TheHalfmoon/Postral/actions/runs/53154569679) and [fresh Windows install](https://github.com/TheHalfmoon/Postral/actions/runs/53153441440/job/164600423833) support the scoped P11 credits. Review found that the earlier CLI default could create an independent database. Both executables now share profile selection, reuse an existing CLI workspace and reject conflicting defaults. Set POSTRAL_DB explicitly to select a profile.

## Windows

**P11 · Engineering build · Local simulation only**

The x64 desktop application embeds the bilingual studio page, Rust scheduling engine and SQLite. It uses the Microsoft Edge WebView2 Runtime installed on Windows. Node, Docker, PostgreSQL, Redis and cloud accounts are unnecessary to run this build. There is no publishing connection. Use synthetic data only.

## Run a rehearsal

Start `postral-desktop.exe`. The first screen creates a local brand. Change language or theme in the header. Compose and save a draft, review the selected channel, approve it and select a time in UTC or Riyadh. The result is a simulated run. This edition uses one workspace per database. Brand filtering is not a multi-user access control boundary.

Closing the window keeps the app running by default. Click the tray icon to reopen. Right-click it to choose **Show Postral**, **Keep running on close** or **Quit Postral**. The checkbox applies for this session. Launch with `--background` to start hidden or `--exit-on-close` to close the app along with the window. No automatic login startup is configured. Quit all instances before servicing the installation.

A local worker checks for due work at launch and about every three seconds. A failed tick changes the tray tooltip and the worker retries. A suspended, powered-off or exited host cannot process work. On recovery, the engine marks jobs over 15 minutes late as missed and treats expired claims as uncertain. The app cannot guarantee delivery. Multiple hosts per schedule are unsupported.

## Data and recovery

The default database is `%LOCALAPPDATA%\Postral\postral.db`. WebView2 keeps language, theme and other preferences in `WebView2` beside the database. Set `POSTRAL_DB` to an absolute path in a separate writable directory for testing. The browser prototype has separate content storage. These files are unencrypted. The desktop bridge accepts only snapshot, brand, draft, edit, approve, schedule and cancel requests. It grants no filesystem or shell plugins. Navigation is limited to the bundled document and new windows are refused.

Use the companion `postral.exe` CLI from its build directory to check and back up the workspace. Choose new destinations in a protected local folder. Neither command below overwrites an existing backup or restored file. Restored schedules and claims require review.

```powershell
rtk proxy .\postral.exe --db "$env:LOCALAPPDATA\Postral\postral.db" verify
rtk proxy .\postral.exe --db "$env:LOCALAPPDATA\Postral\postral.db" backup ".\\studio-backup.db"
rtk proxy .\postral.exe restore ".\\studio-backup.db" ".\\restored.db"
```

Quit Postral, then set `POSTRAL_DB` to the restored path for a separate inspection. Do not copy a live SQLite file by itself. Recent changes may be in its write-ahead log. The installer is designed to retain user content and WebView2 preferences on uninstall.

Use a local NTFS volume that supports hard links. The CLI stages each backup or restore beside its destination, verifies it and closes SQLite before making it visible under the chosen name. Restore holds pending work before that last step. An interrupted command may leave a private `.postral-*.tmp` file. Treat it as sensitive and never use it as a running profile. Retry with a fresh name. A backup preserves the original state, so always use the restore command before opening it.

## Rebuild and check

Use a Windows x64 Rust MSVC toolchain, Visual Studio C++ Build Tools and the Windows SDK. The committed page is sufficient for a native build. To change the UI, first follow `prototype/README.md` and repeat its browser tests. The desktop feature copies `prototype/index.html` into `native/ui/index.html` in `build.rs` before Tauri compiles the assets. The icons are derived from `prototype/icon.svg`.

Run from the repository root. These commands reproduce the engineering profile. The first Cargo run needs the locked crates in cache or registry access.

```powershell
$env:CARGO_TARGET_DIR = Join-Path (Get-Location) '.postral-work/target'
rtk cargo build --locked --manifest-path native/Cargo.toml --features desktop --bin postral-desktop
rtk proxy node tools/desktop-check.cjs
rtk proxy node tools/desktop-package.cjs
```

Both Node scripts accept an explicit executable path as their first argument. The defaults use `.postral-work/target/debug/postral-desktop.exe`. Set `POSTRAL_PACKAGE_DIR` to change the scratch and package directory from `.postral-work/desktop`. The QA script needs Python 3 on PATH and Playwright in the same scratch layout as the prototype tests. It starts its own hidden WebView2 host with a temporary loopback debugging endpoint and a new database. This endpoint is only enabled in the test subprocess. No installed browser profile is used. The script leaves synthetic test directories in scratch for inspection.

Packaging uses NSIS 3.11 from the Tauri binary releases distribution. On first use the script downloads the compiler archive over HTTPS, verifies its pinned SHA-256 and extracts it in scratch. The installer recipe is `tools/desktop.nsi`. It checks for WebView2, targets `%LOCALAPPDATA%\Programs\Postral Studio`, adds a current-user Start menu shortcut and registers an uninstaller. Setup includes the application, AGPL text and studio dependency notices. The CLI is separate. There is no bundled runtime download or login item.

## Qualification

The engineering build now targets `Postral-0.1.1-x64-setup.exe`. The historical installer evidence below covers `Postral-0.1.0-x64-setup.exe`. `evidence/P11/package.json` records hashes of the package, portable binary and staged page. `evidence/P11/webview.json` identifies the tested binary and observed checks. Compare the executable hashes after every rebuild. Timing includes startup, the CDP connection and selector discovery in a hidden debug build. These samples do not establish release-profile launch time or memory performance.

The [hosted Windows Server 2025 check](https://github.com/TheHalfmoon/Postral/actions/runs/53084114962) ran [the installer lifecycle](../tools/windows-lifecycle.ps1) on a disposable x64 profile. It installed a 0.0.0 test package, created a native SQLite profile, upgraded to the current package and removed it. Both packages used the same debug binary. The check verified installed file hashes, current-user registration and shortcut target at each version. It verified their removal and the retained database digest and integrity. No setup ran on a developer PC.

The [build-runner lifecycle](https://github.com/TheHalfmoon/Postral/actions/runs/53143690623) launched the installed application with a disposable profile, verified a child WebView2 process, closed the hidden window and scheduled a synthetic Arabic draft via the native CLI. The desktop worker simulated it in the background. After a forced stop, the installed app reopened the same profile, preserved the post and exited normally on close. Removal retained the separate default profile and draft. The development runner also contained Node and build tools.

[First UI attempt](https://github.com/TheHalfmoon/Postral/actions/runs/53141943846) and [explicit loopback check](https://github.com/TheHalfmoon/Postral/actions/runs/53142821402) failed because no debugging endpoint was observable. The process check is separate. Rendered UI and tray interaction on this host remain unverified. No browser policy was changed.

### Independent installation

[Windows Server 2025 x64 run](https://github.com/TheHalfmoon/Postral/actions/runs/53145445630) · [Independent job](https://github.com/TheHalfmoon/Postral/actions/runs/53145445630/job/164573956012) · [Driver](../tools/windows-clean.py)

A second hosted machine checked out only the test driver. It downloaded the kit from the build job, verified the revision and every file against the manifest, checked for prior installation and user data, and installed in the current user profile. The [first attempt](https://github.com/TheHalfmoon/Postral/actions/runs/53144808980) found Docker on the Windows system search path and stopped before installation. The successful test used an empty directory for the child process search path and an unused Docker pipe. The VM itself still had development tooling installed.

The desktop created its default database and a WebView2 child. The CLI wrote Arabic content and scheduled a synthetic job. The installed background worker processed it. The test observed two normal exits, identical application state after restart, removal of the installed directory, shortcut and uninstall entry, and database integrity and content after removal. The unsigned installer SHA-256 was `124617d7432bf43a702f6d42c1c54a36c349ba60d8006cbb29e7b12a3570301d` from source `ade08baa7182132f1e83da432d18be4bf5b670f7`. The artifact expires after one day.

This covers the clean-host sequence for PR-UX-2105 and PR-UX-2123 on this package only. The separate operating system and release gates remain open. PR-UX-2124 and PR-UX-2125 still need a machine without preinstalled tooling.

### Version upgrade and restore

The [Windows x64](https://github.com/TheHalfmoon/Postral/actions/runs/53161846887/job/164626385014) and [Intel Mac](https://github.com/TheHalfmoon/Postral/actions/runs/53162987639/job/164627558232) checks replaced revision `62f2a835` with `720ead9d`. Both packages were 0.1.0. Those runs demonstrate retention across revisions only.

For 0.1.1 the second-host drivers require a strictly older package version when a prior kit is supplied. Without a prior kit the check counts as a reinstall only. The first kit's CLI backs up the bilingual draft. The incoming CLI restores it to a separate database, verifies SQLite integrity and compares the restored snapshot with the original. The desktop continues with the original profile for restart, scheduling and removal checks. These are engineering tests. A passing run for each target is required before claiming version upgrade and restore coverage.

Before release, test a real previous release and database, missing-runtime behavior, offline installation, launch, restart and tray controls in a clean Windows client guest. Still open are code signing, release-profile performance and memory, assisted accessibility review, native notifications, login startup integration, media picker and preview, desktop backup and restore controls, update delivery and macOS/Linux qualification. No public distribution or provider acceptance is implied.

### RC1 engineering qualification

[Build and recovery observations](../evidence/P21/upgrade.json) compare the [0.1.0 kit](https://github.com/TheHalfmoon/Postral/commit/720ead9d7a7b082771b1673a3d4623493dfb2f14) and [0.1.1 kit](https://github.com/TheHalfmoon/Postral/commit/b09bcc8a412b8af0d9a08860b450b9f25c738473).

| Platform | Clean-host evidence | Installed form |
| --- | --- | --- |
| Windows x64 | [Windows Server 2025](https://github.com/TheHalfmoon/Postral/actions/runs/53165202312/job/164637259314) | Per-user installer, WebView2, registration and uninstaller |
| macOS Apple Silicon | [arm64](https://github.com/TheHalfmoon/Postral/actions/runs/53165562754/job/164635677092) | Application bundle and system WebKit |
| macOS Intel | [x86_64](https://github.com/TheHalfmoon/Postral/actions/runs/53166491907/job/164638612508) | Application bundle and system WebKit |

Each second host verified both kit manifests and member hashes. The earlier CLI backed up a bilingual draft. The new CLI restored a separate SQLite file, verified integrity and compared the complete draft snapshot. The application used the original profile across replacement, a local background simulation, forced termination after commit and restart. Removing the installed application preserved the workspace. Mac runs use the debug snapshot handler. Independent review limited acceptance to these engineering operations.

CG23 covers installation, upgrade and removal on Windows and macOS. PR-REL-3410 through PR-REL-3414 cover architecture-level package tests. PR-UX-2117 covers the packaged CLI path. The order remains partial because corrupt-upgrade rollback is untested. The Windows host is not Windows 11. The test restricts the runtime search path but does not establish a host free of preinstalled development tools. Interrupting an in-flight write, graphical recovery, remote identity, workspace linkage, signing and public distribution remain open.
