#!/usr/bin/env bash
# Linux/WSL, from the checkout. No shared server, TCP listener or reused database.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
[[ $# == 1 && ( $1 == --check || $1 == --check-portable || $1 == --write ) ]] || {
  echo 'Specify --check, --check-portable or --write.' >&2
  exit 2
}
repo=$PWD
schema=libraries/nestjs-libraries/src/database/prisma/schema.prisma
cmp "$schema" node_modules/.prisma/client/schema.prisma
engine=$(node -p "require('@prisma/client').Prisma.prismaVersion.engine")
cache="$HOME/.cache/prisma/master/$engine/debian-openssl-3.0.x"
for name in libquery-engine schema-engine; do
  (cd "$cache"; printf '%s  %s\n' "$(cat "$name.sha256")" "$name" | sha256sum -c -)
done
export PATH="$(pg_config --bindir):$PATH"
lab=$(mktemp -d /tmp/postral-roundtrip.XXXXXXXX)
cleanup() {
  if [[ -f "$lab/db/postmaster.pid" ]]; then
    pg_ctl -D "$lab/db" -m fast -w stop || return 1
  fi
  [[ $lab =~ ^/tmp/postral-roundtrip\.[a-zA-Z0-9]{8}$ ]] && rm -rf -- "$lab"
}
trap cleanup EXIT
trap 'exit 130' INT TERM
git cat-file blob "6f77abbb596cc4581063bd4926987b94f358d8b0:$schema" > "$lab/reference.prisma"
cp "$schema" "$lab/current.prisma"
cp "$cache/libquery-engine" "$lab/query.node"
# No ambient application or database settings. Prisma runs in a clean directory.
cd "$lab"
clean=(env -i PATH="$PATH" LANG=C.UTF-8 HOME="$lab" TZ=UTC PGHOST="$lab" PGPORT=59462
  PGDATABASE=postgres CHECKPOINT_DISABLE=1 PRISMA_QUERY_ENGINE_LIBRARY="$lab/query.node"
  PRISMA_SCHEMA_ENGINE_BINARY="$cache/schema-engine")
run() { "${clean[@]}" "$@"; }
run initdb --auth-local=peer --auth-host=reject --encoding=UTF8 --locale=C -D db >init.log
start() { run pg_ctl -D db -l run.log -o "-k $lab -h '' -p 59462" -w start; }
start
for side in reference current; do
  run env DATABASE_URL=postgresql://localhost/unused node "$repo/node_modules/prisma/build/index.js" \
    migrate diff --from-empty --to-schema-datamodel "$side.prisma" --script --output "$side.sql"
  run createdb "$side"
  run psql -Xq -v ON_ERROR_STOP=1 -d "$side" -f "$side.sql"
done
run node "$repo/tools/pg-roundtrip.cjs" create
run pg_ctl -D db -m fast -w stop
start
run node "$repo/tools/pg-roundtrip.cjs" restart >report.json
run pg_ctl -D db -m fast -w stop
dest="$repo/evidence/P05/roundtrip.json"
if [[ $1 == --write ]]; then
  cp report.json "$dest"
elif [[ $1 == --check-portable ]]; then
  # Hosted Ubuntu may ship different Node and PostgreSQL versions. Retain
  # their provenance in the logs and compare the full behavioral evidence.
  run node "$repo/tools/pg-roundtrip.compare.cjs" "$dest" report.json
else
  diff -u "$dest" report.json
fi
echo "Verified legacy draft parity and the opt-in version conflict on the current sources ($1)."
