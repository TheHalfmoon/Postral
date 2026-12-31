-- A restored backup can predate a successful publication on its source.
-- A missing send timestamp in that backup is not evidence of non-delivery.
BEGIN;
-- 008 left the table-level timestamp constraint unnamed. Resolve its actual
-- name by column, without depending on PostgreSQL's suffix for anonymous checks.
DO $$
DECLARE sending_check name;
BEGIN
  SELECT c.conname INTO STRICT sending_check
    FROM pg_constraint c JOIN pg_attribute a
      ON a.attrelid=c.conrelid AND a.attnum=ANY(c.conkey)
    WHERE c.conrelid='postral.delivery'::regclass AND c.contype='c' AND a.attname='sending_at';
  EXECUTE format('ALTER TABLE postral.delivery DROP CONSTRAINT %I',sending_check);
END $$;
ALTER TABLE postral.delivery
  DROP CONSTRAINT delivery_status_check,
  ADD CONSTRAINT delivery_status_check CHECK (
    status IN ('consented','sending','blocked','confirmed','uncertain','rejected','restore_review')),
  ADD CONSTRAINT delivery_sending_check CHECK (
    (status IN ('consented','blocked','restore_review'))=(sending_at IS NULL));

-- Before the worker's first poll (or if disabled), a withdrawal through
-- guard_delivery_post would archive the consent and release a mutable draft.
-- Reject the delete in that same transaction, rolling back both changes.
CREATE FUNCTION postral.guard_restored_consent() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.instance IS DISTINCT FROM postral.instance_id() THEN
    RAISE EXCEPTION 'restored publication requires review' USING ERRCODE='23514';
  END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER postral_restored_consent BEFORE DELETE ON postral.delivery
  FOR EACH ROW WHEN (OLD.status='consented') EXECUTE FUNCTION postral.guard_restored_consent();

-- Idempotency applies only to consent from this database incarnation.
CREATE OR REPLACE FUNCTION postral.consent_text(tenant text,person text,item text,revision_seen text)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE eligible record; existing postral.delivery%ROWTYPE; operation uuid;
BEGIN
  IF postral.member_role(tenant,person) IS DISTINCT FROM 'SUPERADMIN' THEN
    RAISE EXCEPTION 'owner required' USING ERRCODE='42501';
  END IF;
  PERFORM 1 FROM public."Post" WHERE id=item AND "organizationId"=tenant FOR UPDATE;
  SELECT * INTO eligible FROM postral.checked_text(tenant,person,item,revision_seen);
  IF NOT FOUND OR eligible.instant<=clock_timestamp() THEN
    RAISE EXCEPTION 'future approved Mastodon text required';
  END IF;
  SELECT * INTO existing FROM postral.delivery WHERE post=item FOR UPDATE;
  IF FOUND THEN
    IF existing.instance IS DISTINCT FROM postral.instance_id()
       OR (existing.org,existing.actor,existing.revision,existing.publish_at,existing.account,existing.status)
       IS DISTINCT FROM (tenant,person,eligible.rev,eligible.instant,eligible.external_account,'consented'::text)
       OR existing.body_hash<>sha256(convert_to(eligible.message,'UTF8')) THEN
      RAISE EXCEPTION 'delivery already recorded';
    END IF;
    RETURN existing.job;
  END IF;
  INSERT INTO postral.delivery(org,post,revision,actor,account,publish_at,body_hash)
    VALUES(tenant,item,eligible.rev,person,eligible.external_account,eligible.instant,
           sha256(convert_to(eligible.message,'UTF8'))) RETURNING job INTO operation;
  INSERT INTO postral.audit(org,actor,action,target) VALUES(tenant,person,'publication-consented',item);
  RETURN operation;
END $$;

-- Fence restored consents even if their scheduled time is still in the
-- future. This takes precedence over lateness, grant loss and all other
-- known-unsent outcomes. Keep the Post and dispatch locked to this revision.
CREATE OR REPLACE FUNCTION postral.take_text()
RETURNS TABLE(job uuid,account text,token text,content text,token_digest text) LANGUAGE plpgsql AS $$
DECLARE d postral.delivery%ROWTYPE; eligible record; late boolean; here text:=postral.instance_id();
BEGIN
  FOR attempt IN 1..20 LOOP
    SELECT x.* INTO d FROM postral.delivery x JOIN public."Post" p ON p.id=x.post
    WHERE x.status='consented' AND (x.publish_at<=statement_timestamp() OR x.instance<>here)
    ORDER BY x.publish_at,x.job LIMIT 1 FOR UPDATE OF p,x SKIP LOCKED;
    IF NOT FOUND THEN RETURN; END IF;
    IF d.instance IS DISTINCT FROM here THEN
      UPDATE postral.delivery x SET status='restore_review',finished_at=clock_timestamp() WHERE x.job=d.job;
      INSERT INTO postral.audit(org,actor,action,target)
        VALUES(d.org,d.actor,'publication-restore-review',d.post);
      CONTINUE;
    END IF;
    SELECT * INTO eligible FROM postral.checked_text(d.org,d.actor,d.post,
      to_char(d.revision,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
    late := d.publish_at<clock_timestamp()-interval '15 minutes';
    IF late OR NOT FOUND OR eligible.external_account<>d.account OR eligible.instant<>d.publish_at
       OR sha256(convert_to(eligible.message,'UTF8'))<>d.body_hash THEN
      UPDATE postral.delivery x SET status='blocked',finished_at=clock_timestamp() WHERE x.job=d.job;
      INSERT INTO postral.audit(org,actor,action,target)
        VALUES(d.org,d.actor,CASE WHEN late THEN 'publication-late' ELSE 'publication-blocked' END,d.post);
      UPDATE public."Post" SET state='DRAFT',"updatedAt"=clock_timestamp() AT TIME ZONE 'UTC'
        WHERE id=d.post AND "organizationId"=d.org AND state='QUEUE';
      IF NOT FOUND THEN RAISE EXCEPTION 'blocked delivery no longer matches the post'; END IF;
      CONTINUE;
    END IF;
    UPDATE postral.delivery x SET status='sending',sending_at=clock_timestamp() WHERE x.job=d.job;
    INSERT INTO postral.audit(org,actor,action,target) VALUES(d.org,d.actor,'publication-sending',d.post);
    RETURN QUERY SELECT d.job,d.account,eligible.credential,eligible.message,eligible.token_digest;
    RETURN;
  END LOOP;
END $$;
COMMIT;
