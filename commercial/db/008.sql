-- Dedicated Cloud only. No existing hold is enrolled by this migration.
-- A delivery covers one immutable text revision on mastodon.social.
BEGIN;
-- The system identifier, database OID and WAL timeline pin consent to the
-- current database incarnation. Restores require fresh consent.
CREATE FUNCTION postral.instance_id() RETURNS text LANGUAGE sql STABLE SET search_path='pg_catalog' AS $$
  SELECT system_identifier::text||':'||(SELECT oid::text FROM pg_database WHERE datname=current_database())
         ||':'||left(pg_walfile_name(pg_current_wal_lsn()),8) FROM pg_control_system()
$$;
REVOKE ALL ON FUNCTION postral.instance_id() FROM PUBLIC;

CREATE TABLE postral.delivery (
  job uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  instance text NOT NULL DEFAULT postral.instance_id(),
  org text NOT NULL,
  post text UNIQUE NOT NULL,
  revision timestamp(3) NOT NULL,
  actor text NOT NULL,
  account text NOT NULL CHECK (account ~ '^[1-9][0-9]{0,19}$'),
  publish_at timestamptz(3) NOT NULL,
  body_hash bytea NOT NULL CHECK (octet_length(body_hash)=32),
  status text NOT NULL DEFAULT 'consented'
    CHECK (status IN ('consented','sending','blocked','confirmed','uncertain','rejected')),
  consented_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  sending_at timestamptz,
  finished_at timestamptz,
  remote_id text UNIQUE CHECK (remote_id ~ '^[1-9][0-9]{0,19}$'),
  FOREIGN KEY (post,revision) REFERENCES postral.dispatch(post,revision) ON DELETE RESTRICT,
  CHECK ((status='confirmed')=(remote_id IS NOT NULL)),
  CHECK ((status IN ('consented','blocked'))=(sending_at IS NULL)),
  CHECK ((status IN ('consented','sending'))=(finished_at IS NULL))
);
CREATE INDEX delivery_due ON postral.delivery(publish_at,job) WHERE status='consented';

-- Retain the identities and timestamps of known-unsent attempts after the
-- original draft is edited or deleted. This table has no content, token,
-- provider account, body digest or cascade back to a mutable customer record.
CREATE TABLE postral.delivery_archive (
  job uuid PRIMARY KEY,
  org text NOT NULL, post text NOT NULL, revision timestamp(3) NOT NULL,
  space uuid NOT NULL, brand uuid NOT NULL, channel text NOT NULL,
  actor text NOT NULL, reviewer text NOT NULL, scheduled_by text NOT NULL,
  status text NOT NULL CHECK (status IN ('withdrawn','blocked','rejected')),
  publish_at timestamptz(3) NOT NULL, consented_at timestamptz NOT NULL,
  sending_at timestamptz, finished_at timestamptz NOT NULL,
  UNIQUE(post,revision)
);

-- Integration.scopes contains a JSON-encoded string array of *granted*
-- scopes. Missing grants on older connections require a fresh connection.
CREATE FUNCTION postral.mastodon_granted(raw_scopes text) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE granted jsonb;
BEGIN
  granted := raw_scopes::jsonb;
  IF jsonb_typeof(granted) IS DISTINCT FROM 'array' THEN RETURN false; END IF;
  RETURN granted @> '["profile","write:statuses"]'::jsonb
    AND NOT EXISTS (SELECT FROM jsonb_array_elements(granted) x WHERE jsonb_typeof(x)<>'string');
EXCEPTION WHEN data_exception THEN RETURN false;
END $$;

-- A qualifying OAuth exchange on the pinned origin must bind the stored
-- channel token and the bearer that the worker will use after decryption.
CREATE TABLE postral.mastodon_grant (
  org text NOT NULL,
  channel text PRIMARY KEY REFERENCES public."Integration"(id) ON DELETE CASCADE,
  account text NOT NULL,
  origin text NOT NULL CHECK (origin='https://mastodon.social'),
  scopes text NOT NULL CHECK (postral.mastodon_granted(scopes)),
  token_hash bytea NOT NULL CHECK (octet_length(token_hash)=32),
  stored_hash bytea NOT NULL CHECK (octet_length(stored_hash)=32)
);

