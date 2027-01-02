-- Multi-step approval chains, delegated reviewer role and audited workspace
-- ownership transfer. Preserves existing single-owner review compatibility.
BEGIN;

ALTER TABLE postral.member DROP CONSTRAINT IF EXISTS member_level_check;
ALTER TABLE postral.member ADD CONSTRAINT member_level_check
  CHECK (level IN ('owner','reviewer','editor','reader'));

CREATE TABLE postral.approval_chain (
  org text NOT NULL,
  space uuid NOT NULL,
  require_reviewer boolean NOT NULL DEFAULT false,
  require_owner boolean NOT NULL DEFAULT true CHECK (require_owner = true),
  require_attachment_lock boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(org,space),
  FOREIGN KEY(org,space) REFERENCES postral.space(org,id) ON DELETE CASCADE
);
REVOKE ALL ON postral.approval_chain FROM PUBLIC;

CREATE TABLE postral.approval_step (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org text NOT NULL,
  space uuid NOT NULL,
  brand uuid NOT NULL,
  post text NOT NULL REFERENCES public."Post"(id) ON DELETE CASCADE,
  revision timestamp(3) NOT NULL,
  step_order int NOT NULL CHECK (step_order BETWEEN 1 AND 2),
  role_required text NOT NULL CHECK (role_required IN ('reviewer','owner')),
  actor text NOT NULL REFERENCES public."User"(id) ON DELETE RESTRICT,
  decision boolean NOT NULL,
  note text NOT NULL DEFAULT '' CHECK(length(note) <= 500 AND note !~ '[<>]'),
  media_digest bytea,
  decided_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(post,revision,step_order),
  FOREIGN KEY(org,space,brand) REFERENCES postral.brand(org,space,id) ON DELETE CASCADE
);
REVOKE ALL ON postral.approval_step FROM PUBLIC;

CREATE FUNCTION postral.decide_step(
  tenant text, person text, sid uuid, bid uuid, item text, expected timestamp(3),
  step_no int, ok boolean, remark text, attachment_digest bytea
) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE role_found text; needs_reviewer boolean := false;
BEGIN
  PERFORM 1 FROM public."Post" WHERE id=item AND "organizationId"=tenant AND state='DRAFT'
    AND "updatedAt"=expected AND "deletedAt" IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'draft changed' USING ERRCODE='23514'; END IF;
  SELECT m.level INTO role_found FROM postral.member m
    JOIN public."UserOrganization" uo ON uo."userId"=m.actor AND uo."organizationId"=m.org
    JOIN public."User" u ON u.id=m.actor
    WHERE m.org=tenant AND m.space=sid AND m.actor=person AND NOT uo.disabled
      AND u.activated AND u."deletedAt" IS NULL FOR SHARE OF m,uo,u;
  IF role_found IS NULL THEN RAISE EXCEPTION 'membership required' USING ERRCODE='42501'; END IF;
  SELECT coalesce(require_reviewer,false) INTO needs_reviewer
    FROM postral.approval_chain WHERE org=tenant AND space=sid;
  IF step_no = 1 THEN
    IF role_found NOT IN ('reviewer','owner') THEN
      RAISE EXCEPTION 'reviewer role required' USING ERRCODE='42501';
    END IF;
    INSERT INTO postral.approval_step(org,space,brand,post,revision,step_order,role_required,actor,decision,note,media_digest)
    VALUES(tenant,sid,bid,item,expected,1,'reviewer',person,ok,coalesce(remark,''),attachment_digest);
  ELSIF step_no = 2 THEN
    IF NOT postral.owner_at(tenant,person,sid) THEN
      RAISE EXCEPTION 'workspace owner required' USING ERRCODE='42501';
    END IF;
    IF needs_reviewer AND ok AND NOT EXISTS(
      SELECT FROM postral.approval_step
      WHERE org=tenant AND space=sid AND brand=bid AND post=item AND revision=expected
        AND step_order=1 AND decision=true
        AND (media_digest IS NOT DISTINCT FROM attachment_digest)
    ) THEN
      RAISE EXCEPTION 'reviewer signoff required first' USING ERRCODE='23514';
    END IF;
    INSERT INTO postral.approval_step(org,space,brand,post,revision,step_order,role_required,actor,decision,note,media_digest)
    VALUES(tenant,sid,bid,item,expected,2,'owner',person,ok,coalesce(remark,''),attachment_digest);
    PERFORM postral.decide(tenant,person,sid,bid,item,expected,ok);
  ELSE
    RAISE EXCEPTION 'invalid approval step' USING ERRCODE='23514';
  END IF;
  INSERT INTO postral.audit(org,actor,action,target)
  VALUES(tenant,person,'approval-step-'||step_no||'-'||CASE WHEN ok THEN 'approved' ELSE 'returned' END,item);
  RETURN ok;
END $$;
REVOKE ALL ON FUNCTION postral.decide_step(text,text,uuid,uuid,text,timestamp,int,boolean,text,bytea) FROM PUBLIC;

CREATE FUNCTION postral.transfer_space_owner(
  tenant text, current_owner text, sid uuid, next_owner text
) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  IF current_owner = next_owner THEN RAISE EXCEPTION 'distinct recipient required' USING ERRCODE='23514'; END IF;
  PERFORM 1 FROM public."Organization" WHERE id=tenant AND "deletedAt" IS NULL FOR UPDATE;
  IF NOT postral.owner_at(tenant,current_owner,sid) THEN
    RAISE EXCEPTION 'workspace owner required' USING ERRCODE='42501';
  END IF;
  IF postral.member_role(tenant,next_owner) IS DISTINCT FROM 'SUPERADMIN' THEN
    RAISE EXCEPTION 'recipient must be active organization owner' USING ERRCODE='42501';
  END IF;
  INSERT INTO postral.member(org,space,actor,level) VALUES(tenant,sid,next_owner,'owner')
    ON CONFLICT(org,space,actor) DO UPDATE SET level='owner';
  UPDATE postral.member SET level='editor'
    WHERE org=tenant AND space=sid AND actor=current_owner;
  INSERT INTO postral.audit(org,actor,action,target)
  VALUES(tenant,current_owner,'space-owner-transferred',sid::text);
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION postral.transfer_space_owner(text,text,uuid,text) FROM PUBLIC;

COMMIT;
