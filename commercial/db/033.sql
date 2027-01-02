-- Workspace media folders, cropped/platform-optimized image & video derivatives,
-- async processing state and verified byte erasure (DELTA-ERASE).
BEGIN;

CREATE TABLE postral.media_folder (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org text NOT NULL,
  space uuid NOT NULL,
  parent_id uuid,
  name text NOT NULL CHECK(length(btrim(name)) >= 1 AND length(btrim(name)) <= 64 AND name !~ '[<>[:cntrl:]]'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(org,space,id),
  FOREIGN KEY(org,space) REFERENCES postral.space(org,id) ON DELETE CASCADE,
  FOREIGN KEY(org,space,parent_id) REFERENCES postral.media_folder(org,space,id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX media_folder_root_unique ON postral.media_folder(org,space,lower(name)) WHERE parent_id IS NULL;
CREATE UNIQUE INDEX media_folder_child_unique ON postral.media_folder(org,space,parent_id,lower(name)) WHERE parent_id IS NOT NULL;
REVOKE ALL ON postral.media_folder FROM PUBLIC;

CREATE TABLE postral.media_folder_item (
  org text NOT NULL,
  space uuid NOT NULL,
  media text NOT NULL,
  folder uuid NOT NULL,
  assigned_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(org,space,media),
  FOREIGN KEY(org,space,folder) REFERENCES postral.media_folder(org,space,id) ON DELETE CASCADE,
  FOREIGN KEY(media) REFERENCES public."Media"(id) ON DELETE CASCADE
);
REVOKE ALL ON postral.media_folder_item FROM PUBLIC;

CREATE TABLE postral.media_derivative (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org text NOT NULL,
  space uuid NOT NULL,
  media text NOT NULL REFERENCES public."Media"(id) ON DELETE CASCADE,
  preset text NOT NULL CHECK(preset IN ('crop','square_1x1','portrait_4x5','landscape_16x9','vertical_9x16','video_thumb')),
  status text NOT NULL CHECK(status IN ('queued','processing','ready','failed')),
  mime text NOT NULL DEFAULT 'image/webp' CHECK(mime IN ('image/webp','image/png','video/mp4','video/webm')),
  width int CHECK(width IS NULL OR width BETWEEN 1 AND 4096),
  height int CHECK(height IS NULL OR height BETWEEN 1 AND 4096),
  duration_ms int CHECK(duration_ms IS NULL OR duration_ms >= 0),
  digest bytea,
  payload bytea CHECK(payload IS NULL OR octet_length(payload) <= 5242880),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(org,space,media,preset),
  FOREIGN KEY(org,space) REFERENCES postral.space(org,id) ON DELETE CASCADE
);
REVOKE ALL ON postral.media_derivative FROM PUBLIC;

CREATE FUNCTION postral.purge_media(tenant text, person text, sid uuid, mid text)
RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM public."Organization" WHERE id=tenant AND "deletedAt" IS NULL FOR NO KEY UPDATE;
  IF NOT postral.owner_at(tenant,person,sid) THEN
    RAISE EXCEPTION 'workspace owner required' USING ERRCODE='42501';
  END IF;
  PERFORM 1 FROM postral.workspace_media WHERE org=tenant AND space=sid AND media=mid FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF EXISTS(SELECT FROM postral.contribution WHERE org=tenant AND space=sid AND media=mid) THEN
    RAISE EXCEPTION 'media bound to active contribution' USING ERRCODE='23514';
  END IF;
  DELETE FROM postral.media_derivative WHERE org=tenant AND space=sid AND media=mid;
  DELETE FROM postral.media_folder_item WHERE org=tenant AND space=sid AND media=mid;
  DELETE FROM postral.workspace_media WHERE org=tenant AND space=sid AND media=mid;
  DELETE FROM public."Media" WHERE id=mid AND "organizationId"=tenant;
  INSERT INTO postral.audit(org,actor,action,target) VALUES(tenant,person,'media-purged',mid);
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION postral.purge_media(text,text,uuid,text) FROM PUBLIC;

COMMIT;
