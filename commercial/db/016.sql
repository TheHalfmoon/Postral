-- An explicit assignment shares exactly one normalized image. No publishing
-- authority is derived from a contributor or an editorial decision.
BEGIN;
ALTER TABLE postral.workspace_invite ADD UNIQUE(org,space,id);
ALTER TABLE postral.workspace_media ADD UNIQUE(org,space,media,digest);
CREATE TABLE postral.contribution (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 org text NOT NULL, space uuid NOT NULL, invite uuid NOT NULL UNIQUE,
 media text NOT NULL, digest bytea NOT NULL,
 assigned_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 body text, submitted_at timestamptz,
 decision boolean, decided_at timestamptz,
 FOREIGN KEY(org,space,invite) REFERENCES postral.workspace_invite(org,space,id) ON DELETE CASCADE,
 FOREIGN KEY(org,space,media,digest) REFERENCES postral.workspace_media(org,space,media,digest) ON DELETE RESTRICT,
 CHECK(body IS NULL OR (length(btrim(body))>=1 AND length(body)<=2000 AND body !~ '[<>]')),
 CHECK((submitted_at IS NULL)=(body IS NULL)),
 CHECK((decided_at IS NULL)=(decision IS NULL)),
 CHECK(decision IS NULL OR body IS NOT NULL)
);
CREATE FUNCTION postral.freeze_contribution() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (OLD.id,OLD.org,OLD.space,OLD.invite,OLD.media,OLD.digest,OLD.assigned_at) IS DISTINCT FROM
    (NEW.id,NEW.org,NEW.space,NEW.invite,NEW.media,NEW.digest,NEW.assigned_at)
    OR OLD.decision IS NOT NULL OR NEW.body IS NULL
    OR (OLD.body IS NULL AND NEW.decision IS NOT NULL)
    OR (OLD.body IS NOT NULL AND (OLD.body,OLD.submitted_at) IS DISTINCT FROM (NEW.body,NEW.submitted_at))
 THEN RAISE EXCEPTION 'frozen submission' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER freeze_contribution BEFORE UPDATE ON postral.contribution
 FOR EACH ROW EXECUTE FUNCTION postral.freeze_contribution();
COMMIT;
