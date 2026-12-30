#!/usr/bin/env bash
set -euo pipefail
umask 077
here=$(cd -- "$(dirname -- "$0")" && pwd)
if ! command -v rustc >/dev/null && [[ -f "$HOME/.cargo/env" ]]; then
    source "$HOME/.cargo/env"
fi
work=$(mktemp -d)
trap 'rm -f -- "$work/postral-image"; rmdir -- "$work"' EXIT
uname -sm
rustc -V
cc --version | head -n 1
python3 -V
pkg-config --modversion libpng zlib
rustfmt --edition 2024 --check "$here/main.rs"
bash "$here/build.sh" "$work/postral-image"
sha256sum "$work/postral-image"
ldd "$work/postral-image" | awk '/lib(png|z\.|webp)/ {print $1}'
"$work/postral-image" probe "$here/../icons/icon.png"
python3 "$here/test.py" "$work/postral-image"
