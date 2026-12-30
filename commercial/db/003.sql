-- Only individual text posts can be reviewed here. Do not expose the raw
-- settings document, credentials or unrelated client content in this view.
BEGIN;
CREATE VIEW postral.text_draft AS
 SELECT p.id AS post, p."organizationId" AS org, p."updatedAt" AS revision_time,
        to_char(p."updatedAt",'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS revision,
        to_char(p."publishDate",'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS publish_date,
        p.content, cb.channel, cb.space, cb.brand, s.name AS space_name, b.name AS brand_name,
        i.name AS channel_name, i."providerIdentifier" AS provider
 FROM public."Post" p
 JOIN public."Integration" i ON i.id=p."integrationId" AND i."organizationId"=p."organizationId"
 JOIN postral.channel_brand cb ON cb.channel=i.id AND cb.org=p."organizationId"
 JOIN postral.brand b ON (b.org,b.space,b.id)=(cb.org,cb.space,cb.brand)
 JOIN postral.space s ON (s.org,s.id)=(b.org,b.space)
 WHERE p.state='DRAFT' AND p."deletedAt" IS NULL AND p."parentPostId" IS NULL
 AND p."releaseId" IS NULL AND p."releaseURL" IS NULL AND p."publishedAt" IS NULL
 AND p."intervalInDays" IS NULL AND p."automationId" IS NULL AND p.delay=0
 AND p."submittedForOrderId" IS NULL AND p."submittedForOrganizationId" IS NULL
 AND coalesce(p.title,'')='' AND coalesce(p.description,'')=''
 AND coalesce(trim(p.image),'') IN ('','[]')
 AND coalesce(trim(p.settings),'') IN ('','{}','{"__type":'||to_json(i."providerIdentifier")::text||'}')
 AND NOT i.disabled AND NOT i."refreshNeeded" AND i."deletedAt" IS NULL
 AND length(trim(p.content)) BETWEEN 1 AND 20000
 AND NOT EXISTS(SELECT FROM public."Post" reply WHERE reply."parentPostId"=p.id AND reply."deletedAt" IS NULL);

CREATE FUNCTION postral.review_text(tenant text, person text, sid uuid, bid uuid,
 item text, target text, version_seen text, approved boolean)
RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE rev timestamp;
BEGIN
 IF NOT postral.owner_at(tenant,person,sid) THEN
   RAISE EXCEPTION 'workspace owner required' USING ERRCODE='42501';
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
