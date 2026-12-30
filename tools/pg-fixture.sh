#!/usr/bin/env bash
# Use an isolated private Unix socket and a new disposable cluster. No machine services.
set -euo pipefail
umask 077
schema=$(realpath "$1")
dest=$(realpath -s "$2")
if [[ -e "$dest" || -L "$dest" ]]; then echo 'Use a fresh export file.' >&2; exit 2; fi
repo=$(cd "$(dirname "$0")/.." && pwd)
export PATH="$(pg_config --bindir):$PATH"
lab=$(mktemp -d /tmp/postral-pg.XXXXXXXX)
export PGHOST="$lab" PGDATABASE=postgres PGPORT=59461
trap 'pg_ctl -D "$lab/pg" -m fast -w stop >/dev/null 2>&1 || true' EXIT
initdb --auth-local=peer --auth-host=reject --encoding=UTF8 --locale=C -D "$lab/pg" >"$lab/init"
pg_ctl -D "$lab/pg" -l "$lab/run.log" -o "-k $lab -h '' -p $PGPORT" -w start
psql -v ON_ERROR_STOP=1 -Xq -f "$schema"
psql -v ON_ERROR_STOP=1 -Xq <<'SQL'
SELECT version();
SELECT count(*) AS tables FROM information_schema.tables WHERE table_schema='public';
INSERT INTO "Organization"(id,name,"updatedAt") VALUES ('o1','MedScale',now()),('o2','Lagon',now());
INSERT INTO "Integration"(id,"internalId","organizationId",name,"providerIdentifier",type,token)
VALUES ('i1','1','o1','A','threads','social',''),('i2','2','o2','B','x','social','');
INSERT INTO "Media"(id,name,path,"organizationId","updatedAt") VALUES ('m1','Sample','sample.png','o1',now());
INSERT INTO "Post"(id,state,"publishDate","organizationId","integrationId",content,"group","updatedAt")
VALUES ('p1','DRAFT','2030-02-01 08:15:00','o1','i1','صباح الخير','g1',now()),
('p2','QUEUE','2030-02-01 09:00:00','o2','i2','Scheduled test','g2',now());
BEGIN;
UPDATE "Post" SET content='interrupted';
ROLLBACK;
SQL
(set -C; psql -v ON_ERROR_STOP=1 -XAtq -f "$repo/tools/export.sql" >"$dest")
pg_dump -Fc -f "$lab/pg.dump"
createdb restored
pg_restore --exit-on-error -d restored "$lab/pg.dump"
psql -d restored -v ON_ERROR_STOP=1 -XAtq -f "$repo/tools/export.sql" >"$lab/restored"
cmp "$dest" "$lab/restored"
echo 'PostgreSQL dump, restore and deterministic export matched.'
pg_ctl -D "$lab/pg" -m fast -w stop
trap - EXIT
# Only our own synthetic, private mktemp workspace is eligible for removal.
if [[ "$lab" =~ ^/tmp/postral-pg\.[a-zA-Z0-9]{8}$ && -d "$lab/pg" ]]; then rm -rf -- "$lab"; fi
