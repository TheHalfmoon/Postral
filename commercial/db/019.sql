-- Atomic self-service closure of a single, unshared, unpaid local trial.
-- Called only by the authenticated backend after password re-entry.
BEGIN;
CREATE FUNCTION postral.close_trial(tenant text, person text) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
 PERFORM 1 FROM public."Organization" WHERE id=tenant AND "deletedAt" IS NULL
   AND "paymentId" IS NULL FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM public."User" WHERE id=person AND activated AND "deletedAt" IS NULL
   AND "providerName"='LOCAL' AND password IS NOT NULL AND NOT "isSuperAdmin"
   AND account IS NULL AND NOT "connectedAccount" FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM public."UserOrganization" WHERE "organizationId"=tenant OR "userId"=person FOR UPDATE;
 IF postral.member_role(tenant,person) IS DISTINCT FROM 'SUPERADMIN' OR
    (SELECT count(*) FROM public."UserOrganization" WHERE "organizationId"=tenant OR "userId"=person)<>1
 THEN RETURN false; END IF;
 PERFORM 1 FROM postral.contract WHERE org=tenant AND state='trial' AND cycle='trial'
   AND sequence=0 AND provider IS NULL AND external_id IS NULL FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM postral.space WHERE org=tenant FOR UPDATE;
 PERFORM 1 FROM public."Integration" WHERE "organizationId"=tenant FOR UPDATE;
 PERFORM 1 FROM public."Post" WHERE "organizationId"=tenant FOR UPDATE;
 PERFORM 1 FROM public."Media" WHERE "organizationId"=tenant FOR UPDATE;
 -- Unknown billing, external storage or outbound work needs explicit reconciliation.
 IF EXISTS(SELECT FROM postral.history WHERE org=tenant AND (provider<>'internal' OR kind<>'trial'))
    OR EXISTS(SELECT FROM postral.workspace_invite WHERE org=tenant OR issuer=person OR recipient=person)
    OR EXISTS(SELECT FROM postral.draft_attempt WHERE org=tenant AND completed_at IS NULL AND failed_at IS NULL)
    OR EXISTS(SELECT FROM postral.delivery WHERE org=tenant)
    OR EXISTS(SELECT FROM postral.delivery_archive WHERE org=tenant)
    OR EXISTS(SELECT FROM postral.dispatch WHERE org=tenant)
    OR EXISTS(SELECT FROM postral.mastodon_grant WHERE org=tenant)
    OR EXISTS(SELECT FROM public."Integration" WHERE "organizationId"=tenant AND
      (token<>'' OR "refreshToken" IS NOT NULL OR "customerId" IS NOT NULL OR "inBetweenSteps"))
    OR EXISTS(SELECT FROM public."Post" p WHERE p."organizationId"=tenant AND
      (p.state<>'DRAFT' OR p."releaseId" IS NOT NULL OR p."releaseURL" IS NOT NULL OR p."publishedAt" IS NOT NULL
       OR p."submittedForOrganizationId" IS NOT NULL OR NOT EXISTS(
         SELECT FROM postral.draft_request r WHERE (r.org,r.post,r.actor,r.channel)=(tenant,p.id,person,p."integrationId"))))
    OR EXISTS(SELECT FROM public."Media" m WHERE m."organizationId"=tenant AND NOT EXISTS(
      SELECT FROM postral.workspace_media w WHERE (w.org,w.media,w.actor)=(tenant,m.id,person)))
    OR EXISTS(SELECT FROM public.mastra_ai_spans WHERE "resourceId" IN (tenant,person) OR "organizationId" IN (tenant,person) OR "userId" IN (tenant,person))
    OR EXISTS(SELECT FROM public.mastra_messages WHERE "resourceId" IN (tenant,person))
    OR EXISTS(SELECT FROM public.mastra_resources WHERE id IN (tenant,person))
    OR EXISTS(SELECT FROM public.mastra_scorers WHERE "resourceId" IN (tenant,person) OR "organizationId" IN (tenant,person))
    OR EXISTS(SELECT FROM public.mastra_threads WHERE "resourceId" IN (tenant,person))
    OR EXISTS(SELECT FROM public.mastra_workflow_snapshot WHERE "resourceId" IN (tenant,person))
    OR EXISTS(SELECT FROM public.mastra_dataset_items WHERE "organizationId" IN (tenant,person))
    OR EXISTS(SELECT FROM public.mastra_datasets WHERE "organizationId" IN (tenant,person))
    OR EXISTS(SELECT FROM public.mastra_experiment_results WHERE "organizationId" IN (tenant,person))
    OR EXISTS(SELECT FROM public.mastra_experiments WHERE "organizationId" IN (tenant,person))
    OR EXISTS(SELECT FROM public.mastra_favorites WHERE "userId" IN (tenant,person))
    OR EXISTS(SELECT FROM public.mastra_notifications WHERE "resourceId" IN (tenant,person))
    OR EXISTS(SELECT FROM public.mastra_observational_memory WHERE "resourceId" IN (tenant,person))
    OR EXISTS(SELECT FROM public.mastra_scorer_definitions WHERE "organizationId" IN (tenant,person))
    -- Refuse retained application relationships outside the supported trial.
    OR EXISTS(SELECT FROM public."Tags" WHERE "orgId"=tenant)
    OR EXISTS(SELECT FROM public."TagsPosts" WHERE "postId" IN (SELECT id FROM public."Post" WHERE "organizationId"=tenant))
    OR EXISTS(SELECT FROM public."User" WHERE "pictureId" IN (SELECT id FROM public."Media" WHERE "organizationId"=tenant))
    OR EXISTS(SELECT FROM public."UsedCodes" WHERE "orgId"=tenant)
    OR EXISTS(SELECT FROM public."GitHub" WHERE "organizationId"=tenant)
    OR EXISTS(SELECT FROM public."ItemUser" WHERE "userId"=person)
    OR EXISTS(SELECT FROM public."SocialMediaAgency" WHERE "userId"=person)
    OR EXISTS(SELECT FROM public."SocialMediaAgency" WHERE "logoId" IN (SELECT id FROM public."Media" WHERE "organizationId"=tenant))
    OR EXISTS(SELECT FROM public."Credits" WHERE "organizationId"=tenant)
    OR EXISTS(SELECT FROM public."Clipping" WHERE "organizationId"=tenant)
    OR EXISTS(SELECT FROM public."Subscription" WHERE "organizationId"=tenant)
    OR EXISTS(SELECT FROM public."Customer" WHERE "orgId"=tenant)
    OR EXISTS(SELECT FROM public."Signatures" WHERE "organizationId"=tenant)
    OR EXISTS(SELECT FROM public."Comments" WHERE "organizationId"=tenant)
    OR EXISTS(SELECT FROM public."Comments" WHERE "userId"=person)
    OR EXISTS(SELECT FROM public."Comments" WHERE "postId" IN (SELECT id FROM public."Post" WHERE "organizationId"=tenant))
    OR EXISTS(SELECT FROM public."Post" WHERE "submittedForOrganizationId"=tenant)
    OR EXISTS(SELECT FROM public."Post" WHERE "organizationId"<>tenant AND "integrationId" IN (SELECT id FROM public."Integration" WHERE "organizationId"=tenant))
    OR EXISTS(SELECT FROM public."Post" WHERE "parentPostId" IN (SELECT id FROM public."Post" WHERE "organizationId"=tenant))
    OR EXISTS(SELECT FROM public."MessagesGroup" WHERE "buyerOrganizationId"=tenant)
    OR EXISTS(SELECT FROM public."MessagesGroup" WHERE "buyerId"=person)
    OR EXISTS(SELECT FROM public."MessagesGroup" WHERE "sellerId"=person)
    OR EXISTS(SELECT FROM public."PayoutProblems" WHERE "userId"=person)
    OR EXISTS(SELECT FROM public."PayoutProblems" WHERE "postId" IN (SELECT id FROM public."Post" WHERE "organizationId"=tenant))
    OR EXISTS(SELECT FROM public."Orders" WHERE "buyerId"=person)
    OR EXISTS(SELECT FROM public."Orders" WHERE "sellerId"=person)
    OR EXISTS(SELECT FROM public."OrderItems" WHERE "integrationId" IN (SELECT id FROM public."Integration" WHERE "organizationId"=tenant))
    OR EXISTS(SELECT FROM public."Plugs" WHERE "organizationId"=tenant)
    OR EXISTS(SELECT FROM public."Plugs" WHERE "integrationId" IN (SELECT id FROM public."Integration" WHERE "organizationId"=tenant))
    OR EXISTS(SELECT FROM public."Automation" WHERE "organizationId"=tenant)
    OR EXISTS(SELECT FROM public."AutomationRun" WHERE "organizationId"=tenant)
    OR EXISTS(SELECT FROM public."ExisingPlugData" WHERE "integrationId" IN (SELECT id FROM public."Integration" WHERE "organizationId"=tenant))
    OR EXISTS(SELECT FROM public."IntegrationsWebhooks" WHERE "integrationId" IN (SELECT id FROM public."Integration" WHERE "organizationId"=tenant))
    OR EXISTS(SELECT FROM public."Webhooks" WHERE "organizationId"=tenant)
    OR EXISTS(SELECT FROM public."AutoPost" WHERE "organizationId"=tenant)
    OR EXISTS(SELECT FROM public."Sets" WHERE "organizationId"=tenant)
    OR EXISTS(SELECT FROM public."ThirdParty" WHERE "organizationId"=tenant)
    OR EXISTS(SELECT FROM public."Errors" WHERE "organizationId"=tenant)
    OR EXISTS(SELECT FROM public."Errors" WHERE "postId" IN (SELECT id FROM public."Post" WHERE "organizationId"=tenant))
    OR EXISTS(SELECT FROM public."OAuthApp" WHERE "organizationId"=tenant)
    OR EXISTS(SELECT FROM public."OAuthApp" WHERE "pictureId" IN (SELECT id FROM public."Media" WHERE "organizationId"=tenant))
    OR EXISTS(SELECT FROM public."OAuthAuthorization" WHERE "organizationId"=tenant)
    OR EXISTS(SELECT FROM public."OAuthAuthorization" WHERE "userId"=person)
 THEN RETURN false; END IF;

 DELETE FROM public."Post" WHERE "organizationId"=tenant;
 DELETE FROM postral.draft_request WHERE org=tenant;
 DELETE FROM public."Media" WHERE "organizationId"=tenant;
 DELETE FROM public."Integration" WHERE "organizationId"=tenant;
 DELETE FROM public."Notifications" WHERE "organizationId"=tenant;
 DELETE FROM postral.contract WHERE org=tenant;
 DELETE FROM postral.team_address WHERE actor=person;
 DELETE FROM public."UserOrganization" WHERE "organizationId"=tenant AND "userId"=person;
 UPDATE public."Organization" SET name='Deleted workspace',description=NULL,"apiKey"=NULL,
    "deletedAt"=now(),"updatedAt"=now() WHERE id=tenant;
 UPDATE public."User" SET email='deleted-'||gen_random_uuid()::text||'@example.invalid',
    password=NULL,activated=false,name=NULL,"lastName"=NULL,bio=NULL,"providerId"=NULL,
    "pictureId"=NULL,"inviteId"=NULL,account=NULL,ip=NULL,agent=NULL,timezone=0,"timezoneName"=NULL,
    "connectedAccount"=false,"sendSuccessEmails"=false,"sendFailureEmails"=false,
    "sendStreakEmails"=false,"sendInfoEmails"=false,"sessionsValidAfter"=now(),
    "deletedAt"=now(),"updatedAt"=now() WHERE id=person;
 DELETE FROM postral.audit WHERE org=tenant;
 INSERT INTO postral.audit(org,actor,action) VALUES(tenant,person,'account-closed');
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION postral.close_trial(text,text) FROM PUBLIC;