-- Only called after locking the Post. Re-read all three participants' roles,
-- the exact review, current binding, plain text shape and channel credentials.
-- This private helper never copies the bearer token to a second table.
CREATE FUNCTION postral.checked_text(tenant text, person text, item text, version_seen text)
RETURNS TABLE(rev timestamp, instant timestamptz, external_account text, credential text, message text,
              token_digest text)
LANGUAGE plpgsql AS $$
DECLARE sid uuid; scheduled_by text; approved_by text;
BEGIN
  SELECT d.revision,d.publish_at,i."internalId",i.token,p.content,d.space,d.actor,r.reviewer,encode(g.token_hash,'hex')
    INTO rev,instant,external_account,credential,message,sid,scheduled_by,approved_by,token_digest
  FROM postral.dispatch d
  JOIN postral.review r ON (r.org,r.space,r.brand,r.channel,r.post,r.revision)=
    (d.org,d.space,d.brand,d.channel,d.post,d.revision)
  JOIN postral.channel_brand cb ON (cb.org,cb.space,cb.brand,cb.channel)=(d.org,d.space,d.brand,d.channel)
  JOIN public."Integration" i ON (i."organizationId",i.id)=(d.org,d.channel)
  JOIN postral.mastodon_grant g ON (g.org,g.channel,g.account)=(i."organizationId",i.id,i."internalId")
    AND g.origin='https://mastodon.social' AND g.stored_hash=sha256(convert_to(i.token,'UTF8'))
    AND postral.mastodon_granted(g.scopes)
  JOIN public."Post" p ON (p."organizationId",p."integrationId",p.id,p."updatedAt")=
    (d.org,d.channel,d.post,d.revision)
  WHERE d.org=tenant AND d.post=item AND d.status='held' AND r.decision
    AND to_char(d.revision,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')=version_seen
    AND p.state='QUEUE' AND p."publishDate"=d.publish_at AT TIME ZONE 'UTC'
    AND p."deletedAt" IS NULL AND p."publishedAt" IS NULL AND p."releaseId" IS NULL
    AND p."releaseURL" IS NULL AND p."parentPostId" IS NULL AND p."automationId" IS NULL
    AND NOT EXISTS (SELECT FROM postral.delivery_archive a WHERE a.post=d.post AND a.revision=d.revision)
    AND p."intervalInDays" IS NULL AND p.delay=0 AND p."submittedForOrderId" IS NULL
    AND p."submittedForOrganizationId" IS NULL AND coalesce(p.title,'')='' AND coalesce(p.description,'')=''
    AND coalesce(btrim(p.image),'') IN ('','[]')
    AND coalesce(btrim(p.settings),'') IN ('','{}','{"__type":"mastodon"}')
    AND length(p.content) BETWEEN 1 AND 500 AND p.content ~ '[^[:space:]]' AND p.content !~ '[<>]'
    AND NOT EXISTS (SELECT FROM public."Post" child WHERE child."parentPostId"=item AND child."deletedAt" IS NULL)
    AND i.type='social' AND i."providerIdentifier"='mastodon' AND i."customInstanceDetails" IS NULL
    AND i."internalId" ~ '^[1-9][0-9]{0,19}$'
    AND (i."rootInternalId" IS NULL OR i."rootInternalId"=i."internalId")
    AND i."deletedAt" IS NULL AND NOT i.disabled AND NOT i."refreshNeeded" AND NOT i."inBetweenSteps"
    AND i.token<>'' AND i.token !~ '[[:space:][:cntrl:]]'
    AND (i."tokenExpiration" IS NULL OR i."tokenExpiration">clock_timestamp() AT TIME ZONE 'UTC')
    AND postral.mastodon_granted(i.scopes)
  FOR SHARE OF i,cb,r,d,g;
  IF NOT FOUND THEN RETURN; END IF;
  IF NOT postral.owner_at(tenant,person,sid) OR NOT postral.owner_at(tenant,scheduled_by,sid)
     OR NOT postral.owner_at(tenant,approved_by,sid) THEN RETURN; END IF;
  PERFORM 1 FROM postral.contract WHERE org=tenant FOR SHARE;
  IF postral.capacity(tenant,'scheduled')<=0 THEN RETURN; END IF;
  RETURN NEXT;
END $$;

CREATE FUNCTION postral.consent_text(tenant text,person text,item text,revision_seen text)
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
    IF (existing.org,existing.actor,existing.revision,existing.publish_at,existing.account,existing.status)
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

-- Keep the Post lock while archiving a known-unsent operation. The normal
-- Cloud draft trigger then advances the revision and invalidates approval.
-- Sending, ambiguous outcomes and confirmed receipts remain protected.
CREATE FUNCTION postral.guard_delivery_post() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d postral.delivery%ROWTYPE;
BEGIN
  IF TG_OP<>'DELETE' AND NEW."parentPostId" IS NOT NULL THEN
    PERFORM 1 FROM public."Post" WHERE id=NEW."parentPostId" FOR KEY SHARE;
    IF EXISTS (SELECT FROM postral.delivery WHERE post=NEW."parentPostId") THEN
      RAISE EXCEPTION 'single text delivery only' USING ERRCODE='23514';
    END IF;
  END IF;
  IF TG_OP='INSERT' THEN RETURN NEW; END IF;
  SELECT * INTO d FROM postral.delivery WHERE post=OLD.id FOR UPDATE;
  IF NOT FOUND THEN
    IF TG_OP='DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  IF d.status IN ('consented','blocked','rejected')
     AND OLD."releaseId" IS NULL AND OLD."releaseURL" IS NULL AND OLD."publishedAt" IS NULL
     AND (TG_OP='DELETE' OR (NEW.state IN ('DRAFT','QUEUE')
       AND (NEW.state='DRAFT' OR NEW."deletedAt" IS NOT NULL)
       AND NEW."releaseId" IS NULL AND NEW."releaseURL" IS NULL AND NEW."publishedAt" IS NULL)) THEN
    INSERT INTO postral.delivery_archive(job,org,post,revision,space,brand,channel,actor,reviewer,
      scheduled_by,status,publish_at,consented_at,sending_at,finished_at)
    SELECT d.job,d.org,d.post,d.revision,h.space,h.brand,h.channel,d.actor,r.reviewer,h.actor,
      CASE WHEN d.status='consented' THEN 'withdrawn' ELSE d.status END,
      d.publish_at,d.consented_at,d.sending_at,coalesce(d.finished_at,clock_timestamp())
    FROM postral.dispatch h JOIN postral.review r USING(org,post,revision)
    WHERE (h.org,h.post,h.revision)=(d.org,d.post,d.revision);
    IF NOT FOUND THEN RAISE EXCEPTION 'missing publication history'; END IF;
    DELETE FROM postral.delivery WHERE job=d.job;
    IF d.status='consented' THEN
      INSERT INTO postral.audit(org,actor,action,target) VALUES(d.org,d.actor,'publication-withdrawn',d.post);
    END IF;
    IF TG_OP='DELETE' THEN RETURN OLD; END IF;
    NEW.state := 'DRAFT';
    RETURN NEW;
  END IF;
  IF TG_OP='UPDATE' AND d.status='confirmed' AND OLD.state='QUEUE' AND NEW.state='PUBLISHED'
     AND NEW."releaseId"=d.remote_id AND NEW."releaseURL"='https://mastodon.social/statuses/'||d.remote_id
     AND NEW."publishedAt"=(d.finished_at AT TIME ZONE 'UTC')::timestamp(3)
     AND (to_jsonb(NEW)-ARRAY['state','releaseId','releaseURL','publishedAt','updatedAt'])=
         (to_jsonb(OLD)-ARRAY['state','releaseId','releaseURL','publishedAt','updatedAt']) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'publication already recorded' USING ERRCODE='23514';
END $$;
CREATE TRIGGER postral_delivery_post BEFORE INSERT OR UPDATE OR DELETE ON public."Post"
  FOR EACH ROW EXECUTE FUNCTION postral.guard_delivery_post();

CREATE FUNCTION postral.guard_delivery_review() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT FROM postral.delivery WHERE post=OLD.post AND revision=OLD.revision)
     OR EXISTS (SELECT FROM postral.delivery_archive WHERE post=OLD.post AND revision=OLD.revision) THEN
    RAISE EXCEPTION 'consented revision is immutable' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER postral_delivery_review BEFORE UPDATE ON postral.review
  FOR EACH ROW EXECUTE FUNCTION postral.guard_delivery_review();
