#!/usr/bin/env bash
# Part of the synthetic lab only. No application processes or worker credentials.
set -euo pipefail
umask 077
lab=$1
[[ $lab =~ ^/dev/shm/cloud-contract\.[a-zA-Z0-9]{8}$ && -O $lab && ! -L $lab &&
   $lab == "$PGHOST" && $PGDATABASE == postgres && $PGPORT == 59652 && -S "$lab/.s.PGSQL.59652" ]]
sql(){ psql -XqAt -v ON_ERROR_STOP=1 "$@"; }
[[ $(sql -c 'SHOW data_directory') == "$lab/db" ]]
[[ $(sql -c "SELECT inet_server_addr() IS NULL AND current_database()='postgres'") == t ]]
# No writes between capture and dump. A new database gets all constraints,
# sequences, trigger definitions, functions, ACLs and synthetic rows.
inventory(){
  sql -d "$1" <<'SQL'
SET TIME ZONE 'UTC';
SELECT format('SELECT %L, count(*), coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text)::text,''[]'') FROM %I.%I t',
              schemaname||'.'||tablename,schemaname,tablename)
  FROM pg_tables WHERE schemaname IN ('postral','public') ORDER BY schemaname,tablename \gexec
SELECT schemaname,sequencename,last_value FROM pg_sequences WHERE schemaname IN ('postral','public') ORDER BY 1,2;
SELECT viewname,definition FROM pg_views WHERE schemaname='postral' ORDER BY viewname;
SELECT pg_get_triggerdef(oid) FROM pg_trigger WHERE NOT tgisinternal ORDER BY 1;
SELECT pg_get_constraintdef(oid),conname,convalidated FROM pg_constraint
 WHERE connamespace IN ('postral'::regnamespace,'public'::regnamespace) ORDER BY 1,2,3;
SELECT pg_get_functiondef(p.oid),proacl FROM pg_proc p WHERE pronamespace='postral'::regnamespace ORDER BY 1;
SQL
}
inventory postgres > "$lab/before"
pg_dump -Fc --file="$lab/backup.dump" postgres
createdb -T template0 rehearsal
pg_restore --exit-on-error --single-transaction -d rehearsal "$lab/backup.dump"
inventory rehearsal > "$lab/after"
cmp "$lab/before" "$lab/after" || { diff -u "$lab/before" "$lab/after" | head -n 60 >&2; exit 1; }
[[ $(sql -d postgres -c "SELECT postral.instance_id()") != "$(sql -d rehearsal -c "SELECT postral.instance_id()")" ]]
echo "PASS restored job authority differs from source database"
sql -d rehearsal <<'SQL'
DO $$
BEGIN
 IF postral.capacity('console-org','channels')<>5 OR postral.member_role('console-org','console-owner') IS DISTINCT FROM 'SUPERADMIN'
    OR (SELECT count(*) FROM postral.draft_attempt WHERE org='console-org')<>5
    OR (SELECT count(*) FROM postral.audit WHERE action='inspect-operations')<>1
 THEN RAISE EXCEPTION 'restored state mismatch'; END IF;
 BEGIN
   PERFORM postral.reserve_draft('console-org','console-owner',
     (SELECT id FROM postral.space WHERE org='console-org'),gen_random_uuid());
   RAISE EXCEPTION 'restored daily quota reset';
 EXCEPTION WHEN check_violation THEN
   IF SQLERRM <> 'local draft limit reached' THEN RAISE; END IF;
 END;
END $$;
SQL
tables=$(sql -d rehearsal -c "SELECT count(*) FROM pg_tables WHERE schemaname IN ('postral','public')")
echo "PASS logical backup and clean database restore · $tables tables, rows, sequences, triggers, constraints, Cloud functions, role, audit and quota"
