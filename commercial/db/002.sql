-- Dedicated Cloud migration, after 001.sql. An attempt is charged on
-- reservation even if the caller crashes, times out or receives no output.
BEGIN;
CREATE TABLE postral.draft_attempt (
 org text NOT NULL REFERENCES postral.contract(org) ON DELETE CASCADE,
 actor text NOT NULL,
 space uuid NOT NULL,
 request_id uuid NOT NULL,
 reserved_at timestamptz NOT NULL,
 completed_at timestamptz,
 failed_at timestamptz,
 PRIMARY KEY(org,request_id),
 CHECK (completed_at IS NULL OR failed_at IS NULL)
);
-- Keep attempts across member removal, workspace deletion and UTC rollover.
-- Membership is checked at reservation. No prompts or output are recorded.
CREATE INDEX draft_attempt_window ON postral.draft_attempt(org,reserved_at);

CREATE FUNCTION postral.reserve_draft(tenant text, person text, sid uuid, request_id uuid)
RETURNS int LANGUAGE plpgsql AS $$
DECLARE maximum int; used bigint; instant timestamptz; midnight timestamptz;
BEGIN
 -- owner_at takes a share lock. Take the admission lock first so two
 -- owners cannot deadlock upgrading their share locks at the final slot.
 PERFORM 1 FROM public."Organization" WHERE id=tenant FOR NO KEY UPDATE;
 IF NOT postral.owner_at(tenant,person,sid) THEN
   RAISE EXCEPTION 'workspace owner required' USING ERRCODE='42501';
 END IF;
 IF EXISTS(SELECT FROM postral.draft_attempt a WHERE a.org=tenant AND a.request_id=$4) THEN
   RAISE EXCEPTION 'duplicate draft request' USING ERRCODE='23505';
 END IF;
 maximum:=postral.admit(tenant,'localDrafts');
 instant:=clock_timestamp();
 midnight:=date_trunc('day',instant,'UTC');
 SELECT count(*) INTO used FROM postral.draft_attempt a
 WHERE a.org=tenant AND a.reserved_at>=midnight AND a.reserved_at<midnight+interval '24 hours';
 IF used>=maximum THEN
   RAISE EXCEPTION 'local draft limit reached' USING ERRCODE='23514';
 END IF;
 INSERT INTO postral.draft_attempt(org,actor,space,request_id,reserved_at)
 VALUES(tenant,person,sid,$4,instant);
 RETURN (maximum-used-1)::int;
END $$;

-- Completion never reopens quota. An owner may finish an existing attempt
-- even if the contract expires while the local model is running.
CREATE FUNCTION postral.finish_draft(tenant text, person text, request_id uuid, outcome text)
RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
 IF outcome IS NULL OR outcome NOT IN ('completed','failed') THEN RETURN false; END IF;
 UPDATE postral.draft_attempt a
 SET completed_at=CASE WHEN outcome='completed' THEN clock_timestamp() END,
     failed_at=CASE WHEN outcome='failed' THEN clock_timestamp() END
 WHERE a.org=tenant AND a.actor=person AND a.request_id=$3
 AND a.completed_at IS NULL AND a.failed_at IS NULL;
 RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION postral.reserve_draft(text,text,uuid,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION postral.finish_draft(text,text,uuid,text) FROM PUBLIC;
COMMIT;
