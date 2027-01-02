-- Multi-workspace, multi-brand profiles, reusable content assets, evergreen
-- categories and immutable draft revision history under tenant isolation.
BEGIN;

CREATE TABLE postral.brand_profile (
  org text NOT NULL,
  space uuid NOT NULL,
  brand uuid NOT NULL,
  identity_summary text NOT NULL DEFAULT '' CHECK(length(identity_summary) <= 500 AND identity_summary !~ '[<>[:cntrl:]]'),
  brand_voice text NOT NULL DEFAULT '' CHECK(length(brand_voice) <= 160 AND brand_voice !~ '[<>[:cntrl:]]'),
  ai_instructions text NOT NULL DEFAULT '' CHECK(length(ai_instructions) <= 1000 AND ai_instructions !~ '[<>]'),
  default_locale text NOT NULL DEFAULT 'en' CHECK(default_locale IN ('en','ar')),
  default_timezone text NOT NULL DEFAULT 'UTC' CHECK(length(btrim(default_timezone)) BETWEEN 1 AND 64),
  regional_format text NOT NULL DEFAULT 'en-US' CHECK(regional_format IN ('en-US','en-GB','ar-SA','ar-EG')),
  brand_color text NOT NULL DEFAULT '#123435' CHECK(brand_color ~ '^#[0-9a-fA-F]{6}$'),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(org,space,brand),
  FOREIGN KEY(org,space,brand) REFERENCES postral.brand(org,space,id) ON DELETE CASCADE
);
REVOKE ALL ON postral.brand_profile FROM PUBLIC;

CREATE TABLE postral.content_template (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org text NOT NULL,
  space uuid NOT NULL,
  brand uuid NOT NULL,
  title text NOT NULL CHECK(length(btrim(title)) >= 1 AND length(btrim(title)) <= 80 AND title !~ '[<>[:cntrl:]]'),
  body text NOT NULL CHECK(length(btrim(body)) >= 1 AND length(btrim(body)) <= 4000 AND body !~ '[<>]'),
  category text NOT NULL DEFAULT 'general' CHECK(length(btrim(category)) >= 1 AND length(btrim(category)) <= 48 AND category !~ '[<>[:cntrl:]]'),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(org,space,brand,title),
  FOREIGN KEY(org,space,brand) REFERENCES postral.brand(org,space,id) ON DELETE CASCADE
);
REVOKE ALL ON postral.content_template FROM PUBLIC;

CREATE TABLE postral.hashtag_group (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org text NOT NULL,
  space uuid NOT NULL,
  brand uuid NOT NULL,
  name text NOT NULL CHECK(length(btrim(name)) >= 1 AND length(btrim(name)) <= 64 AND name !~ '[<>[:cntrl:]]'),
  tags text[] NOT NULL CHECK(cardinality(tags) BETWEEN 1 AND 30),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(org,space,brand,name),
  FOREIGN KEY(org,space,brand) REFERENCES postral.brand(org,space,id) ON DELETE CASCADE
);
REVOKE ALL ON postral.hashtag_group FROM PUBLIC;

CREATE TABLE postral.content_category (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org text NOT NULL,
  space uuid NOT NULL,
  brand uuid NOT NULL,
  name text NOT NULL CHECK(length(btrim(name)) >= 1 AND length(btrim(name)) <= 64 AND name !~ '[<>[:cntrl:]]'),
  evergreen boolean NOT NULL DEFAULT false,
  recycle_days int CHECK(recycle_days IS NULL OR recycle_days BETWEEN 1 AND 365),
  CHECK((NOT evergreen AND recycle_days IS NULL) OR (evergreen AND recycle_days IS NOT NULL)),
  UNIQUE(org,space,brand,name),
  FOREIGN KEY(org,space,brand) REFERENCES postral.brand(org,space,id) ON DELETE CASCADE
);
REVOKE ALL ON postral.content_category FROM PUBLIC;

CREATE TABLE postral.draft_revision (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org text NOT NULL,
  space uuid NOT NULL,
  brand uuid NOT NULL,
  post text NOT NULL REFERENCES public."Post"(id) ON DELETE CASCADE,
  revision_no int NOT NULL CHECK(revision_no >= 1),
  content text NOT NULL CHECK(length(btrim(content)) >= 1 AND length(btrim(content)) <= 20000 AND content !~ '[<>]'),
  settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  media_ids text[] NOT NULL DEFAULT ARRAY[]::text[],
  author text NOT NULL REFERENCES public."User"(id) ON DELETE RESTRICT,
  autosave boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(post,revision_no),
  FOREIGN KEY(org,space,brand) REFERENCES postral.brand(org,space,id) ON DELETE CASCADE
);
CREATE INDEX draft_revision_post_idx ON postral.draft_revision(org,post,revision_no DESC);
REVOKE ALL ON postral.draft_revision FROM PUBLIC;

