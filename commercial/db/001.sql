-- Apply once to a dedicated Cloud database after the acquired Prisma schema.
-- Installing this migration opts the entire database into Cloud admission.
-- Do not install on Community databases or as a default Prisma startup step.
BEGIN;
CREATE SCHEMA postral;
CREATE TABLE postral.catalog (
 version text PRIMARY KEY,
 body jsonb NOT NULL CHECK((body->>'version'=version) IS TRUE)
);
CREATE TABLE postral.contract (
 org text PRIMARY KEY REFERENCES public."Organization"(id) ON DELETE CASCADE,
 version text NOT NULL REFERENCES postral.catalog,
 plan text NOT NULL, state text NOT NULL CHECK(state IN ('trial','active','grace','ending','cancelled')),
 cycle text NOT NULL CHECK(cycle IN ('trial','monthly','annual')),
 starts timestamptz NOT NULL, ends timestamptz NOT NULL, trial_end timestamptz NOT NULL,
 provider text, external_id text, sequence bigint NOT NULL DEFAULT 0,
 admissions bigint NOT NULL DEFAULT 0,
 UNIQUE(provider,external_id), CHECK(ends>=starts), CHECK((provider IS NULL)=(external_id IS NULL))
);
CREATE TABLE postral.history (
 org text NOT NULL REFERENCES postral.contract ON DELETE CASCADE,
 provider text NOT NULL, event_id text NOT NULL, seq bigint NOT NULL,
 kind text NOT NULL, details jsonb NOT NULL, at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(provider,event_id), UNIQUE(org,seq)
);
CREATE TABLE postral.space (
 org text NOT NULL REFERENCES postral.contract ON DELETE CASCADE,
 id uuid NOT NULL DEFAULT gen_random_uuid(), name text NOT NULL CHECK(length(btrim(name)) BETWEEN 1 AND 80),
 PRIMARY KEY(org,id), UNIQUE(org,name)
);
CREATE TABLE postral.member (
 org text NOT NULL, space uuid NOT NULL, actor text NOT NULL,
 level text NOT NULL CHECK(level IN ('owner','editor','reader')),
 PRIMARY KEY(org,space,actor), FOREIGN KEY(org,space) REFERENCES postral.space ON DELETE CASCADE,
 FOREIGN KEY(actor,org) REFERENCES public."UserOrganization"("userId","organizationId") ON DELETE CASCADE
);
CREATE TABLE postral.brand (
 org text NOT NULL, space uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(),
 name text NOT NULL CHECK(length(btrim(name)) BETWEEN 1 AND 80),
 PRIMARY KEY(org,space,id), UNIQUE(org,space,name),
 FOREIGN KEY(org,space) REFERENCES postral.space ON DELETE CASCADE
);
CREATE TABLE postral.audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, org text NOT NULL, actor text NOT NULL,
 action text NOT NULL, target text, at timestamptz NOT NULL DEFAULT clock_timestamp()
);
-- First registration creates one brand. Never guess a target when a tenant
-- has multiple brands. Assign those channels explicitly before approval.
CREATE TABLE postral.channel_brand (
 channel text PRIMARY KEY REFERENCES public."Integration"(id) ON DELETE CASCADE,
 org text NOT NULL, space uuid NOT NULL, brand uuid NOT NULL,
 FOREIGN KEY(org,space,brand) REFERENCES postral.brand ON DELETE CASCADE
);
CREATE TABLE postral.review (
 org text NOT NULL, space uuid NOT NULL, brand uuid NOT NULL,
 post text NOT NULL REFERENCES public."Post"(id) ON DELETE CASCADE,
 channel text NOT NULL, revision timestamp(3) NOT NULL, reviewer text NOT NULL, decision boolean NOT NULL,
 at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(post,revision), FOREIGN KEY(org,space,brand) REFERENCES postral.brand ON DELETE CASCADE
);
CREATE FUNCTION postral.member_role(tenant text, person text) RETURNS text LANGUAGE sql STABLE AS $$
 SELECT m.role::text FROM public."UserOrganization" m JOIN public."User" u ON u.id=m."userId"
 JOIN public."Organization" o ON o.id=m."organizationId"
 WHERE u.id=person AND m."organizationId"=tenant AND NOT m.disabled AND u.activated
 AND u."deletedAt" IS NULL AND o."deletedAt" IS NULL
