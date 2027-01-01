# Restore the public Postral source

The [source recovery workflow](../.github/workflows/source-recovery.yml) uses two clean GitHub-hosted Linux jobs. The first packages the main branch and the public planning tag for comparison. The second downloads the bundle, rejects a truncated copy, verifies the digest, restores an isolated repository and removes its temporary origin. It compares the exact commit, source tree and original reference tree, checks the Git object database and runs the identity, registry, health, paired TypeScript and Rust tests.

Use this for public source recovery. The archive excludes user workspaces, unpublished branches, account grants, databases, installed dependencies and release binaries. Follow the [Cloud recovery procedure](commercial/operations.md) for private service data. See [the desktop kit record](../evidence/P11/desktop-hosts.json) for the individual binary digests.

## Recorded rehearsal

The [first restore](https://github.com/TheHalfmoon/Postral/actions/runs/53155065477) verified the source and tests, then detected a tracked change. The register generator inherited the host line separator. The [fix](https://github.com/TheHalfmoon/Postral/commit/e33092dde75ae6e34cb03605f419237ef89ec44a) preserves the committed CRLF format. The [second restore](https://github.com/TheHalfmoon/Postral/actions/runs/53155290154/job/164603485524) rejected the truncated archive, checked the full object graph, regenerated milestones and the register, passed acceptance checks and confirmed that no tracked bytes changed.

| Item | Recorded value |
| --- | --- |
| Source commit | `e33092dde75ae6e34cb03605f419237ef89ec44a` |
| Git tree | `7725f989bc26cb546c005f9fa4b10e085a5b6c21` |
| Bundle SHA-256 | `4e539653b9b482659d0c8e1ab459d9cb63ae81e141e606a0d1b567d6aba1c2d5` |

The digest identifies the specific bundle used in that run. Git can repack identical objects into a different byte stream. For a fresh clone of the recorded commit, compare the commit and tree IDs.

## Repeat on free hosted runners

From the official public repository, open Actions, choose Postral source recovery and run it on main. Alternatively run this command from an authenticated terminal.

```sh
gh workflow run source-recovery.yml --repo TheHalfmoon/Postral --ref main
```

Wait for both jobs. Record the source commit, tree, bundle SHA-256 and run URL from the restore step. GitHub expires the artifact after a day. A new run targets current main. Do not substitute a newer revision when checking an earlier package.

## Recover a pinned revision after the archive expires

Use a fresh empty directory on a disposable host with Git installed. Replace the placeholder with the full commit ID from the chosen evidence record. The example fetches Git history without checking out unrelated revisions.

```sh
set -eu
revision=REPLACE_WITH_FULL_COMMIT_ID
git clone --no-checkout --single-branch --branch main https://github.com/TheHalfmoon/Postral.git recovered
cd recovered
git merge-base --is-ancestor "$revision" origin/main
git switch --detach "$revision"
test "$(git rev-parse HEAD)" = "$revision"
test "$(git rev-parse postral-plan-public-v1~1^{tree})" = 6f77abbb596cc4581063bd4926987b94f358d8b0
git fsck --full --no-dangling
python3 -B tools/check_start.py
python3 -B tools/identity_test.py -v
python3 -B tools/github-report.py --check
python3 -B commercial/matrix.py --check
python3 -B commercial/report.py --check
```

The codec check in newer workflow revisions uses an Ubuntu runner with package-verified FFmpeg executables and synthetic input. It does not include these executables in the bundle. The workflow contains the pinned Node version, comparison dependencies and locked Rust commands for the tested revision. If any digest, gate, tag or revision is missing, stop and preserve the original. A passing source check grants no distribution rights. P25 still requires a release archive with qualified package hashes, notices, a software bill of materials and independent acceptance of every release gate.
