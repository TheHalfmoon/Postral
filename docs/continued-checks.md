# Repeat the continuation checks

The [manual engineering workflow](../.github/workflows/engineering.yml) accepts only the public official repository on main. Each run records a commit and a result per operating system. Green tests on a developer machine do not change those results. The workflow keeps unsigned test packages for one day. It has no deployment step or provider credentials.

Use a full clone with the public planning tag and its parent. Preserve LF bytes for the imported tree. From the repository root, run `python -B tools/check_start.py`, `python -B tools/identity_test.py -v` and `python -B tools/github-report.py --check`. The acceptance trace also uses the founder-reviewed commit 03ef5998. Retain that history.

The separate Ubuntu drafts job installs the frozen application dependencies without lifecycle scripts, generates Prisma, runs the backend type check and compares PostgreSQL results. Local type checking stopped for disk pressure. The hosted job must finish on the same revision before reporting that check as passed. The paired database test did finish locally.

## Small Linux runner

The following steps require a clean checkout with no root dependency directory, Rust stable, Node 22.18 or later, Python 3.10 or later, SQLite 3.38 or later, libpng and zlib development headers, and the WebP 7 runtime. Use the existing dependency directory instead of making the link if the full application workspace is already installed. The pinned comparison uses TypeScript 5.5.4 and twitter-text 3.1.0.

```bash
set -eu
export CARGO_TARGET_DIR="$PWD/target"
export POSTRAL_EXE="$CARGO_TARGET_DIR/debug/postral"
export CARGO_INCREMENTAL=0
export CARGO_PROFILE_DEV_DEBUG=0
test ! -e node_modules
npm ci --prefix tools/ci-deps --no-fund --no-audit --ignore-scripts
ln -s tools/ci-deps/node_modules node_modules
node tools/compare-reference.cjs --check
cargo test --locked --manifest-path native/Cargo.toml
cargo build --locked --manifest-path native/Cargo.toml --bin postral
for client in local-sdk provider-delivery; do
    node node_modules/typescript/bin/tsc --noEmit -p packages/"$client"
    node --experimental-strip-types --test packages/"$client"/checks.ts
done
bash native/media/check.sh
python3 -B tools/reliability.py "$POSTRAL_EXE"
python3 -B tools/interruption.py "$POSTRAL_EXE"
```

Load and interruption runs replace their own local JSON results. Check the scope, environment and assertions before retaining a new record. The paired [PostgreSQL exercise](pg-roundtrip.md) needs full application dependencies and a disposable cluster. Keep it separate from this small runner.

## Windows desktop

After building the desktop app, use a new scratch directory for `POSTRAL_PACKAGE_DIR`. Set `POSTRAL_QA_REPORT=continuation` before running `node tools/desktop-check.cjs` and `node tools/desktop-package.cjs`. This preserves the earlier performance records. Run `python -B tools/check-extraction.py path/to/installer.exe --record` against the resulting package, with 7-Zip on PATH. Repeat without `--record` to verify the stored hashes. The check covers the installer, executable, license and notices. Clean installation, upgrade and removal remain separate.
