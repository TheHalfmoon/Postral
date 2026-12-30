-- Run after events.sql. All mutations, including simulated ledger drift,
-- belong to this rolled-back test transaction.
BEGIN;
SET LOCAL TIME ZONE 'Pacific/Kiritimati';
DO $$
DECLARE
  a jsonb;
  b jsonb;
  c jsonb;
  sid uuid;
  n int;
BEGIN
  IF postral.subscription_summary('a','reader') IS NOT NULL
     OR postral.subscription_summary('a','other') IS NOT NULL
     OR postral.subscription_summary('b','owner') IS NOT NULL THEN
    RAISE EXCEPTION 'non-owner billing summary';
  END IF;
  UPDATE "UserOrganization" SET disabled=true WHERE "organizationId"='a' AND "userId"='owner';
  IF postral.subscription_summary('a','owner') IS NOT NULL THEN
    RAISE EXCEPTION 'disabled owner retained billing access';
  END IF;
  UPDATE "UserOrganization" SET disabled=false WHERE "organizationId"='a' AND "userId"='owner';

  a := postral.subscription_summary('a','owner');
  IF (a @> '{"orgId":"a","contract":{"state":"cancelled","cycle":"monthly","plan":"creator",
         "currency":"USD","monthlyCents":1500,"annualCents":null},
         "reconciliation":{"status":"ok","issues":[]},
         "quota":{"channels":{"used":5,"limit":0,"remaining":0},
                  "scheduled":{"used":0,"remaining":0},"storageBytes":{"remaining":0}},
         "history":[{"kind":"refund","amountCents":500}]}') IS NOT TRUE
     OR jsonb_array_length(a->'history')<>10 OR a#>>'{history,0,kind}'<>'cancel'
     OR a#>>'{history,9,kind}'<>'trial'
     OR EXISTS (SELECT FROM jsonb_array_elements(a->'history') h
                WHERE h->>'kind'<>'refund' AND h->>'amountCents' IS NOT NULL)
     OR a::text ~ 'synthetic|fixture|provider|external_id|event_id|invoice|details|subscription' THEN
    RAISE EXCEPTION 'cancelled ledger, catalog, quota, refund or redaction mismatch';
  END IF;
  b := postral.subscription_summary('b','other');
  -- events.sql directly set the paid cycle before recording a late failure.
  -- The missing activation is observable without reviving the entitlement.
  IF (b @> '{"orgId":"b","contract":{"state":"expired"},
             "quota":{"channels":{"used":1,"limit":0,"remaining":0}},
             "reconciliation":{"status":"review","issues":["contract"]}}') IS NOT TRUE THEN
    RAISE EXCEPTION 'late failure or missing activation';
  END IF;

  INSERT INTO "UserOrganization"(id,"userId","organizationId","updatedAt",role)
    VALUES('reconciliation-owner','owner','c',now(),'SUPERADMIN');
  IF postral.subscription_summary('c','owner') IS DISTINCT FROM
     '{"orgId":"c","contract":null,"quota":null,"history":[],
       "reconciliation":{"status":"none","issues":[]}}'::jsonb THEN
    RAISE EXCEPTION 'fabricated subscription before enrollment';
  END IF;
  sid := postral.start_trial('c','owner',(SELECT version FROM postral.contract WHERE org='a'),'Ledger lab');
  PERFORM postral.reserve_draft('c','owner',sid,gen_random_uuid());
  INSERT INTO "Media"(id,"organizationId",name,path,"fileSize","updatedAt")
    VALUES('ledger-media','c','redacted','fixture-only',47,now());
  c := postral.subscription_summary('c','owner');
  IF (c @> '{"contract":{"state":"trial","cycle":"trial","monthlyCents":1500,"annualCents":null},
      "reconciliation":{"status":"ok","issues":[]},"history":[{"kind":"trial","amountCents":null}],
      "quota":{"localDrafts":{"used":1,"limit":5,"remaining":4},
               "scheduled":{"used":0,"limit":300,"remaining":300},
               "storageBytes":{"used":47,"limit":2147483648,"remaining":2147483601}}}') IS NOT TRUE
     OR c#>>'{contract,trialEnd}' IS DISTINCT FROM c#>>'{contract,ends}'
     OR (c#>>'{contract,ends}')::timestamptz-(c#>>'{contract,starts}')::timestamptz<>interval '14 days' THEN
    RAISE EXCEPTION 'trial boundaries, daily reservations or byte allowance';
  END IF;
  PERFORM postral.apply_event('c','fixture','ledger-1',1,jsonb_build_object(
    'kind','activate','cycle','monthly','plan','professional','subscription','private-reference',
    'ends',clock_timestamp()+interval '30 days','amountCents',999999,'private','private-data'));
  FOR n IN 2..52 LOOP
    PERFORM postral.apply_event('c','fixture','ledger-'||n,n,
      '{"kind":"refund","subscription":"private-reference","amountCents":1}');
  END LOOP;
  c := postral.subscription_summary('c','owner');
  IF jsonb_array_length(c->'history')<>50 OR c#>>'{reconciliation,status}'<>'ok'
     OR c#>>'{contract,monthlyCents}'<>'2900'
     OR c::text ~ 'ledger-|private-|fixture|999999' THEN
    RAISE EXCEPTION 'bounded sanitized history or subscription reconciliation';
  END IF;

  -- Corruption outside the visible window must still be reported.
  UPDATE postral.history SET provider='different' WHERE org='c' AND seq=1;
  IF (postral.subscription_summary('c','owner') @>
     '{"reconciliation":{"status":"review","issues":["provider"]}}') IS NOT TRUE THEN
    RAISE EXCEPTION 'provider mismatch outside the latest 50 events';
  END IF;
  UPDATE postral.history SET provider='fixture',details=details-'subscription' WHERE org='c' AND seq=1;
  DELETE FROM postral.history WHERE org='c' AND seq=2;
  UPDATE postral.history SET kind='private-kind',details='{"amountCents":"private-value"}'
    WHERE org='c' AND seq=52;
  c := postral.subscription_summary('c','owner');
  IF (c @> '{"reconciliation":{"status":"review","issues":["provider","sequence","event"]},
              "history":[{"kind":"unknown","amountCents":null}]}') IS NOT TRUE OR c::text ~ 'private-' THEN
    RAISE EXCEPTION 'missing subscription, sequence gap or event redaction';
  END IF;
  UPDATE postral.contract SET sequence=10 WHERE org='a';
  IF (postral.subscription_summary('a','owner') @>
     '{"reconciliation":{"status":"review","issues":["sequence"]}}') IS NOT TRUE THEN
    RAISE EXCEPTION 'missing final event';
  END IF;
  DELETE FROM postral.history WHERE org='a';
  IF (postral.subscription_summary('a','owner') @>
     '{"reconciliation":{"status":"review","issues":["sequence"]},"history":[]}') IS NOT TRUE THEN
    RAISE EXCEPTION 'missing trial and all event history';
  END IF;
END $$;
ROLLBACK;
SELECT 'PASS owner billing summary, trial and current quota, expired and cancelled access, bounded redacted history, sequence and provider drift';