CREATE TRIGGER postral_delivery_dispatch BEFORE UPDATE ON postral.dispatch
  FOR EACH ROW EXECUTE FUNCTION postral.guard_delivery_review();

-- Run as a single autocommitted statement before network I/O. Sending is
-- deliberately never leased, expired or automatically returned to the queue.
CREATE FUNCTION postral.take_text()
RETURNS TABLE(job uuid,account text,token text,content text,token_digest text) LANGUAGE plpgsql AS $$
DECLARE d postral.delivery%ROWTYPE; eligible record; late boolean;
BEGIN
  FOR attempt IN 1..20 LOOP
    SELECT x.* INTO d FROM postral.delivery x JOIN public."Post" p ON p.id=x.post
    WHERE x.status='consented' AND x.publish_at<=statement_timestamp()
    ORDER BY x.publish_at,x.job LIMIT 1 FOR UPDATE OF p,x SKIP LOCKED;
    IF NOT FOUND THEN RETURN; END IF;
    SELECT * INTO eligible FROM postral.checked_text(d.org,d.actor,d.post,
      to_char(d.revision,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
    late := d.publish_at<clock_timestamp()-interval '15 minutes';
    IF late OR NOT FOUND OR d.instance IS DISTINCT FROM postral.instance_id()
       OR eligible.external_account<>d.account OR eligible.instant<>d.publish_at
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

CREATE FUNCTION postral.finish_text(operation uuid,outcome text,remote_id text)
RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE d postral.delivery%ROWTYPE; completed timestamptz:=clock_timestamp();
BEGIN
  IF outcome IS NULL OR outcome NOT IN ('confirmed','uncertain','rejected')
     OR (outcome='confirmed' AND coalesce(remote_id,'') !~ '^[1-9][0-9]{0,19}$')
     OR (outcome<>'confirmed' AND remote_id IS NOT NULL) THEN RETURN false; END IF;
  SELECT x.* INTO d FROM postral.delivery x JOIN public."Post" p ON p.id=x.post
    WHERE x.job=operation FOR UPDATE OF p,x;
  IF NOT FOUND THEN
    RETURN outcome='rejected' AND EXISTS (
      SELECT FROM postral.delivery_archive WHERE job=operation AND status='rejected'
    );
  END IF;
  IF d.status<>'sending' THEN
    RETURN d.status=outcome AND d.remote_id IS NOT DISTINCT FROM remote_id;
  END IF;
  UPDATE postral.delivery SET status=outcome,finished_at=completed,remote_id=$3 WHERE job=operation;
  IF outcome='rejected' THEN
    UPDATE public."Post" SET state='DRAFT',"updatedAt"=completed AT TIME ZONE 'UTC'
      WHERE id=d.post AND "organizationId"=d.org AND state='QUEUE';
    IF NOT FOUND THEN RAISE EXCEPTION 'rejected delivery no longer matches the post'; END IF;
  ELSIF outcome='confirmed' THEN
    UPDATE public."Post" p SET state='PUBLISHED',"releaseId"=$3,
      "releaseURL"='https://mastodon.social/statuses/'||$3,
      "publishedAt"=completed AT TIME ZONE 'UTC',"updatedAt"=completed AT TIME ZONE 'UTC'
    WHERE p.id=d.post AND p."organizationId"=d.org AND p."updatedAt"=d.revision
      AND p.state='QUEUE' AND p."deletedAt" IS NULL AND p."publishedAt" IS NULL
      AND p."releaseId" IS NULL AND p."releaseURL" IS NULL
      AND sha256(convert_to(p.content,'UTF8'))=d.body_hash;
    IF NOT FOUND THEN RAISE EXCEPTION 'delivery no longer matches the post'; END IF;
  END IF;
  INSERT INTO postral.audit(org,actor,action,target)
    VALUES(d.org,d.actor,'publication-'||outcome,d.post);
  RETURN true;
EXCEPTION WHEN unique_violation THEN RETURN false;
END $$;

REVOKE ALL ON FUNCTION postral.checked_text(text,text,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION postral.consent_text(text,text,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION postral.take_text() FROM PUBLIC;
REVOKE ALL ON FUNCTION postral.finish_text(uuid,text,text) FROM PUBLIC;
COMMIT;