$$;
CREATE FUNCTION postral.start_trial(tenant text, person text, edition text, title text)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE cfg jsonb; t timestamptz; expiry timestamptz; sid uuid; tier text;
BEGIN
 PERFORM 1 FROM public."Organization" WHERE id=tenant FOR UPDATE;
 IF postral.member_role(tenant,person) IS DISTINCT FROM 'SUPERADMIN' THEN
   RAISE EXCEPTION 'owner required' USING ERRCODE='42501';
 END IF;
 IF EXISTS(SELECT FROM postral.contract WHERE org=tenant) THEN
   SELECT space INTO sid FROM postral.member WHERE org=tenant AND actor=person AND level='owner' ORDER BY space LIMIT 1;
   IF sid IS NULL THEN RAISE EXCEPTION 'trial already used'; END IF;
   RETURN sid;
 END IF;
 IF EXISTS(SELECT FROM public."Subscription" WHERE "organizationId"=tenant) OR
    EXISTS(SELECT FROM public."Organization" WHERE id=tenant AND "paymentId" IS NOT NULL)
 THEN RAISE EXCEPTION 'legacy contract review required'; END IF;
 SELECT body INTO STRICT cfg FROM postral.catalog WHERE version=edition;
 t:=clock_timestamp(); tier:=cfg->>'trialPlan'; expiry:=t+(cfg->>'trialDays')::int * interval '24 hours';
 IF (cfg#>>ARRAY['plans',tier,'limits','channels'])::int IS NULL OR NOT (expiry>t) THEN RAISE EXCEPTION 'catalog'; END IF;
 INSERT INTO postral.contract(org,version,plan,state,cycle,starts,ends,trial_end)
 VALUES(tenant,edition,tier,'trial','trial',t,expiry,expiry);
 INSERT INTO postral.history(org,provider,event_id,seq,kind,details)
 VALUES(tenant,'internal',tenant,0,'trial',jsonb_build_object('plan',tier,'ends',expiry));
 INSERT INTO postral.space(org,name) VALUES(tenant,btrim(title)) RETURNING id INTO sid;
 INSERT INTO postral.member VALUES(tenant,sid,person,'owner');
 INSERT INTO postral.brand(org,space,name) VALUES(tenant,sid,btrim(title));
 INSERT INTO postral.audit(org,actor,action,target) VALUES(tenant,person,'trial',sid::text);
 RETURN sid;
END $$;
CREATE FUNCTION postral.capacity(tenant text, resource text) RETURNS int LANGUAGE sql VOLATILE AS $$
 SELECT coalesce((SELECT (c.body#>>ARRAY['plans',s.plan,'limits',resource])::int
 FROM postral.contract s JOIN postral.catalog c USING(version)
 JOIN public."Organization" o ON o.id=s.org AND o."deletedAt" IS NULL
 WHERE s.org=tenant AND s.state IN ('trial','active','ending','grace')
 AND clock_timestamp()>=s.starts AND clock_timestamp()<s.ends),0)
$$;
-- The event boundary is deliberately internal. No webhook accepts this payload.
CREATE FUNCTION postral.apply_event(tenant text, source text, eid text, n bigint, payload jsonb)
RETURNS text LANGUAGE plpgsql AS $$
DECLARE oldrow postral.contract%ROWTYPE; seen postral.history%ROWTYPE; cfg jsonb; action text:=payload->>'kind';
 t timestamptz; until_at timestamptz; tier text; cadence text; ext text:=payload->>'subscription';
BEGIN
 IF source IS DISTINCT FROM 'fixture' OR nullif(btrim(eid),'') IS NULL OR nullif(btrim(ext),'') IS NULL
 THEN RAISE EXCEPTION 'sandbox event required'; END IF;
 SELECT * INTO STRICT oldrow FROM postral.contract WHERE org=tenant FOR UPDATE;
 t:=clock_timestamp();
 SELECT * INTO seen FROM postral.history WHERE provider=source AND event_id=eid;
 IF FOUND THEN
   IF (seen.org,seen.seq,seen.details) IS DISTINCT FROM (tenant,n,payload) THEN RAISE EXCEPTION 'conflicting event'; END IF;
   RETURN 'duplicate';
 END IF;
 IF oldrow.provider IS NOT NULL AND (source,ext) IS DISTINCT FROM (oldrow.provider,oldrow.external_id)
 THEN RAISE EXCEPTION 'provider ownership'; END IF;
 IF n IS DISTINCT FROM oldrow.sequence+1 THEN RAISE EXCEPTION 'reconciliation required'; END IF;
 SELECT body INTO STRICT cfg FROM postral.catalog WHERE version=oldrow.version;
 IF action IN ('activate','change','renew') THEN
   IF (action='activate' AND oldrow.state NOT IN ('trial','cancelled'))
      OR (action='change' AND (oldrow.state<>'active' OR oldrow.ends<=t))
      OR (action='renew' AND oldrow.state NOT IN ('active','grace'))
   THEN RAISE EXCEPTION 'invalid transition'; END IF;
   tier:=payload->>'plan'; cadence:=payload->>'cycle'; until_at:=(payload->>'ends')::timestamptz;
   IF tier IS NULL OR cadence IS NULL OR cadence NOT IN ('monthly','annual') OR
      coalesce((cfg#>>ARRAY['plans',tier,'limits','channels'])::int,0)<=0 OR
      coalesce((cfg#>>ARRAY['plans',tier,cadence||'Cents'])::int,0)<=0 OR
      until_at IS NULL OR NOT isfinite(until_at) OR until_at<=t OR
      (action='change' AND (cadence<>oldrow.cycle OR until_at<>oldrow.ends)) OR
      (action='renew' AND (tier<>oldrow.plan OR cadence<>oldrow.cycle OR until_at<=oldrow.ends))
   THEN RAISE EXCEPTION 'unpriced plan or invalid period'; END IF;
   UPDATE postral.contract SET plan=tier,cycle=cadence,state='active',ends=until_at WHERE org=tenant;
 ELSIF action='failed' AND oldrow.state='active' THEN
   -- A delayed failure never restarts grace from the time of receipt.
   UPDATE postral.contract SET state='grace',
    ends=oldrow.ends+(cfg->>'graceDays')::int * interval '24 hours' WHERE org=tenant;
 ELSIF action='cancel_at_end' AND oldrow.state IN ('active','trial') AND oldrow.ends>t THEN
   UPDATE postral.contract SET state='ending' WHERE org=tenant;
 ELSIF action='resume' AND oldrow.state='ending' AND oldrow.ends>t THEN
   UPDATE postral.contract SET state=CASE WHEN cycle='trial' THEN 'trial' ELSE 'active' END WHERE org=tenant;
 ELSIF action='cancel' AND oldrow.state<>'cancelled' THEN
   UPDATE postral.contract SET state='cancelled',ends=least(t,oldrow.ends) WHERE org=tenant;
 ELSIF action='refund' AND oldrow.provider=source AND oldrow.cycle<>'trial' AND (payload->>'amountCents')::int>0 THEN
   NULL; -- Refund records alone do not grant or revoke usage.
 ELSE RAISE EXCEPTION 'unsupported transition'; END IF;
 INSERT INTO postral.history(org,provider,event_id,seq,kind,details) VALUES(tenant,source,eid,n,action,payload);
 UPDATE postral.contract SET sequence=n,provider=source,external_id=ext WHERE org=tenant;
 RETURN 'applied';
END $$;
REVOKE ALL ON FUNCTION postral.apply_event(text,text,text,bigint,jsonb) FROM PUBLIC;

-- Lock in the same order for both quotas. Changing the contract row forces
-- a stale repeatable-read snapshot to retry instead of counting old rows.
CREATE FUNCTION postral.admit(tenant text, resource text) RETURNS int LANGUAGE plpgsql AS $$
DECLARE maximum int;
BEGIN
 PERFORM 1 FROM public."Organization" WHERE id=tenant AND "deletedAt" IS NULL FOR NO KEY UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'inactive tenant' USING ERRCODE='23514'; END IF;
 UPDATE postral.contract SET admissions=admissions+1 WHERE org=tenant;
 IF NOT FOUND THEN RAISE EXCEPTION 'contract required' USING ERRCODE='23514'; END IF;
 maximum:=postral.capacity(tenant,resource);
 IF maximum<=0 THEN RAISE EXCEPTION 'inactive entitlement' USING ERRCODE='23514'; END IF;
 RETURN maximum;
END $$;

CREATE FUNCTION postral.enforce_channel() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE used int; maximum int;
BEGIN
 IF TG_OP='UPDATE' AND (OLD."organizationId",OLD."internalId",OLD."providerIdentifier") IS DISTINCT FROM
                        (NEW."organizationId",NEW."internalId",NEW."providerIdentifier")
 THEN RAISE EXCEPTION 'channel identity changed' USING ERRCODE='23514'; END IF;
 -- Permit disconnection and cleanup after expiry. A channel awaiting refresh
 -- still occupies its slot, matching the Cloud overview. Token rotation is free.
 IF NEW."deletedAt" IS NOT NULL OR (TG_OP='UPDATE' AND NEW.disabled) THEN RETURN NEW; END IF;
 maximum:=postral.admit(NEW."organizationId",'channels');
 IF NEW.disabled OR (TG_OP='UPDATE' AND NOT OLD.disabled AND OLD."deletedAt" IS NULL) THEN RETURN NEW; END IF;
 SELECT count(*) INTO used FROM public."Integration" WHERE "organizationId"=NEW."organizationId"
 AND id<>NEW.id AND NOT disabled AND "deletedAt" IS NULL;
 IF used>=maximum THEN RAISE EXCEPTION 'channel limit reached' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER postral_channel BEFORE INSERT OR UPDATE OF disabled,"deletedAt","organizationId","internalId","providerIdentifier"
 ON public."Integration" FOR EACH ROW EXECUTE FUNCTION postral.enforce_channel();

CREATE FUNCTION postral.bind_channel() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO postral.channel_brand(channel,org,space,brand)
 SELECT NEW.id,b.org,b.space,b.id FROM postral.brand b
 WHERE b.org=NEW."organizationId" AND (SELECT count(*) FROM postral.brand WHERE org=b.org)=1;
 RETURN NEW;
END $$;
CREATE TRIGGER postral_channel_brand AFTER INSERT ON public."Integration"
 FOR EACH ROW EXECUTE FUNCTION postral.bind_channel();

CREATE FUNCTION postral.owner_at(tenant text, person text, sid uuid) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
 PERFORM 1 FROM postral.member m
 JOIN public."UserOrganization" uo ON uo."userId"=m.actor AND uo."organizationId"=m.org
 JOIN public."User" u ON u.id=m.actor
 JOIN public."Organization" o ON o.id=m.org
 WHERE m.org=tenant AND m.space=sid AND m.actor=person AND m.level='owner'
 AND uo.role='SUPERADMIN' AND NOT uo.disabled AND u.activated AND u."deletedAt" IS NULL
 AND o."deletedAt" IS NULL FOR SHARE OF m,uo,u,o;
 RETURN FOUND;
END $$;

CREATE FUNCTION postral.decide(tenant text, person text, sid uuid, bid uuid, item text, expected timestamp, ok boolean)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE target text;
BEGIN
 SELECT "integrationId" INTO target FROM public."Post" WHERE id=item AND "organizationId"=tenant AND state='DRAFT'
 AND "updatedAt"=expected AND "deletedAt" IS NULL FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'draft changed'; END IF;
 IF NOT postral.owner_at(tenant,person,sid) THEN RAISE EXCEPTION 'owner required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM postral.channel_brand cb JOIN public."Integration" i ON i.id=cb.channel
 WHERE cb.org=tenant AND cb.space=sid AND cb.brand=bid AND cb.channel=target AND i."organizationId"=tenant
 FOR SHARE OF cb;
 IF NOT FOUND THEN RAISE EXCEPTION 'brand mismatch' USING ERRCODE='23514'; END IF;
 INSERT INTO postral.review(org,space,brand,post,channel,revision,reviewer,decision)
 VALUES(tenant,sid,bid,item,target,expected,person,ok);
 INSERT INTO postral.audit(org,actor,action,target) VALUES(tenant,person,CASE WHEN ok THEN 'approved' ELSE 'returned' END,item);
END $$;

CREATE FUNCTION postral.enforce_schedule() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE tenant text:=NEW."organizationId"; used int; maximum int; reviewer_id text; sid uuid;
BEGIN
 IF TG_OP='UPDATE' AND OLD."organizationId"<>tenant THEN
   RAISE EXCEPTION 'post tenant changed' USING ERRCODE='23514';
 END IF;
 -- Every edit invalidates the former approval even at millisecond precision.
 -- Drafts may be retained and edited while billing or a channel is unavailable.
 IF NEW.state='DRAFT' THEN
   IF TG_OP='UPDATE' THEN
     NEW."updatedAt":=greatest(NEW."updatedAt",OLD."updatedAt"+interval '1 millisecond');
   END IF;
   IF TG_OP='INSERT' OR OLD."integrationId"<>NEW."integrationId" THEN
     PERFORM 1 FROM public."Integration" WHERE id=NEW."integrationId" AND "organizationId"=tenant;
     IF NOT FOUND THEN RAISE EXCEPTION 'foreign draft channel' USING ERRCODE='23514'; END IF;
   END IF;
   RETURN NEW;
 END IF;
 IF NEW.state<>'QUEUE' OR NEW."deletedAt" IS NOT NULL THEN RETURN NEW; END IF;
 -- Worker bookkeeping can update notes and receipts. Publication changes
 -- (including a new target or date) must return to draft for a new review.
 IF TG_OP='UPDATE' AND (
    OLD.id,OLD."integrationId",OLD."publishDate",OLD.content,OLD.delay,OLD."group",
    OLD.title,OLD.description,OLD."parentPostId",OLD."automationId",OLD.settings,OLD.image,OLD."intervalInDays"
 ) IS DISTINCT FROM (
    NEW.id,NEW."integrationId",NEW."publishDate",NEW.content,NEW.delay,NEW."group",
    NEW.title,NEW.description,NEW."parentPostId",NEW."automationId",NEW.settings,NEW.image,NEW."intervalInDays"
 ) THEN RAISE EXCEPTION 'reviewed fields changed' USING ERRCODE='23514'; END IF;
 IF TG_OP='UPDATE' AND OLD.state='QUEUE' AND OLD."deletedAt" IS NULL THEN RETURN NEW; END IF;
 -- Take the target lock first, consistent with an integration update.
 PERFORM 1 FROM public."Integration" WHERE id=NEW."integrationId" AND "organizationId"=tenant
 AND NOT disabled AND NOT "refreshNeeded" AND "deletedAt" IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'unavailable channel' USING ERRCODE='23514'; END IF;
 maximum:=postral.admit(tenant,'scheduled');
 IF TG_OP<>'UPDATE' OR OLD.state<>'DRAFT' OR OLD."deletedAt" IS NOT NULL
 THEN RAISE EXCEPTION 'approved draft required' USING ERRCODE='23514'; END IF;
 SELECT r.reviewer,r.space INTO reviewer_id,sid FROM postral.review r JOIN postral.channel_brand cb
 ON (cb.org,cb.space,cb.brand,cb.channel)=(r.org,r.space,r.brand,r.channel)
 WHERE r.org=tenant AND r.post=NEW.id AND r.channel=NEW."integrationId"
 AND r.revision=OLD."updatedAt" AND r.decision FOR SHARE OF r,cb;
 IF NOT FOUND OR NOT postral.owner_at(tenant,reviewer_id,sid) THEN
   RAISE EXCEPTION 'approved draft required' USING ERRCODE='23514';
 END IF;
 IF NEW."parentPostId" IS NOT NULL THEN
   PERFORM 1 FROM public."Post" WHERE id=NEW."parentPostId" AND "organizationId"=tenant
    AND "integrationId"=NEW."integrationId" AND state='QUEUE' AND "deletedAt" IS NULL;
   IF NOT FOUND THEN RAISE EXCEPTION 'unavailable parent' USING ERRCODE='23514'; END IF;
 ELSE
   SELECT count(*) INTO used FROM public."Post" WHERE "organizationId"=tenant AND id<>NEW.id
    AND state='QUEUE' AND "parentPostId" IS NULL AND "deletedAt" IS NULL;
   IF used>=maximum THEN RAISE EXCEPTION 'scheduled post limit reached' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER postral_schedule BEFORE INSERT OR UPDATE ON public."Post"
 FOR EACH ROW EXECUTE FUNCTION postral.enforce_schedule();
COMMIT;
