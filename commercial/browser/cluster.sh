#!/usr/bin/env bash
# Private disposable PostgreSQL, controlled by the parent through stdin.
set -euo pipefail
trap 'echo "Cluster command failed on line $LINENO" >&2' ERR
umask 077
export PATH="$(pg_config --bindir):$PATH"
[[ $1 =~ ^[0-9]{4,5}$ && $1 -gt 1024 && $1 -lt 65536 && $EUID != 0 ]] || { echo 'Invalid port or root user' >&2; exit 2; }
lab=$(mktemp -d /dev/shm/postral-browser.XXXXXXXX)
cleanup() {
  if [[ -f "$lab/db/postmaster.pid" ]]; then pg_ctl -D "$lab/db" -w -m fast stop >/dev/null || return 1; fi
  [[ $lab =~ ^/dev/shm/postral-browser\.[a-zA-Z0-9]{8}$ ]] && rm -rf -- "$lab"
}
trap cleanup EXIT
trap 'exit 130' TERM INT HUP
IFS= read -r pw
[[ $pw =~ ^[0-9a-f]{64}$ ]]
printf '%s\n' "$pw" > "$lab/init"
unset pw
export PGPORT="$1" PGHOST="$lab" PGDATABASE=postgres PGUSER=browser_lab
initdb --username="$PGUSER" --encoding=UTF8 --locale=C --auth-local=scram-sha-256 --auth-host=scram-sha-256 \
  --pwfile="$lab/init" -D "$lab/db" >/dev/null
rm "$lab/init"
start() {
 pg_ctl -D "$lab/db" -l "$lab/postgres.log" -w start \
  -o "-k $lab -h 127.0.0.1 -p $PGPORT -c shared_buffers=12MB -c max_connections=24" >/dev/null
 printf 'ready\n'
}
start
while IFS= read -r cmd; do
  case "$cmd" in
    schema)
      IFS= read -r encoded
      printf '%s' "$encoded" | base64 -d > "$lab/schema.sql"
      unset encoded
      # The caller provides the one-run password only on this private pipe.
      IFS= read -r PGPASSWORD
      export PGPASSWORD
      psql -Xq -v ON_ERROR_STOP=1 -f "$lab/schema.sql" > /dev/null
      unset PGPASSWORD
      printf 'seeded\n'
      ;;
    snapshot|receipt)
      IFS= read -r PGPASSWORD
      export PGPASSWORD
      [[ $(psql -XqAt -v ON_ERROR_STOP=1 -c 'SHOW data_directory') == "$lab/db" ]]
      pg_dump --format=custom --file="$lab/$cmd.dump" postgres
      unset PGPASSWORD
      printf 'captured\n'
      ;;
    restore-snapshot|restore-receipt)
      IFS= read -r PGPASSWORD
      export PGPASSWORD
      image=${cmd#restore-}
      [[ $(psql -XqAt -v ON_ERROR_STOP=1 -c 'SHOW data_directory') == "$lab/db" ]]
      createdb -T template0 "$image"
      pg_restore --exit-on-error --single-transaction -d "$image" "$lab/$image.dump"
      unset PGPASSWORD
      printf 'restored\n'
      ;;
    restart)
      pg_ctl -D "$lab/db" -w -m fast stop > /dev/null
      start
      ;;
    stop) break ;;
    *) exit 2 ;;
  esac
done
