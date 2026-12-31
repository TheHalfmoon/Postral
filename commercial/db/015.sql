-- Workspace-only contributors use existing activated accounts. A grant here
-- never creates an organization role, login token, or billing permission.
BEGIN;
CREATE TABLE postral.team_address (
 actor text PRIMARY KEY REFERENCES public."User" ON DELETE CASCADE,
 address uuid NOT NULL UNIQUE DEFAULT gen_random_uuid()
);
CREATE FUNCTION postral.issue_address() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO postral.team_address(actor) VALUES(NEW.id);
 RETURN NEW;
END $$;
CREATE TRIGGER postral_user_address AFTER INSERT ON public."User"
 FOR EACH ROW EXECUTE FUNCTION postral.issue_address();
INSERT INTO postral.team_address(actor) SELECT id FROM public."User";

CREATE TABLE postral.workspace_invite (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 org text NOT NULL, space uuid NOT NULL,
 issuer text NOT NULL REFERENCES public."User" ON DELETE CASCADE,
 recipient text NOT NULL REFERENCES public."User" ON DELETE CASCADE,
 label text NOT NULL CHECK(length(btrim(label))>=1 AND length(btrim(label))<=64 AND label !~ '[<>[:cntrl:]]'),
 expires timestamptz NOT NULL DEFAULT (clock_timestamp()+interval '168 hours'),
 accepted timestamptz, revoked timestamptz, CHECK(recipient<>issuer),
 FOREIGN KEY(org,space) REFERENCES postral.space ON DELETE CASCADE
);
-- Only one seat per external account in this organization. Retire stale
-- invitations before issuing a replacement so old tabs cannot accept it.
CREATE UNIQUE INDEX workspace_open_seat ON postral.workspace_invite(org,recipient) WHERE revoked IS NULL;
CREATE INDEX workspace_inbox ON postral.workspace_invite(recipient) WHERE revoked IS NULL;
CREATE FUNCTION postral.seats(tenant text) RETURNS int LANGUAGE sql VOLATILE AS $$
 SELECT count(*)::int FROM (
   SELECT "userId" FROM public."UserOrganization" WHERE "organizationId"=tenant AND NOT disabled
   UNION
   SELECT recipient FROM postral.workspace_invite WHERE org=tenant AND revoked IS NULL
     AND (accepted IS NOT NULL OR expires>clock_timestamp())
 ) occupied
$$;
-- Fail closed on subscription expiry or downgrade, issuer suspension,
-- deactivation, revocation, or transition to an organization role.
CREATE VIEW postral.visible_invite AS
 SELECT i.*,s.name FROM postral.workspace_invite i
 JOIN postral.space s ON (i.org,i.space)=(s.org,s.id)
 JOIN postral.member m ON m.org=i.org AND m.space=i.space AND m.actor=i.issuer AND m.level='owner'
 JOIN public."User" u ON u.id=i.recipient AND u.activated AND u."deletedAt" IS NULL
 WHERE i.revoked IS NULL AND (i.accepted IS NOT NULL OR i.expires>clock_timestamp())
 AND postral.member_role(i.org,i.issuer)='SUPERADMIN'
 AND NOT EXISTS(SELECT FROM public."UserOrganization" WHERE "organizationId"=i.org AND "userId"=i.recipient)
 AND postral.capacity(i.org,'members')>=postral.seats(i.org);

-- A guest becoming an organization member loses the independent grant.
-- Removing that organization role later must not revive the old invitation.
CREATE FUNCTION postral.retire_guest() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM 1 FROM public."Organization" WHERE id=NEW."organizationId" FOR NO KEY UPDATE;
 UPDATE postral.workspace_invite SET revoked=clock_timestamp()
  WHERE org=NEW."organizationId" AND recipient=NEW."userId" AND revoked IS NULL;
 RETURN NEW;
END $$;
CREATE TRIGGER retire_guest AFTER INSERT OR UPDATE OF "userId","organizationId" ON public."UserOrganization"
 FOR EACH ROW EXECUTE FUNCTION postral.retire_guest();

