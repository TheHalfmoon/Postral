-- Cloud only, after 003.sql. Admission records an intent, never a delivery.
-- A future worker must revalidate the exact revision, scope and entitlement
-- before adopting a hold. This migration does not start a workflow.
BEGIN;
ALTER TABLE postral.review ADD CONSTRAINT review_scope
 UNIQUE(org,space,brand,channel,post,revision);
CREATE TABLE postral.dispatch (
 org text NOT NULL, space uuid NOT NULL, brand uuid NOT NULL, channel text NOT NULL,
 post text NOT NULL, revision timestamp(3) NOT NULL, actor text NOT NULL,
 publish_at timestamptz(3) NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 status text NOT NULL DEFAULT 'held' CHECK(status='held'),
 PRIMARY KEY(post,revision),
 FOREIGN KEY(org,space,brand,channel,post,revision)
   REFERENCES postral.review(org,space,brand,channel,post,revision) ON DELETE CASCADE,
 CHECK(isfinite(publish_at) AND publish_at>created_at)
);
CREATE INDEX dispatch_calendar ON postral.dispatch(org,publish_at,post);

-- The caller also checks active organization membership. Keep a held row
-- visible to its workspace owner when the channel needs reconnecting.
CREATE VIEW postral.owner_channel AS
 SELECT cb.org, cb.space, cb.brand, cb.channel, m.actor, s.name AS space_name,
        b.name AS brand_name, i.name AS channel_name, i."providerIdentifier" AS provider,
        (i.type='social' AND NOT i.disabled AND NOT i."refreshNeeded"
         AND NOT i."inBetweenSteps" AND i."deletedAt" IS NULL) AS available
 FROM postral.channel_brand cb
 JOIN public."Integration" i ON (i."organizationId",i.id)=(cb.org,cb.channel)
 JOIN postral.brand b ON (b.org,b.space,b.id)=(cb.org,cb.space,cb.brand)
 JOIN postral.space s ON (s.org,s.id)=(cb.org,cb.space)
 JOIN postral.member m ON m.org=cb.org AND m.space=cb.space AND m.level='owner';

CREATE FUNCTION postral.schedule_text(tenant text, person text, sid uuid, bid uuid,
 item text, target text, version_seen text, date_seen text)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE rev timestamp; instant timestamptz; result jsonb;
BEGIN
 IF postral.member_role(tenant,person) IS DISTINCT FROM 'SUPERADMIN' OR NOT EXISTS(
   SELECT FROM postral.member WHERE org=tenant AND space=sid AND actor=person AND level='owner'
 ) THEN RAISE EXCEPTION 'workspace owner required' USING ERRCODE='42501'; END IF;

 -- Lock the parent before inspecting replies or the current revision. A
 -- concurrent edit or second admission must finish before the fresh read.
 PERFORM 1 FROM public."Post" WHERE id=item AND "organizationId"=tenant
   AND "integrationId"=target AND state='DRAFT' AND "deletedAt" IS NULL FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'refresh draft before scheduling'; END IF;
 -- Match the channel -> quota lock order of enforce_schedule. Take the
 -- admission lock before owner_at to avoid concurrent share-lock upgrades.
 PERFORM 1 FROM public."Integration" WHERE id=target AND "organizationId"=tenant FOR SHARE;
 PERFORM 1 FROM public."Organization" WHERE id=tenant FOR NO KEY UPDATE;
 IF NOT postral.owner_at(tenant,person,sid) THEN
   RAISE EXCEPTION 'workspace owner required' USING ERRCODE='42501';
 END IF;

 -- The existing trigger checks the matching affirmative decision, reviewer
 -- membership, binding and remaining quota. Never rewrite content or date.
 UPDATE public."Post" p SET state='QUEUE'
 FROM postral.text_draft d JOIN postral.owner_channel c
   ON (c.org,c.space,c.brand,c.channel)=(d.org,d.space,d.brand,d.channel)
 WHERE p.id=d.post AND p."organizationId"=tenant AND p.state='DRAFT'
   AND c.actor=person AND c.available
   AND (d.org,d.space,d.brand,d.channel,d.post,d.revision,d.publish_date)=
       (tenant,sid,bid,target,item,version_seen,date_seen)
 RETURNING p."updatedAt",p."publishDate" AT TIME ZONE 'UTC' INTO rev,instant;
 IF NOT FOUND OR instant<=clock_timestamp() THEN
   RAISE EXCEPTION 'a current reviewed draft with a future date is required';
 END IF;
 INSERT INTO postral.dispatch(org,space,brand,channel,post,revision,actor,publish_at)
 VALUES(tenant,sid,bid,target,item,rev,person,instant)
 RETURNING jsonb_build_object('id',post,'revision',version_seen,'channelId',channel,
   'spaceId',space,'brandId',brand,'publishDate',date_seen,'state','QUEUE','dispatch',status)
 INTO result;
 INSERT INTO postral.audit(org,actor,action,target) VALUES(tenant,person,'scheduled',item);
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION postral.schedule_text(text,text,uuid,uuid,text,text,text,text) FROM PUBLIC;
COMMIT;
