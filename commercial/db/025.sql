-- A queued post occupies a slot already. At the limit it can leave the
-- queue. Above the limit a downgrade must not release a provider credential.
BEGIN;
ALTER FUNCTION postral.checked_text(text,text,text,text) RENAME TO checked_text_binding;
CREATE FUNCTION postral.checked_text(tenant text, person text, item text, version_seen text)
RETURNS TABLE(rev timestamp, instant timestamptz, external_account text, credential text, message text,
              token_digest text)
LANGUAGE plpgsql AS $$
BEGIN
  -- Preserve grant, revision and owner validation and its lock order. The
  -- contract share lock remains held through consent or worker claim.
  SELECT * INTO rev,instant,external_account,credential,message,token_digest
    FROM postral.checked_text_binding(tenant,person,item,version_seen);
  IF NOT FOUND THEN RETURN; END IF;
  IF (SELECT count(*) FROM public."Integration"
      WHERE "organizationId"=tenant AND NOT disabled AND "deletedAt" IS NULL)
       > postral.capacity(tenant,'channels')
    OR (SELECT count(*) FROM public."Post"
        WHERE "organizationId"=tenant AND state='QUEUE' AND "parentPostId" IS NULL AND "deletedAt" IS NULL)
       > postral.capacity(tenant,'scheduled')
  THEN RETURN; END IF;
  RETURN NEXT;
END $$;
REVOKE ALL ON FUNCTION postral.checked_text(text,text,text,text) FROM PUBLIC;
COMMIT;
