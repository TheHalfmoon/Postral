# Reproducing the public development record

[TheHalfmoon/Postral](https://github.com/TheHalfmoon/Postral) on `main` is the sole development repository. Contributions, decisions, review findings and evidence go there. The [planning checkpoint](https://github.com/TheHalfmoon/Postral/tree/postral-plan-public-v1) precedes implementation. The [review record](master-plan-v1/goldfish_review_report.md) explains the scope that was admitted. These are internal engineering reviews.

## Source provenance

The first public commit imports every tracked file at gitroomhq/postiz-app v2.31.0. Its tree ID is `6f77abbb596cc4581063bd4926987b94f358d8b0`, identical to upstream commit `fac8de3eda2c79babfba1e962f0e4730479120e7`. Upstream history can be recovered at that tag. It is outside the development branch. The planning commit moved inherited GitHub configuration and automation into [an inactive archive](../reference/automation). The Postral identity tests compare the archived objects byte for byte with the import.

The founder subsequently authorized publication of Postral development work. The public history preserves the order and parents of the Postral changes. The [revision map](public-history.json) connects identifiers from test logs with their public equivalents. Personal names, local account paths, private candidate repositories, their file inventories and their revisions are excluded. The optional integration mapping uses a synthetic catalog. No internal repository or licensed service is needed to run it.

## Reproduce the checks

Use a full clone with tags, Git, Node 22 or later and Python 3.11 or later. Run in a fresh folder. The source ZIP can be inspected without Git. The tests below require Git objects.

```sh
git clone --config core.autocrlf=false https://github.com/TheHalfmoon/Postral.git
cd Postral
git fsck --full
git rev-parse 'postral-plan-public-v1~1^{tree}'
python -B tools/tree.py
python -B tools/check_start.py
python -B tools/identity_test.py -v
node tools/providers.mjs
node tools/providers.contracts.mjs
python -B tools/github-report.py --check
git status --short
```

The fresh GitHub clone at [fd4ab3f6](https://github.com/TheHalfmoon/Postral/commit/fd4ab3f69c8917ad309668109c8108d55530d97d) passed Git object verification, the 1,115-file inventory, planning checks, seven identity tests and the provider and synthetic contract checks. The browser suite opened 36 dashboard views and checked 400 local links. It reported no issues. The working tree remained clean. The Markdown progress page and its check were added later.

A separate local Windows process built the native CLI and server with Cargo offline from the clean public clone. It passed all 15 Rust cases and eight loopback checks including the Edge test. The [run record](../evidence/P24/fresh-windows.json) includes the commit, tool versions and timings. The portable core ZIP at d7642c66 passed digest and extracted CLI recovery checks. A second invocation refused to overwrite the existing archive.

The [Windows desktop kit record](../evidence/P24/portable-desktop.json) comes from 473bfa79 with the local Cargo build cache. The executable matched the SHA-256 from the WebView2 rehearsal. The CLI and server used a debug profile. All member digests and the extracted CLI recovery check passed. The installation and performance limits in the [engineering report](founder-report.md) still apply.

The [first hosted build request](https://github.com/TheHalfmoon/Postral/actions/runs/52836253292) targets fd4ab3f6. On 30 December 2026 at 20:57 UTC, GitHub reported Windows, Ubuntu and macOS queued with no runner assigned. No hosted result was counted. GitHub reported [a separate incident affecting self-hosted and larger runners](https://www.githubstatus.com/incidents/7tc25rmr251l). Its relevance to these standard jobs is unknown.

## Engineering packages

The [rehearsal manifest](../evidence/P24/rehearsal-manifest.json) and [SHA-256 list](../evidence/P24/rehearsal-sha256.txt) describe the packaging test at [aa6555de](https://github.com/TheHalfmoon/Postral/commit/aa6555def65b92db14a0011e86a220410581ef1f). The packaging tool used the clean public checkout and locally compiled engineering binaries. It compared all 1,348 archived source files with committed objects, checked the executable digests, extracted the Windows CLI and tested creating a brand, taking a snapshot, backing up, restoring and verifying the restored profile. The Linux archive matched its executable digests. The Git bundle cloned and passed its connectivity check. The second verifier checked all eleven digests and opened the dashboard.

Rebuild with the [verification guide](verification.md) and the [packaging script](../tools/handoff.py). These records describe that particular run. Timestamps, build paths and the source revision can change hashes. The machine-specific unsigned executables contain build paths and are excluded from public distribution. The matching sources, installer definitions, offline UI, checks and package recipes are tracked. No signed release, public package, provider login or hosted Postral service was created.

## Maintaining this record

Check staged changes and all newly reachable commits for private information before pushing. Keep machine profiles, credentials, private service catalogs, unredacted error reports and executable caches outside the repository. Push only the intended branch and reviewed tags. The inherited translation lock is preserved byte for byte. During the initial import all 25 redacted scanner alerts came from 32-character translation checksums in that file. Investigate new alerts individually.