CREATE FUNCTION postral.create_space(tenant text, person text, title text)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE sid uuid; bid uuid; existing int; allowed int;
BEGIN
  PERFORM 1 FROM public."Organization" WHERE id=tenant AND "deletedAt" IS NULL FOR UPDATE;
  IF postral.member_role(tenant,person) IS DISTINCT FROM 'SUPERADMIN' THEN
    RAISE EXCEPTION 'owner required' USING ERRCODE='42501';
  END IF;
  allowed := postral.capacity(tenant,'members');
  IF allowed <= 0 THEN RAISE EXCEPTION 'inactive entitlement' USING ERRCODE='23514'; END IF;
  SELECT count(*) INTO existing FROM postral.space WHERE org=tenant;
  IF existing >= greatest(1, allowed) THEN
    RAISE EXCEPTION 'workspace limit reached' USING ERRCODE='23514';
  END IF;
  INSERT INTO postral.space(org,name) VALUES(tenant,btrim(title)) RETURNING id INTO sid;
  INSERT INTO postral.member(org,space,actor,level) VALUES(tenant,sid,person,'owner');
  INSERT INTO postral.brand(org,space,name) VALUES(tenant,sid,btrim(title)) RETURNING id INTO bid;
  INSERT INTO postral.brand_profile(org,space,brand) VALUES(tenant,sid,bid);
  INSERT INTO postral.audit(org,actor,action,target) VALUES(tenant,person,'space-created',sid::text);
  RETURN sid;
END $$;
REVOKE ALL ON FUNCTION postral.create_space(text,text,text) FROM PUBLIC;

CREATE FUNCTION postral.create_brand(tenant text, person text, sid uuid, title text)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE bid uuid; existing int; allowed int;
BEGIN
  PERFORM 1 FROM public."Organization" WHERE id=tenant AND "deletedAt" IS NULL FOR NO KEY UPDATE;
  IF NOT postral.owner_at(tenant,person,sid) THEN
    RAISE EXCEPTION 'workspace owner required' USING ERRCODE='42501';
  END IF;
  allowed := postral.capacity(tenant,'channels');
  IF allowed <= 0 THEN RAISE EXCEPTION 'inactive entitlement' USING ERRCODE='23514'; END IF;
  SELECT count(*) INTO existing FROM postral.brand WHERE org=tenant;
  IF existing >= allowed THEN
    RAISE EXCEPTION 'brand limit reached' USING ERRCODE='23514';
  END IF;
  INSERT INTO postral.brand(org,space,name) VALUES(tenant,sid,btrim(title)) RETURNING id INTO bid;
  INSERT INTO postral.brand_profile(org,space,brand) VALUES(tenant,sid,bid);
  INSERT INTO postral.audit(org,actor,action,target) VALUES(tenant,person,'brand-created',bid::text);
  RETURN bid;
END $$;
REVOKE ALL ON FUNCTION postral.create_brand(text,text,uuid,text) FROM PUBLIC;

CREATE FUNCTION postral.save_draft_revision(
  tenant text, person text, sid uuid, bid uuid, item text,
  body text, cfg jsonb, assets text[], is_auto boolean
) RETURNS int LANGUAGE plpgsql AS $$
DECLARE next_rev int;
BEGIN
  IF NOT postral.owner_at(tenant,person,sid) THEN
    RAISE EXCEPTION 'workspace owner required' USING ERRCODE='42501';
  END IF;
  PERFORM 1 FROM public."Post" WHERE id=item AND "organizationId"=tenant AND state='DRAFT' AND "deletedAt" IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'draft unavailable' USING ERRCODE='23514'; END IF;
  PERFORM 1 FROM postral.brand WHERE (org,space,id)=(tenant,sid,bid) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'brand unavailable' USING ERRCODE='23514'; END IF;
  SELECT coalesce(max(revision_no),0)+1 INTO next_rev FROM postral.draft_revision WHERE post=item;
  INSERT INTO postral.draft_revision(org,space,brand,post,revision_no,content,settings,media_ids,author,autosave)
  VALUES(tenant,sid,bid,item,next_rev,body,coalesce(cfg,'{}'::jsonb),coalesce(assets,ARRAY[]::text[]),person,is_auto);
  UPDATE public."Post" SET content=body, "updatedAt"=clock_timestamp() AT TIME ZONE 'UTC'
  WHERE id=item AND "organizationId"=tenant AND state='DRAFT';
  INSERT INTO postral.audit(org,actor,action,target)
  VALUES(tenant,person,CASE WHEN is_auto THEN 'draft-autosaved' ELSE 'draft-revision-saved' END,item);
  RETURN next_rev;
END $$;
REVOKE ALL ON FUNCTION postral.save_draft_revision(text,text,uuid,uuid,text,text,jsonb,text[],boolean) FROM PUBLIC;

CREATE FUNCTION postral.restore_draft_revision(
  tenant text, person text, sid uuid, bid uuid, item text, target_rev int
) RETURNS int LANGUAGE plpgsql AS $$
DECLARE snap postral.draft_revision%ROWTYPE; restored int;
BEGIN
  IF NOT postral.owner_at(tenant,person,sid) THEN
    RAISE EXCEPTION 'workspace owner required' USING ERRCODE='42501';
  END IF;
  SELECT * INTO snap FROM postral.draft_revision
  WHERE org=tenant AND space=sid AND brand=bid AND post=item AND revision_no=target_rev;
  IF NOT FOUND THEN RAISE EXCEPTION 'revision not found' USING ERRCODE='23514'; END IF;
  restored := postral.save_draft_revision(tenant,person,sid,bid,item,snap.content,snap.settings,snap.media_ids,false);
  INSERT INTO postral.audit(org,actor,action,target) VALUES(tenant,person,'draft-revision-restored',item||':'||target_rev);
  RETURN restored;
END $$;
REVOKE ALL ON FUNCTION postral.restore_draft_revision(text,text,uuid,uuid,text,int) FROM PUBLIC;

COMMIT;