-- Protect against old activation links, delayed profile updates and signed
-- team invitations trying to recreate a closed account after the commit.
CREATE FUNCTION postral.protect_closed_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD."deletedAt" IS NOT NULL AND EXISTS(
   SELECT FROM postral.audit WHERE action='account-closed' AND
    ((TG_TABLE_NAME='User' AND actor=OLD.id) OR (TG_TABLE_NAME='Organization' AND org=OLD.id))
 ) THEN RAISE EXCEPTION 'account closed' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER closed_identity BEFORE UPDATE ON public."User"
 FOR EACH ROW EXECUTE FUNCTION postral.protect_closed_identity();
CREATE TRIGGER closed_tenant BEFORE UPDATE ON public."Organization"
 FOR EACH ROW EXECUTE FUNCTION postral.protect_closed_identity();

CREATE FUNCTION postral.require_live_membership() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM 1 FROM public."Organization" WHERE id=NEW."organizationId" AND "deletedAt" IS NULL FOR KEY SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'organization unavailable' USING ERRCODE='23514'; END IF;
 PERFORM 1 FROM public."User" WHERE id=NEW."userId" AND "deletedAt" IS NULL FOR KEY SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'user unavailable' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER live_membership BEFORE INSERT OR UPDATE ON public."UserOrganization"
 FOR EACH ROW EXECUTE FUNCTION postral.require_live_membership();
-- A foreign key alone accepts a deleted parent. Synchronize queued
-- credential and content writes with the closure lock. The checks run
-- before insertion, so no live child can attach to a closed trial.
CREATE FUNCTION postral.require_live_tenant() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM 1 FROM public."Organization" WHERE id=NEW."organizationId" AND "deletedAt" IS NULL FOR KEY SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'organization unavailable' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER live_authorization BEFORE INSERT OR UPDATE ON public."OAuthAuthorization"
 FOR EACH ROW EXECUTE FUNCTION postral.require_live_membership();
DO $$
DECLARE relation_name text;
BEGIN
 FOREACH relation_name IN ARRAY ARRAY['Subscription','Post','Integration','Media','OAuthApp','ThirdParty',
    'GitHub','Automation','AutomationRun','Webhooks','AutoPost','Notifications','Comments','Errors']
 LOOP
   EXECUTE format('CREATE TRIGGER live_tenant BEFORE INSERT OR UPDATE ON public.%I
     FOR EACH ROW EXECUTE FUNCTION postral.require_live_tenant()',relation_name);
 END LOOP;
END $$;
COMMIT;
