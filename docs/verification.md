# Verification and recovery guide

Use a new private directory per run. Keep original evidence and archives for comparison. Run commands from the repository root. The handoff captures a development environment, not an immutable machine image. Build dates, NSIS output and dependency tooling can change hashes. Repeat checks on any rebuilt payload before relying on it.

## Inputs

- The history bundle carries main and postral-plan-public-v1. The parent of the planning tag preserves the exact v2.31.0 tree. The source ZIP carries files from the final commit without Git internals. Use a clone of the bundle for any Git-based tests.
- Restore the frozen dependencies in README.md. The active Windows build uses MSVC, WebView2 and Edge, Rust 1.100.0, Python 3.14, psutil, PyYAML, Node 22.24.0, pnpm 10.6.1, Playwright 1.58.2, ImageMagick 7 and Ubuntu WSL2. Use a fresh D:/Postral-work tree for a new run. Existing builds depend on that location.
- Install prototype/package-lock.json as described in prototype/README.md. For this layout place the prototype package files under D:/Postral-work/ui and run npm ci there. Install Playwright 1.58.2 under D:/Postral-work and use its Chromium build for the extension test. Refer to extensions/local-draft/README.md. The UI bundle and the Windows installer are independent builds.
- Supply a reviewed ffmpeg and ffprobe pair on the build PATH for media checks. Neither executable is redistributed. Use only temporary fixtures. See docs/local-api.md. The model test uses a local stand-in. No inference service or social account is needed.
- The Ubuntu scripts need PostgreSQL tools and a Linux C compiler. Use docs/migration-and-operations.md to create a fresh schema.sql with Prisma. The installer check uses 7-Zip 26.00 for Linux extracted from the Ubuntu package under D:/Postral-work/installer-tools/extract. Use the actual extracted binary under usr/lib/7zip. Do not use an unrelated installation folder.

## Rerun in order

1. Build the Windows binaries as in README.md. Capture the full successful cargo test output in evidence/P06/tests.txt. A test build is separate from the CLI release build. Rebuild Postral-Draft.zip and verify its checksum against the popup review. Keep the previous evidence if hashes change until the new review is complete.
2. Run the commands below. The detached baseline and its intake records are immutable inputs. The frontend build is resource intensive. Review the host's free working memory before starting. The runner records each actual process result. Read the JSON exit fields, since a summary wrapper can succeed after a failed subcommand.
3. For the Linux part follow docs/linux.md. Capture the shell's combined output inside WSL in evidence/P21/linux.txt and set POSTRAL_LINUX_STAGE to a fresh /mnt/d/Postral-work/linux path. The Windows runner expects the Ubuntu distribution name Ubuntu. It creates a fresh PostgreSQL export and checks that a second run refuses to overwrite it.
4. For desktop timings run the optional measurement command against the executable extracted from the newly generated package. It repeats the WebView test in a different isolated profile, records 20 idle samples and measures 50 IPC calls. It does not simulate a cold boot. Run the HTTP and Arabic calendar benchmark on the single-owner executable. Both endpoints use disposable test profiles.
5. Reconcile the hashes, inspect fresh results and regenerate the dashboard. Commit and push the privacy-reviewed test record to the official repository before reproducing the handoff from a clean main checkout. This script refuses a nonempty output directory. It compares every source file to its Git blob, reads both binary archives, runs an extracted Windows CLI backup and restore, and verifies a fresh bare clone of the bundle. The standalone dashboard points to the local repository. The source copy uses relative links.

```powershell
$env:CARGO_TARGET_DIR='D:\Postral-work\target'
rtk proxy python tools/baseline.py --postral jest sdk backend orchestrator commands
rtk proxy python tools/build-web.py
rtk proxy node tools/reference-preview.cjs
rtk proxy python -B tools/artifact-identity.py
rtk proxy node tools/providers.mjs
rtk proxy node tools/provider-limits.cjs
rtk proxy python -X utf8 tools/qualify.py identity pg client desktop server web bench soak
$unpacked = (Get-Content -Raw D:/Postral-work/last-unpack.txt).Trim()
rtk proxy node tools/desktop-check.cjs "D:/Postral-work/$unpacked/postral-desktop.exe" --measure
rtk proxy node tools/web-latency.cjs D:/Postral-work/target/debug/postral-personal.exe
rtk proxy python tools/reconcile.py D:/Postral-work
rtk proxy python tools/sbom.py
rtk proxy python tools/milestones.py
rtk proxy python tools/check_start.py
rtk proxy python tools/dashboard.py
rtk proxy python tools/github-report.py
rtk proxy python tools/github-report.py --check
rtk proxy node tools/check-dashboard.cjs
```

Keep the resulting source regression log in evidence/P05/reference.txt. tools/milestones.py is specific to this qualification set and checks its expected fixtures. Update the checks only after reviewing any new build or changed evidence. The register separates scoped progress, primary-source custody and installed behavior. The list of dependencies includes unavailable work. A partial prerequisite permits an isolated experiment only. It does not authorize migration or production.

## Remaining qualifications

The historical probes in docs/master-plan-v1/experiments.md describe conditions at intake. See docs/founder-report.md and evidence/P20 for the later measurements. The reference preview test uses a local synthetic API. For the full reference, start with an isolated PostgreSQL, Redis and Temporal deployment and an explicit private configuration. Capture first-run network destinations, local sign-in, organization creation, draft and calendar behavior. Keep that stack fenced from real external publication. Capture user-visible and storage parity before retiring any TypeScript behavior.

The browser suite covers a small profile. The database load suite directly inserts synthetic fixtures. Neither certifies a 110,001-row real-world UI. No system sleep, long endurance, unauthorized account use, public deployment or payment was part of this test. No signing, clean-host or human translation approval is implied.
