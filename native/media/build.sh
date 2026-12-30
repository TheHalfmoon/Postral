#!/usr/bin/env bash
# Linux, from any location. No Cargo downloads or workspace modifications.
set -euo pipefail
umask 077
here=$(cd -- "$(dirname -- "$0")" && pwd)
out="${1:?pass a fresh output executable path}"
if ! command -v rustc >/dev/null && [[ -f "$HOME/.cargo/env" ]]; then
    source "$HOME/.cargo/env"
fi
work=$(mktemp -d)
trap 'rm -f -- "$work/bridge.o" "$work/postral-image"; rmdir -- "$work"' EXIT
cc -std=c11 -O2 -Wall -Wextra -Werror -fstack-protector-strong -D_FORTIFY_SOURCE=2 \
   $(pkg-config --cflags libpng zlib) -c "$here/bridge.c" -o "$work/bridge.o"
rustc --edition=2024 -D warnings -C opt-level=2 -C overflow-checks=yes -C strip=symbols \
  -C link-arg="$work/bridge.o" -C link-arg=-lpng16 -C link-arg=-lz \
  -C link-arg=-l:libwebp.so.7 "$here/main.rs" -o "$work/postral-image"
# Never replace an existing binary.
python3 - "$work/postral-image" "$out" <<'PY'
import os, shutil, sys
with open(sys.argv[1], "rb") as source, open(sys.argv[2], "xb") as target:
    shutil.copyfileobj(source, target)
    target.flush()
    os.fchmod(target.fileno(), 0o700)
PY
