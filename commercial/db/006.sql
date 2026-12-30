-- Dedicated Cloud database only. The Prisma row remains the media identity.
-- Keep the private name, normalized image and workspace assignment together.
BEGIN;

CREATE UNIQUE INDEX postral_media_tenant ON public."Media" ("organizationId",id);
CREATE TABLE postral.workspace_media (
  org text NOT NULL,
  space uuid NOT NULL,
  media text PRIMARY KEY,
  actor text NOT NULL,
  display_name text NOT NULL CHECK (length(display_name) BETWEEN 6 AND 100),
  width int NOT NULL CHECK (width BETWEEN 1 AND 3072),
  height int NOT NULL CHECK (height BETWEEN 1 AND 3072),
  payload bytea NOT NULL CHECK (octet_length(payload)>=12 AND octet_length(payload)<=5242880
    AND substring(payload FROM 1 FOR 4)=decode('52494646','hex')
    AND substring(payload FROM 9 FOR 4)=decode('57454250','hex')),
  digest bytea NOT NULL CHECK (digest=sha256(payload)),
  UNIQUE (org,space,digest),
  FOREIGN KEY (org,space) REFERENCES postral.space(org,id) ON DELETE RESTRICT,
  FOREIGN KEY (org,media) REFERENCES public."Media"("organizationId",id) ON DELETE CASCADE
);

-- The owner is checked again inside the write transaction. Count the newly
-- created Prisma row as well as existing files across the whole organization.
CREATE FUNCTION postral.admit_image() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE maximum bigint; used bigint;
BEGIN
  PERFORM 1 FROM public."Organization" WHERE id=NEW.org FOR NO KEY UPDATE;
  IF NOT postral.owner_at(NEW.org,NEW.actor,NEW.space) THEN
    RAISE EXCEPTION 'workspace owner required' USING ERRCODE='42501';
  END IF;
  PERFORM 1 FROM public."Media" m WHERE m."organizationId"=NEW.org AND m.id=NEW.media
    AND m."deletedAt" IS NULL AND m.status='ready' AND m.type='image'
    AND m.path='/commercial/media/' || m.id AND m."fileSize"=octet_length(NEW.payload)
    FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'inconsistent media record'; END IF;
  maximum := postral.admit(NEW.org,'storageGiB')::bigint * 1073741824;
  SELECT coalesce(sum(greatest("fileSize",0)),0) INTO used FROM public."Media"
    WHERE "organizationId"=NEW.org AND "deletedAt" IS NULL;
  IF used>maximum THEN RAISE EXCEPTION 'storage limit reached' USING ERRCODE='23514'; END IF;
  INSERT INTO postral.audit(org,actor,action,target) VALUES(NEW.org,NEW.actor,'media-uploaded',NEW.media);
  RETURN NEW;
END $$;
CREATE TRIGGER postral_image_admission BEFORE INSERT ON postral.workspace_media
  FOR EACH ROW EXECUTE FUNCTION postral.admit_image();

-- An organization-wide metadata edit or soft delete cannot modify a private
-- image. Leave the acquired library's unmapped rows unchanged.
CREATE FUNCTION postral.guard_image() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT FROM postral.workspace_media WHERE media=OLD.id) THEN
    RAISE EXCEPTION 'workspace media is read only' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER postral_private_image BEFORE UPDATE ON public."Media"
  FOR EACH ROW EXECUTE FUNCTION postral.guard_image();

CREATE VIEW postral.media_listing AS
  SELECT w.org,w.space AS "spaceId",w.media AS id,w.display_name AS name,
    'image/webp'::text AS mime,m."fileSize" AS size,w.width,w.height,
    to_char(m."createdAt",'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt"
  FROM postral.workspace_media w JOIN public."Media" m
    ON (m."organizationId",m.id)=(w.org,w.media)
  WHERE m."deletedAt" IS NULL AND m.status='ready';

COMMIT;
