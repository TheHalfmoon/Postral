#!/usr/bin/env bash
# PostgreSQL schema and transaction tests in a temporary, Unix socket only cluster.
set -euo pipefail
umask 077
cd "$(dirname "$0")/../.."
root=$PWD
schema=libraries/nestjs-libraries/src/database/prisma/schema.prisma
export PATH="$(pg_config --bindir):$PATH"
lab=$(mktemp -d /dev/shm/cloud-contract.XXXXXXXX)
library=
cleanup(){
  if [[ $library =~ ^/tmp/postral-query\.[a-zA-Z0-9]{8}\.node$ ]]; then rm -f -- "$library"; fi
  if [[ -f "$lab/db/postmaster.pid" ]]; then pg_ctl -D "$lab/db" -m fast -w stop >/dev/null || return 1; fi
  [[ $lab =~ ^/dev/shm/cloud-contract\.[a-zA-Z0-9]{8}$ ]] && rm -rf -- "$lab"
}
trap cleanup EXIT
trap 'exit 130' INT TERM
cmp "$schema" node_modules/.prisma/client/schema.prisma
export TMPDIR="$lab" PGAPPNAME=cloud-check PGCONNECT_TIMEOUT=5
engine=$(node -p "require('@prisma/client').Prisma.prismaVersion.engine")
cache="$HOME/.cache/prisma/master/$engine/debian-openssl-3.0.x"
for name in schema-engine libquery-engine; do
  (cd "$cache"; printf '%s  %s\n' "$(cat "$name.sha256")" "$name" | sha256sum -c -)
done
export PRISMA_SCHEMA_ENGINE_BINARY="$cache/schema-engine"
# WSL may mount tmpfs noexec. Only the checked native module needs /tmp.
library=$(mktemp /tmp/postral-query.XXXXXXXX.node)
cp "$cache/libquery-engine" "$library"
cmp "$cache/libquery-engine" "$library"
cp "$schema" "$lab/schema.prisma"
(
  cd "$lab"
  export CHECKPOINT_DISABLE=1 DATABASE_URL=postgresql://localhost/unused
  node "$root/node_modules/prisma/build/index.js" migrate diff --from-empty --to-schema-datamodel schema.prisma --script --output schema.sql
)
export PGHOST="$lab" PGPORT=59652 PGDATABASE=postgres
initdb --locale=C --encoding=UTF8 --auth-local=peer --auth-host=reject -D "$lab/db" >/dev/null
start(){ pg_ctl -D "$lab/db" -l "$lab/db.log" -o "-k $lab -h '' -p 59652 -c shared_buffers=12MB" -w start >/dev/null; }
start
sql(){ psql -XqAt -v ON_ERROR_STOP=1 "$@"; }
sql -f "$lab/schema.sql"
for migration in commercial/db/[0-9][0-9][0-9].sql; do sql -f "$migration"; done
python3 -B commercial/db/seed.py | sql
sql -f commercial/db/cases.sql
sql -f commercial/db/ai.sql
# Keep the first transaction open until PostgreSQL confirms the second
# session is waiting on it. Do not infer contention from two process IDs.
wait_for(){
 local attempt
 for attempt in {1..120}; do
   if [[ $(sql -c "$1") == t ]]; then return 0; fi
   sleep 0.05
 done
 cat "$lab/east" "$lab/west" 2>/dev/null || true
 echo 'Expected overlapping quota transactions' >&2
 return 1
}
last_slot(){
 local kind=$1 first=$2 second=$3 reason=$4 a b
 mkfifo "$lab/feed-$kind"
 PGAPPNAME=cloud-east sql <"$lab/feed-$kind" >"$lab/east" 2>&1 & a=$!
 exec 3>"$lab/feed-$kind"
 printf '%s\n' 'BEGIN;' "$first;" >&3
 wait_for "SELECT EXISTS(SELECT FROM pg_stat_activity WHERE application_name='cloud-east' AND state='idle in transaction' AND query NOT LIKE 'BEGIN%')"
 PGAPPNAME=cloud-west sql -c "$second" 3>&- >"$lab/west" 2>&1 & b=$!
 wait_for "SELECT EXISTS(SELECT FROM pg_stat_activity w JOIN pg_stat_activity e ON e.pid=ANY(pg_blocking_pids(w.pid)) WHERE e.application_name='cloud-east' AND w.application_name='cloud-west')"
 printf '%s\n' 'COMMIT;' >&3
 exec 3>&-
 wait "$a" || { cat "$lab/east"; exit 1; }
 if wait "$b"; then echo 'Second writer exceeded quota' >&2; exit 1; fi
 grep -Fq "$reason" "$lab/west" || { cat "$lab/west"; exit 1; }
 if [[ $kind == closure ]]; then
   echo 'PASS trial closure · observed queued media write rejected after tombstone commit'
 else
   echo "PASS concurrent final $kind · observed lock wait, one commit and one capacity denial"
 fi
}
# Queue a late media insert behind an uncommitted account closure. A stale
# foreign key check alone would accept the retained organization tombstone.
sql <<'SQL'
INSERT INTO "Organization"(id,name,"updatedAt") VALUES('closing','Temporary',now());
INSERT INTO "User"(id,email,"providerName",timezone,"updatedAt",password)
 VALUES('closing-owner','closing@example.invalid','LOCAL',0,now(),'fixture');
INSERT INTO "UserOrganization"(id,"userId","organizationId","updatedAt",role)
 VALUES('closing-member','closing-owner','closing',now(),'SUPERADMIN');
DO $$ BEGIN PERFORM postral.start_trial('closing','closing-owner','cloud-experiment-2','Private'); END $$;
SQL
last_slot closure "SELECT postral.close_trial('closing','closing-owner')" \
  "INSERT INTO \"Media\"(id,name,path,\"organizationId\",\"updatedAt\") VALUES('late','late','late','closing',now())" \
  'organization unavailable'
