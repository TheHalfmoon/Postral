-- Schedule, review and edit all lock in the same order. Do not hold a
-- shared Organization lock while waiting for the Post's scheduler.
BEGIN;
CREATE FUNCTION postral.lock_owner_draft(tenant text, person text, sid uuid, item text, target text)
RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
 IF postral.member_role(tenant,person) IS DISTINCT FROM 'SUPERADMIN' OR NOT EXISTS(
   SELECT FROM postral.member WHERE org=tenant AND space=sid AND actor=person AND level='owner'
 ) THEN RAISE EXCEPTION 'workspace owner required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public."Post" WHERE id=item AND "organizationId"=tenant
   AND "integrationId"=target AND state='DRAFT' AND "deletedAt" IS NULL FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM public."Integration" WHERE id=target AND "organizationId"=tenant FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF NOT postral.owner_at(tenant,person,sid) THEN
   RAISE EXCEPTION 'workspace owner required' USING ERRCODE='42501';
 END IF;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION postral.lock_owner_draft(text,text,uuid,text,text) FROM PUBLIC;

CREATE OR REPLACE FUNCTION postral.review_text(tenant text, person text, sid uuid, bid uuid,
 item text, target text, version_seen text, approved boolean)
RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE rev timestamp;
BEGIN
 IF NOT postral.lock_owner_draft(tenant,person,sid,item,target) THEN
   RAISE EXCEPTION 'refresh draft before review';
 END IF;
 SELECT d.revision_time INTO rev FROM postral.text_draft d
 JOIN public."Post" p ON p.id=d.post
 JOIN public."Integration" i ON i.id=d.channel
 WHERE (d.org,d.space,d.brand,d.channel,d.post,d.revision)=(tenant,sid,bid,target,item,version_seen)
 FOR UPDATE OF p FOR SHARE OF i;
 IF NOT FOUND THEN RAISE EXCEPTION 'refresh draft before review'; END IF;
 PERFORM postral.decide(tenant,person,sid,bid,item,rev,approved);
 RETURN approved;
END $$;
REVOKE ALL ON FUNCTION postral.review_text(text,text,uuid,uuid,text,text,text,boolean) FROM PUBLIC;
COMMIT;
