#!/usr/bin/env bash
# Run in WSL Ubuntu, repository root. Creates a dedicated disposable build tree.
set -euo pipefail
umask 077
export CARGO_TARGET_DIR=${POSTRAL_LINUX_TARGET:-$(mktemp -d /tmp/postral-linux.XXXXXXXX)}
echo "Build tree $CARGO_TARGET_DIR"
export CARGO_BUILD_JOBS=2
export CARGO_NET_RETRY=2
export CARGO_HTTP_TIMEOUT=45
rustc -V
cargo -V
node -v
uname -sm
cargo test --locked --manifest-path native/Cargo.toml -j 2
cargo build --locked --manifest-path native/Cargo.toml -j 2 --bin postral
cargo build --locked --manifest-path server/Cargo.toml -j 2
mkdir -p evidence/P21
unset POSTRAL_TEST_BROWSER
node --test --test-reporter=tap server/tests/loopback.cjs > "$CARGO_TARGET_DIR/server.tap"
cat "$CARGO_TARGET_DIR/server.tap"
cp "$CARGO_TARGET_DIR/server.tap" evidence/P21/linux.tap
sha256sum "$CARGO_TARGET_DIR/debug/postral" "$CARGO_TARGET_DIR/debug/postral-personal"
if [[ -n "${POSTRAL_LINUX_STAGE:-}" ]]; then
  mkdir "$POSTRAL_LINUX_STAGE"
  cp "$CARGO_TARGET_DIR/debug/postral" "$CARGO_TARGET_DIR/debug/postral-personal" "$POSTRAL_LINUX_STAGE/"
fi
echo 'Linux engine and single-owner HTTP tests complete. No GUI or Linux browser qualification.'
