CREATE FUNCTION pg_temp.reject_event(eid text, n bigint, e jsonb, reason text)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 BEGIN
   PERFORM postral.apply_event('a','fixture',eid,n,e);
 EXCEPTION WHEN raise_exception THEN
   IF SQLERRM<>reason THEN RAISE; END IF;
   RETURN;
 END;
 RAISE EXCEPTION 'accepted invalid event %',eid;
END $$;

DO $$
DECLARE e jsonb:=jsonb_build_object('subscription','synthetic','kind','activate','cycle','monthly',
 'plan','professional','ends',clock_timestamp()+interval '30 days');
 paid_end timestamptz:=(e->>'ends')::timestamptz;
 renewal jsonb;
BEGIN
 IF (SELECT count(*) FROM "Integration" WHERE "organizationId"='a' AND NOT disabled AND "deletedAt" IS NULL)<>5
 THEN RAISE EXCEPTION 'slot race'; END IF;
 UPDATE "Integration" SET "refreshNeeded"=true WHERE id='c2';
 BEGIN
   UPDATE "Integration" SET disabled=false WHERE id='disconnected';
   RAISE EXCEPTION 'extra enabled channel';
 EXCEPTION WHEN check_violation THEN IF SQLERRM<>'channel limit reached' THEN RAISE; END IF; END;
 UPDATE "Integration" SET "refreshNeeded"=false,disabled=true WHERE id='c2';
 UPDATE "Integration" SET disabled=false WHERE id='disconnected';
 UPDATE "Integration" SET disabled=true WHERE id='disconnected';
 UPDATE "Integration" SET disabled=false WHERE id='c2';
 PERFORM pg_temp.reject_event('annual',1,e||'{"cycle":"annual"}','unpriced plan or invalid period');
 PERFORM pg_temp.reject_event('missing',1,e-'ends','unpriced plan or invalid period');
 IF postral.apply_event('a','fixture','one',1,e)<>'applied' THEN RAISE EXCEPTION 'not applied'; END IF;
 IF postral.apply_event('a','fixture','one',1,e)<>'duplicate' OR postral.capacity('a','channels')<>15
 THEN RAISE EXCEPTION 'activation'; END IF;
 BEGIN PERFORM postral.apply_event('b','fixture','one',1,e); RAISE EXCEPTION 'foreign replay accepted';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'conflicting event' THEN RAISE; END IF; END;
 PERFORM pg_temp.reject_event('one',1,e||'{"plan":"agency"}','conflicting event');
 PERFORM pg_temp.reject_event('foreign',2,e||'{"subscription":"other"}','provider ownership');
 PERFORM pg_temp.reject_event('gap',3,e,'reconciliation required');
 BEGIN PERFORM postral.apply_event('a','live','no',2,e); RAISE EXCEPTION 'live event accepted';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'sandbox event required' THEN RAISE; END IF; END;
 PERFORM postral.apply_event('a','fixture','two',2,e||'{"kind":"change","plan":"agency"}');
 IF postral.capacity('a','channels')<>100 THEN RAISE EXCEPTION 'upgrade'; END IF;
 PERFORM postral.apply_event('a','fixture','three',3,e||'{"kind":"change","plan":"creator"}');
 IF postral.capacity('a','channels')<>5 THEN RAISE EXCEPTION 'downgrade'; END IF;
 PERFORM postral.apply_event('a','fixture','four',4,e||'{"kind":"failed"}');
 IF NOT EXISTS(SELECT FROM postral.contract WHERE org='a' AND state='grace' AND ends=paid_end+interval '72 hours')
 THEN RAISE EXCEPTION 'grace deadline'; END IF;
 PERFORM pg_temp.reject_event('change-in-grace',5,e||'{"kind":"change"}','invalid transition');
 PERFORM pg_temp.reject_event('double-grace',5,e||'{"kind":"failed"}','unsupported transition');
 renewal:=e||jsonb_build_object('kind','renew','plan','creator','ends',now()+interval '65 days');
 PERFORM pg_temp.reject_event('wrong-plan',5,renewal||'{"plan":"agency"}','unpriced plan or invalid period');
 PERFORM postral.apply_event('a','fixture','five',5,renewal);
 PERFORM postral.apply_event('a','fixture','six',6,e||'{"kind":"refund","amountCents":500}');
 IF NOT EXISTS(SELECT FROM postral.contract WHERE org='a' AND state='active' AND ends=(renewal->>'ends')::timestamptz)
 THEN RAISE EXCEPTION 'refund changed access'; END IF;
 PERFORM postral.apply_event('a','fixture','seven',7,e||'{"kind":"cancel_at_end"}');
 PERFORM pg_temp.reject_event('ending-renew',8,renewal,'invalid transition');
 PERFORM pg_temp.reject_event('ending-change',8,e||'{"kind":"change"}','invalid transition');
 IF postral.capacity('a','channels')<>5 THEN RAISE EXCEPTION 'lost remaining time'; END IF;
 PERFORM postral.apply_event('a','fixture','eight',8,e||'{"kind":"resume"}');
 IF (SELECT state FROM postral.contract WHERE org='a') IS DISTINCT FROM 'active' THEN RAISE EXCEPTION 'resume'; END IF;
 PERFORM postral.apply_event('a','fixture','nine',9,e||'{"kind":"cancel"}');
 IF postral.capacity('a','channels')<>0 OR (SELECT count(*) FROM postral.history WHERE org='a')<>10
 THEN RAISE EXCEPTION 'cancel or history'; END IF;
 BEGIN UPDATE "Post" SET state='QUEUE' WHERE id='draft'; RAISE EXCEPTION 'scheduled after cancellation';
 EXCEPTION WHEN check_violation THEN IF SQLERRM<>'inactive entitlement' THEN RAISE; END IF; END;
 UPDATE "Post" SET content='retained' WHERE id='draft';
 IF NOT EXISTS(SELECT FROM "Post" WHERE id='draft' AND state='DRAFT' AND content='retained') THEN RAISE EXCEPTION 'draft lost'; END IF;
END $$;
SELECT 'PASS renewal preserves plan, conflicting and foreign events rejected, inactive queue denied, draft retained';
SELECT 'PASS activation, duplicate, ordering, ownership, upgrade, downgrade, grace, renewal, refund, opt-in resume and cancellation';

DO $$
BEGIN
 -- A failure arriving after the entire grace window must not revive access.
 UPDATE postral.contract SET starts=now()-interval '40 days',ends=now()-interval '5 days',state='active',
 cycle='monthly',provider='fixture',external_id='late' WHERE org='b';
 PERFORM postral.apply_event('b','fixture','late',1,'{"subscription":"late","kind":"failed"}');
 IF postral.capacity('b','channels')<>0 THEN RAISE EXCEPTION 'late failure revived access'; END IF;
 BEGIN UPDATE "Integration" SET disabled=false WHERE id='other-target';
 RAISE EXCEPTION 'expired channel allowed'; EXCEPTION WHEN check_violation THEN
 IF SQLERRM<>'inactive entitlement' THEN RAISE; END IF; END;
END $$;
SELECT 'PASS delayed failure keeps the original deadline and expired access stays closed';