[[ $(sql -c "SELECT count(*) FROM postral.audit WHERE org='closing' AND action='account-closed'") == 1 ]]
insert='INSERT INTO "Integration"(id,"internalId","organizationId",name,"providerIdentifier",type,token)'
last_slot channel "$insert VALUES ('east','east','a','east','demo','social','fixture')" \
  "$insert VALUES ('west','west','a','west','demo','social','fixture')" 'channel limit reached'
# Exercise the actual catalog, review and admission paths with two different
# approved posts contending for the last slot. No worker owns these records.
sql -f commercial/db/queue-race.sql
queue="UPDATE \"Post\" SET state='QUEUE' WHERE id="
last_slot scheduled "$queue'cap-300'" "$queue'cap-301'" 'scheduled post limit reached'
reserve="SELECT postral.reserve_draft('a','owner',(SELECT id FROM postral.space WHERE org='a'),"
last_slot draft "$reserve '10000000-0000-4000-8000-000000000005')" \
  "$reserve '10000000-0000-4000-8000-000000000006')" 'local draft limit reached'
grep -qx '0' "$lab/east"
# Hold the final workspace seat while a retained organization join tries
# to bypass it. The wait must be observable before the first commit.
sql <<'SQL'
INSERT INTO "User"(id,email,"providerName",timezone,"updatedAt")
 VALUES('waiting','waiting@example.invalid','LOCAL',0,now());
UPDATE postral.contract SET plan='professional' WHERE org='a';
DO $$
BEGIN
 IF postral.capacity('a','channels') IS DISTINCT FROM 15 THEN RAISE EXCEPTION 'upgrade lost'; END IF;
 UPDATE "Integration" SET disabled=false WHERE id='disconnected' AND disabled;
 IF NOT FOUND THEN RAISE EXCEPTION 'sixth channel not admitted on upgrade'; END IF;
 UPDATE "Integration" SET disabled=true WHERE id='disconnected';
END $$;
SQL
last_slot member \
  "SELECT postral.team_change('a','owner','invite',(SELECT id FROM postral.space WHERE org='a'),(SELECT address FROM postral.team_address WHERE actor='other'),'Guest')" \
  "INSERT INTO \"UserOrganization\"(id,\"userId\",\"organizationId\",\"updatedAt\") VALUES('wait','waiting','a',now())" \
  'member limit reached'
sql -c "UPDATE postral.contract SET plan='creator' WHERE org='a'"

pg_ctl -D "$lab/db" -m fast -w stop >/dev/null
start
sql <<'SQL'
DO $$
BEGIN
 IF postral.capacity('a','channels') IS DISTINCT FROM 5
    OR (SELECT count(*) FROM "Integration" WHERE "organizationId"='a' AND NOT disabled AND "deletedAt" IS NULL)<>5
 THEN RAISE EXCEPTION 'downgraded channel allowance or enabled set lost'; END IF;
 BEGIN
   UPDATE "Integration" SET disabled=false WHERE id='disconnected';
   RAISE EXCEPTION 'sixth channel admitted after downgrade';
 EXCEPTION WHEN check_violation THEN IF SQLERRM<>'channel limit reached' THEN RAISE; END IF; END;
END $$;
SELECT 'PASS CP-10-X01 sixth channel admitted on upgrade and denied after downgrade and PostgreSQL restart';
DO $$
BEGIN
 IF postral.seats('a')<>3 OR postral.capacity('a','members')<>1 OR EXISTS(SELECT FROM postral.visible_invite WHERE org='a') THEN
   RAISE EXCEPTION 'seat or downgrade lost';
 END IF;
 INSERT INTO "UserOrganization"(id,"userId","organizationId","updatedAt",disabled)
   VALUES('wait','waiting','a',now(),true);
 BEGIN
   UPDATE "UserOrganization" SET disabled=false WHERE id='wait';
   RAISE EXCEPTION 'reactivation bypassed quota';
 EXCEPTION WHEN check_violation THEN IF SQLERRM<>'member limit reached' THEN RAISE; END IF; END;
 UPDATE "UserOrganization" SET disabled=true WHERE id='1';
 IF postral.seats('a')<>3 THEN RAISE EXCEPTION 'owner suspension freed a seat'; END IF;
 UPDATE "UserOrganization" SET disabled=false WHERE id='1';
 PERFORM postral.team_change('a','owner','revoke',(SELECT id FROM postral.workspace_invite WHERE org='a'),null,null);
 IF postral.seats('a')<>2 THEN RAISE EXCEPTION 'reservation retained'; END IF;
 DELETE FROM "UserOrganization" WHERE id='wait';
END $$;
SELECT 'PASS retained membership and workspace seats · downgrade, restart, suspension, reactivation denial and release';
SQL
sql -v after_restart=1 -f commercial/db/queue-race.sql
sql -v after_restart=1 -f commercial/db/ai.sql
sql -f commercial/db/events.sql
sql -f commercial/db/reconciliation.sql
sql -f commercial/db/annual.sql
sql -f commercial/db/rc5-contracts.sql
echo "PASS subscription transactions after PostgreSQL restart"
(
  cd "$lab"
  env -i PATH="$PATH" LANG=C.UTF-8 HOME="$lab" TMPDIR="$lab" TZ=UTC PGHOST="$lab" PGPORT=59652 \
    CHECKPOINT_DISABLE=1 PRISMA_QUERY_ENGINE_LIBRARY="$library" \
    node "$root/commercial/db/console-test.cjs"
)
bash commercial/db/restore.sh "$lab"
