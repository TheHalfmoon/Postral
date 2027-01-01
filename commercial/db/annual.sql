-- A separate fixture catalog. No annual price is enabled in the public catalog.
BEGIN;
SET LOCAL TIME ZONE 'America/New_York';
DO $$
DECLARE
 expiry timestamptz:=clock_timestamp()+interval '1 year';
 event jsonb; statement jsonb; result jsonb; counter int;
BEGIN
 INSERT INTO postral.catalog(version,body)
  SELECT 'annual-fixture',jsonb_set(jsonb_set(body,'{version}','"annual-fixture"'),
    '{plans,professional,annualCents}','34800')
  FROM postral.catalog WHERE version=(SELECT version FROM postral.contract WHERE org='a');
 INSERT INTO "UserOrganization"(id,"userId","organizationId","updatedAt",role)
   VALUES('annual-owner','owner','c',now(),'SUPERADMIN');
 PERFORM postral.start_trial('c','owner','annual-fixture','Annual test');
 event:=jsonb_build_object('subscription','annual-test','kind','activate','plan','professional',
                           'cycle','annual','ends',expiry);
 PERFORM postral.apply_event('c','fixture','year-one',1,event);
 statement:=jsonb_build_array(jsonb_build_object('id','year-one','details',event));
 IF (postral.subscription_summary('c','owner') @>
   '{"contract":{"cycle":"annual","state":"active","annualCents":34800},"quota":{"channels":{"limit":15}}}') IS NOT TRUE
 THEN RAISE EXCEPTION 'annual plan projection'; END IF;
 FOR counter IN 2..53 LOOP
   event:=jsonb_build_object('subscription','annual-test','kind',
                            CASE WHEN counter%2=0 THEN 'cancel_at_end' ELSE 'resume' END);
   PERFORM postral.apply_event('c','fixture','action-'||counter,counter,event);
   statement:=statement||jsonb_build_object('id','action-'||counter,'details',event);
 END LOOP;
 expiry:=expiry+interval '1 year';
 event:=jsonb_build_object('subscription','annual-test','kind','renew','plan','professional',
                           'cycle','annual','ends',expiry);
 PERFORM postral.apply_event('c','fixture','year-two',54,event);
 statement:=statement||jsonb_build_object('id','year-two','details',event);
 result:=postral.compare_statement('c','fixture','annual-test',expiry,'active','professional','annual',statement);
 IF result IS DISTINCT FROM '{"status":"ok","eventDifferences":0,"contractMismatch":false,"documentDifferences":0}'::jsonb
 THEN RAISE EXCEPTION 'annual renewal mismatch'; END IF;
 result:=postral.compare_statement('c','fixture','annual-test',expiry,'active','professional','monthly',
    jsonb_set(statement,'{0,details,plan}','"agency"'));
 IF result IS DISTINCT FROM '{"status":"review","eventDifferences":1,"contractMismatch":true,"documentDifferences":0}'::jsonb
 THEN RAISE EXCEPTION 'cycle mismatch or unseen early event'; END IF;
 result:=postral.compare_statement('c','fixture','annual-test',expiry,'active','professional','annual',statement-53);
 IF result->>'eventDifferences'<>'1' OR result->>'status'<>'review' THEN RAISE EXCEPTION 'missing renewal'; END IF;
 BEGIN
  PERFORM postral.compare_statement('c','fixture','annual-test',expiry,'active','professional','annual',statement||(statement->0));
  RAISE EXCEPTION 'duplicate accepted';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'invalid statement' THEN RAISE; END IF; END;
 BEGIN
  PERFORM postral.compare_statement('a','fixture','annual-test',expiry,'active','professional','annual',statement);
  RAISE EXCEPTION 'tenant mismatch accepted';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'unmatched statement' THEN RAISE; END IF; END;
END $$;
ROLLBACK;
SELECT 'PASS annual fixture activation, cancellation, resume and renewal, full 54-event reconciliation and drift';