CREATE FUNCTION postral.team_change(home text, person text, operation text,
 item uuid, destination uuid, nickname text) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE tenant text; sid uuid; guest text; invitation postral.workspace_invite;
BEGIN
 IF postral.member_role(home,person) IS NULL THEN
   RAISE EXCEPTION 'inactive account' USING ERRCODE='42501';
 END IF;
 IF operation='invite' THEN
   tenant:=home; sid:=item;
 ELSIF operation IN ('accept','revoke') THEN
   SELECT org,space INTO tenant,sid FROM postral.workspace_invite
    WHERE id=item AND ((operation='accept' AND recipient=person) OR (operation='revoke' AND org=home));
   IF NOT FOUND THEN RAISE EXCEPTION 'invitation unavailable'; END IF;
 ELSE RAISE EXCEPTION 'unknown team operation';
 END IF;
 -- Serialize reservations with billing changes. Recheck the grant and the
 -- capacity after waiting for other transactions, including simultaneous accepts.
 PERFORM 1 FROM public."Organization" WHERE id=tenant AND "deletedAt" IS NULL FOR NO KEY UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'invitation unavailable'; END IF;
 UPDATE postral.contract SET admissions=admissions+1 WHERE org=tenant;
 IF NOT FOUND THEN RAISE EXCEPTION 'invitation unavailable'; END IF;
 PERFORM 1 FROM public."UserOrganization" m JOIN public."User" u ON u.id=m."userId"
   WHERE m."organizationId"=home AND m."userId"=person AND NOT m.disabled
     AND u.activated AND u."deletedAt" IS NULL FOR SHARE OF m,u;
 IF NOT FOUND OR postral.member_role(home,person) IS NULL THEN
   RAISE EXCEPTION 'inactive account' USING ERRCODE='42501';
 END IF;
 IF operation<>'accept' AND NOT postral.owner_at(tenant,person,sid) THEN
   RAISE EXCEPTION 'workspace owner required' USING ERRCODE='42501';
 END IF;
 IF operation='invite' THEN
   SELECT a.actor INTO guest FROM postral.team_address a JOIN public."User" u ON u.id=a.actor
    WHERE a.address=destination AND u.activated AND u."deletedAt" IS NULL FOR SHARE OF u;
   IF guest IS NULL OR EXISTS(SELECT FROM public."UserOrganization"
       WHERE "organizationId"=tenant AND "userId"=guest) THEN RAISE EXCEPTION 'invitation unavailable'; END IF;
   UPDATE postral.workspace_invite SET revoked=clock_timestamp()
    WHERE org=tenant AND recipient=guest AND revoked IS NULL AND accepted IS NULL AND expires<=clock_timestamp();
   IF postral.capacity(tenant,'members')<=postral.seats(tenant) THEN RAISE EXCEPTION 'member limit reached'; END IF;
   INSERT INTO postral.workspace_invite(org,space,issuer,recipient,label)
    VALUES(tenant,sid,person,guest,btrim(nickname)) RETURNING id INTO item;
 ELSIF operation='accept' THEN
   SELECT * INTO invitation FROM postral.workspace_invite WHERE id=item AND recipient=person
    AND accepted IS NULL AND revoked IS NULL FOR UPDATE;
   IF NOT FOUND OR NOT postral.owner_at(tenant,invitation.issuer,sid)
     OR NOT EXISTS(SELECT FROM postral.visible_invite WHERE id=item)
   THEN RAISE EXCEPTION 'invitation unavailable'; END IF;
   UPDATE postral.workspace_invite SET accepted=clock_timestamp() WHERE id=item AND expires>clock_timestamp();
   IF NOT FOUND THEN RAISE EXCEPTION 'invitation expired'; END IF;
 ELSE
   -- Owners must be able to withdraw access even while over capacity.
   UPDATE postral.workspace_invite SET revoked=clock_timestamp() WHERE id=item AND org=home AND revoked IS NULL;
   IF NOT FOUND THEN RAISE EXCEPTION 'invitation unavailable'; END IF;
 END IF;
 INSERT INTO postral.audit(org,actor,action,target) VALUES(tenant,person,'team.'||operation,item::text);
 RETURN item;
END $$;
COMMIT;
