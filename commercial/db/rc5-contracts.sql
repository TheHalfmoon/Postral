-- RC5 schema contract tests for migrations 031..035.
-- Exercises multi-workspace/multi-brand profiles, templates, hashtags, evergreen
-- categories, draft revisions & restore, multi-step approval chains, ownership
-- transfer, media folders/derivatives/purge (DELTA-ERASE), enterprise/tax/grant
-- (DELTA-GRANT), cancellation feedback (DELTA-CANCEL), UTM attribution, retention
-- policies, support tickets, and single-scheduler-authority client pairing.
DO $$
DECLARE
  sid1 uuid; sid2 uuid; bid1 uuid; bid2 uuid;
  post_id text := 'rc5-contract-post';
  rev1 int; rev2 int; rev3 int;
  folder_id uuid;
  mid text := '00000000-0000-4000-8000-000000000331';
  gid uuid;
  utm_id uuid;
  pruned int;
  rev_summary jsonb;
  old_plan text; old_state text; old_ends timestamptz;
BEGIN
  -- 1. Multi-workspace & multi-brand creation + brand profile + assets (031.sql)
  SELECT plan, state, ends INTO old_plan, old_state, old_ends FROM postral.contract WHERE org='a';
  UPDATE postral.contract SET plan='business', state='active', ends=greatest(ends, clock_timestamp() + interval '30 days') WHERE org='a';
  SELECT id INTO sid1 FROM postral.space WHERE org='a' ORDER BY name LIMIT 1;
  sid2 := postral.create_space('a', 'owner', 'Client Studio Two');
  bid1 := postral.create_brand('a', 'owner', sid1, 'Riyadh Editorial');
  bid2 := postral.create_brand('a', 'owner', sid2, 'Second Brand');

  -- Non-owner must be denied workspace and brand creation
  BEGIN
    PERFORM postral.create_space('a', 'other', 'Unauthorized Space');
    RAISE EXCEPTION 'outsider created space';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  UPDATE postral.brand_profile
    SET identity_summary='Arabic and English editorial voice',
        brand_voice='Clear, calm, factual',
        ai_instructions='Never invent metrics or dates',
        default_locale='ar', default_timezone='Asia/Riyadh', regional_format='ar-SA'
    WHERE org='a' AND space=sid1 AND brand=bid1;

  INSERT INTO postral.content_template(org,space,brand,title,body,category)
    VALUES('a',sid1,bid1,'Release note','Summary of verified engineering changes','product');
  INSERT INTO postral.hashtag_group(org,space,brand,name,tags)
    VALUES('a',sid1,bid1,'Launch',ARRAY['#Postral','#Engineering']);
  INSERT INTO postral.content_category(org,space,brand,name,evergreen,recycle_days)
    VALUES('a',sid1,bid1,'Evergreen Tips',true,30);

  -- Invalid evergreen without recycle_days must fail check constraint
  BEGIN
    INSERT INTO postral.content_category(org,space,brand,name,evergreen,recycle_days)
      VALUES('a',sid1,bid1,'Broken Evergreen',true,NULL);
    RAISE EXCEPTION 'evergreen without recycle_days accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;

  -- 2. Immutable draft revisions, autosave & restore (031.sql)
  INSERT INTO public."Integration"(id,"internalId","organizationId",name,"providerIdentifier",type,token)
    VALUES('rc5-ch','rc5-ext','a','RC5 Channel','threads','social','fixture')
    ON CONFLICT (id) DO NOTHING;
  INSERT INTO postral.channel_brand(channel,org,space,brand)
    VALUES('rc5-ch','a',sid1,bid1) ON CONFLICT (channel) DO UPDATE SET brand=bid1, space=sid1;
  INSERT INTO public."Post"(id,"organizationId","integrationId",state,"publishDate",content,"group","updatedAt")
    VALUES(post_id,'a','rc5-ch','DRAFT',now()+interval '2 days','Initial copy','rc5-grp',now());

  rev1 := postral.save_draft_revision('a','owner',sid1,bid1,post_id,'Version one copy','{"__type":"threads"}'::jsonb,ARRAY[]::text[],true);
  rev2 := postral.save_draft_revision('a','owner',sid1,bid1,post_id,'Version two edited','{"__type":"threads"}'::jsonb,ARRAY[]::text[],false);
  IF rev1 <> 1 OR rev2 <> 2 THEN RAISE EXCEPTION 'unexpected revision numbers'; END IF;
  rev3 := postral.restore_draft_revision('a','owner',sid1,bid1,post_id,1);
  IF rev3 <> 3 THEN RAISE EXCEPTION 'restore did not append revision 3'; END IF;
  IF (SELECT content FROM public."Post" WHERE id=post_id) <> 'Version one copy' THEN
    RAISE EXCEPTION 'restored content mismatch';
  END IF;

  -- 3. Multi-step approval chains & reviewer-first enforcement (032.sql)
  INSERT INTO postral.approval_chain(org,space,require_reviewer,require_owner,require_attachment_lock)
    VALUES('a',sid1,true,true,true);
  DECLARE expected_ts timestamp(3);
  BEGIN
    SELECT "updatedAt" INTO expected_ts FROM public."Post" WHERE id=post_id;
    -- Step 2 before step 1 must fail when require_reviewer=true
    BEGIN
      PERFORM postral.decide_step('a','owner',sid1,bid1,post_id,expected_ts,2,true,'Skip reviewer',NULL);
      RAISE EXCEPTION 'owner bypassed required reviewer step';
    EXCEPTION WHEN check_violation THEN NULL; END;
    -- Step 1 then step 2 succeeds and records formal review
    PERFORM postral.decide_step('a','owner',sid1,bid1,post_id,expected_ts,1,true,'Reviewed copy',NULL);
    PERFORM postral.decide_step('a','owner',sid1,bid1,post_id,expected_ts,2,true,'Owner approved',NULL);
    IF NOT EXISTS(SELECT FROM postral.review WHERE org='a' AND post=post_id AND decision=true) THEN
      RAISE EXCEPTION 'approval chain did not commit review';
    END IF;
  END;

  -- 4. Media folders, derivatives and verified byte purge DELTA-ERASE (033.sql)
  INSERT INTO postral.media_folder(org,space,name) VALUES('a',sid1,'Campaign Q1') RETURNING id INTO folder_id;
  INSERT INTO public."Media"(id,name,path,"organizationId","fileSize","updatedAt")
    VALUES(mid,mid||'.webp','/commercial/media/'||mid,'a',16,now());
  INSERT INTO postral.workspace_media(org,space,media,actor,display_name,width,height,payload,digest)
    VALUES('a',sid1,mid,'owner','banner.webp',100,100,decode('52494646000000005745425000000000','hex'),
           sha256(decode('52494646000000005745425000000000','hex')));
  INSERT INTO postral.media_folder_item(org,space,media,folder) VALUES('a',sid1,mid,folder_id);
  INSERT INTO postral.media_derivative(org,space,media,preset,status,mime,width,height)
    VALUES('a',sid1,mid,'square_1x1','ready','image/webp',100,100);
  BEGIN
    PERFORM postral.purge_media('a','other',sid1,mid);
    RAISE EXCEPTION 'non-owner purged media';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  IF NOT postral.purge_media('a','owner',sid1,mid) THEN RAISE EXCEPTION 'purge_media returned false'; END IF;
  IF EXISTS(SELECT FROM public."Media" WHERE id=mid)
     OR EXISTS(SELECT FROM postral.workspace_media WHERE media=mid)
     OR EXISTS(SELECT FROM postral.media_derivative WHERE media=mid) THEN
    RAISE EXCEPTION 'DELTA-ERASE purge left residual media rows';
  END IF;

  -- 5. Enterprise, tax, granted subscription (DELTA-GRANT), cancellation feedback (DELTA-CANCEL), UTM & operator summary (034.sql)
  INSERT INTO public."User"(id,email,"providerName",timezone,"updatedAt","isSuperAdmin",activated)
    VALUES('rc5-op','rc5-op@example.invalid','LOCAL',0,now(),true,true);
  INSERT INTO postral.enterprise_contract(org,contract_ref,custom_channels,custom_members,custom_storage_gib,invoicing_mode,approved_by,starts_at,ends_at)
    VALUES('a','ENT-2027-001',250,40,500,'annual_invoice','rc5-op',now(),now()+interval '365 days');
  INSERT INTO postral.tax_profile(org,country_code,tax_scheme,rate_bps,tax_inclusive)
    VALUES('a','SA','zatca',1500,false);
  BEGIN
    PERFORM postral.grant_subscription('a','owner','agency',now()+interval '90 days','Unauthorized grant');
    RAISE EXCEPTION 'non-operator granted subscription';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  gid := postral.grant_subscription('a','rc5-op','agency',now()+interval '90 days','Engineering evaluation grant');
  IF gid IS NULL THEN RAISE EXCEPTION 'grant_subscription failed'; END IF;
  INSERT INTO postral.cancellation_feedback(org,actor,reason,detail,retention_offer_shown,retention_offer_accepted)
    VALUES('a','owner','temporary_pause','Seasonal campaign break',true,false);
  INSERT INTO postral.utm_campaign(org,space,brand,slug,utm_source,utm_medium,utm_campaign,landing_path)
    VALUES('a',sid1,bid1,'launch-ar','threads','social','rc5_launch','/ar/pricing') RETURNING id INTO utm_id;
  INSERT INTO postral.attribution_event(org,campaign,kind,value_cents)
    VALUES('a',utm_id,'click',0),('a',utm_id,'conversion',2900);
  rev_summary := postral.operator_revenue_summary('rc5-op');
  IF (rev_summary->>'grantedActive')::int < 1 OR (rev_summary->>'enterpriseContracts')::int < 1 THEN
    RAISE EXCEPTION 'operator revenue summary missing granted/enterprise counts';
  END IF;
  BEGIN
    PERFORM postral.operator_revenue_summary('owner');
    RAISE EXCEPTION 'non-operator read revenue summary';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  -- 6. Retention policy, support tickets and single local scheduler authority (035.sql)
  INSERT INTO postral.retention_policy(org,draft_days,media_days,analytics_days) VALUES('a',30,30,90);
  UPDATE postral.draft_revision SET created_at = now() - interval '45 days' WHERE post=post_id AND autosave=true;
  UPDATE postral.attribution_event SET occurred_at = now() - interval '120 days' WHERE org='a' AND campaign=utm_id AND kind='click';
  pruned := postral.apply_retention('a','owner');
  IF pruned <> 2 THEN RAISE EXCEPTION 'expected 2 pruned records (1 autosave + 1 aged attribution), got %', pruned; END IF;
  IF (SELECT count(*) FROM postral.attribution_event WHERE org='a' AND campaign=utm_id) <> 1 THEN
    RAISE EXCEPTION 'recent attribution event was unexpectedly pruned';
  END IF;
  INSERT INTO postral.support_ticket(org,requester,category,subject,redacted_ref)
    VALUES('a','owner','publishing','Delivery receipt confirmation','job-ref-001');
  INSERT INTO postral.client_pairing(org,actor,device_label,platform,token_digest,scheduler_authority)
    VALUES('a','owner','MacBook Desktop','desktop',sha256('token-1'::bytea),'local');
  -- Second active local scheduler authority for same org must be rejected
  BEGIN
    INSERT INTO postral.client_pairing(org,actor,device_label,platform,token_digest,scheduler_authority)
      VALUES('a','owner','Windows Desktop','desktop',sha256('token-2'::bytea),'local');
    RAISE EXCEPTION 'two active local scheduler authorities allowed';
  EXCEPTION WHEN unique_violation THEN NULL; END;

  -- Clean up synthetic RC5 test mutations so subsequent test.sh assertions stay exact
  DELETE FROM postral.client_pairing WHERE org='a';
  DELETE FROM postral.support_ticket WHERE org='a';
  DELETE FROM postral.retention_policy WHERE org='a';
  DELETE FROM postral.utm_campaign WHERE org='a';
  DELETE FROM postral.cancellation_feedback WHERE org='a';
  DELETE FROM postral.granted_subscription WHERE org='a';
  DELETE FROM postral.tax_profile WHERE org='a';
  DELETE FROM postral.enterprise_contract WHERE org='a';
  DELETE FROM postral.media_folder WHERE org='a';
  DELETE FROM postral.approval_chain WHERE org='a';
  DELETE FROM public."Post" WHERE id=post_id;
  DELETE FROM public."Integration" WHERE id='rc5-ch';
  DELETE FROM postral.brand WHERE id IN (bid1, bid2);
  DELETE FROM postral.space WHERE id=sid2;
  DELETE FROM postral.audit WHERE actor='rc5-op' OR target IN (post_id, mid, sid2::text, bid1::text, bid2::text, gid::text) OR (org='a' AND action IN ('draft-autosaved','draft-revision-saved','draft-revision-restored','retention-applied','approval-step-1-approved','approval-step-2-approved'));
  DELETE FROM public."User" WHERE id='rc5-op';
  UPDATE postral.contract SET plan=old_plan, state=old_state, ends=old_ends WHERE org='a';
END $$;
SELECT 'PASS RC5 contracts (migrations 031-035): multi-brand, revisions, approval chains, media purge, grants, feedback, UTM, retention, support & pairing';
