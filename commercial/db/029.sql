-- An explicit Mastodon 429 pauses later claims across worker restarts.
-- Never re-arm a previous attempt. Restored claims still enter review.
BEGIN;
CREATE TABLE postral.delivery_pause (
  account text PRIMARY KEY CHECK (account ~ '^[1-9][0-9]{0,19}$'),
  resume_at timestamptz NOT NULL
);
REVOKE ALL ON postral.delivery_pause FROM PUBLIC;

CREATE OR REPLACE FUNCTION postral.take_text()
RETURNS TABLE(job uuid,account text,token text,content text,token_digest text) LANGUAGE plpgsql AS $$
DECLARE d postral.delivery%ROWTYPE; eligible record; late boolean; here text:=postral.instance_id();
BEGIN
  FOR attempt IN 1..20 LOOP
    SELECT x.* INTO d FROM postral.delivery x JOIN public."Post" p ON p.id=x.post
    WHERE x.status='consented' AND (x.publish_at<=statement_timestamp() OR x.instance<>here)
      AND (x.instance<>here OR NOT EXISTS (
        SELECT FROM postral.delivery_pause pause
        WHERE pause.account=x.account AND pause.resume_at>clock_timestamp()
      ))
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
