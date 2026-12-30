-- Synthetic tests only, called before and after the lab's PostgreSQL restart.
\if :{?after_restart}
DO $$
DECLARE sid uuid; final_id uuid:='10000000-0000-4000-8000-000000000005';
BEGIN
 SELECT id INTO STRICT sid FROM postral.space WHERE org='a';
 IF (SELECT count(*) FROM postral.draft_attempt WHERE org='a')<>5 OR
    (SELECT count(*) FROM postral.draft_attempt WHERE org='a' AND failed_at IS NOT NULL)<>1 OR
    (SELECT count(*) FROM postral.draft_attempt WHERE org='a' AND completed_at IS NOT NULL)<>1
 THEN RAISE EXCEPTION 'unexpected attempt counts after restart'; END IF;
 BEGIN
   PERFORM postral.reserve_draft('a','owner',sid,final_id);
   RAISE EXCEPTION 'duplicate at cap accepted';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 IF NOT postral.finish_draft('a','owner',final_id,'completed') THEN RAISE EXCEPTION 'pending attempt lost'; END IF;
 BEGIN
   PERFORM postral.reserve_draft('a','owner',sid,gen_random_uuid());
   RAISE EXCEPTION 'completion released capacity';
 EXCEPTION WHEN check_violation THEN IF SQLERRM<>'local draft limit reached' THEN RAISE; END IF; END;
END $$;
SELECT 'PASS local draft quota · five durable attempts, replay at cap and pending completion after restart';
\else
BEGIN;
SET LOCAL TIME ZONE 'Pacific/Kiritimati';
DO $$
DECLARE sid uuid; other_sid uuid; second_sid uuid; req uuid:=gen_random_uuid();
 boundary timestamptz:=date_trunc('day',clock_timestamp(),'UTC');
BEGIN
 SELECT id INTO STRICT sid FROM postral.space WHERE org='a';
 SELECT id INTO STRICT other_sid FROM postral.space WHERE org='b';
 IF postral.capacity('a','localDrafts')<>5 THEN RAISE EXCEPTION 'missing catalog limit'; END IF;
 BEGIN
   PERFORM postral.reserve_draft('a','reader',sid,req);
   RAISE EXCEPTION 'reader admitted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
   PERFORM postral.reserve_draft('a','owner',other_sid,req);
   RAISE EXCEPTION 'foreign workspace admitted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 UPDATE "UserOrganization" SET disabled=true WHERE "userId"='owner' AND "organizationId"='a';
 BEGIN
   PERFORM postral.reserve_draft('a','owner',sid,req);
   RAISE EXCEPTION 'disabled owner admitted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 UPDATE "UserOrganization" SET disabled=false WHERE "userId"='owner' AND "organizationId"='a';
 UPDATE postral.contract SET state='cancelled' WHERE org='a';
 BEGIN
   PERFORM postral.reserve_draft('a','owner',sid,req);
   RAISE EXCEPTION 'cancelled contract admitted';
 EXCEPTION WHEN check_violation THEN IF SQLERRM<>'inactive entitlement' THEN RAISE; END IF; END;
 UPDATE postral.contract SET state='trial' WHERE org='a';
 IF EXISTS(SELECT FROM postral.draft_attempt) THEN RAISE EXCEPTION 'denial consumed quota'; END IF;
 -- One previous-day reservation plus one exactly at the current UTC boundary.
 INSERT INTO postral.draft_attempt(org,actor,space,request_id,reserved_at)
 VALUES ('a','owner',sid,req,boundary-interval '1 microsecond'),
        ('a','owner',sid,gen_random_uuid(),boundary);
 BEGIN
   PERFORM postral.reserve_draft('a','owner',sid,req);
   RAISE EXCEPTION 'previous-day replay admitted';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 IF postral.reserve_draft('b','other',other_sid,req)<>4 THEN RAISE EXCEPTION 'org collision'; END IF;
 INSERT INTO postral.space(org,name) VALUES('a','additional workspace') RETURNING id INTO second_sid;
 INSERT INTO postral.member VALUES('a',second_sid,'owner','owner');
 IF postral.reserve_draft('a','owner',second_sid,gen_random_uuid())<>3 THEN RAISE EXCEPTION 'UTC period'; END IF;
 DELETE FROM postral.space WHERE id=second_sid;
 SET LOCAL TIME ZONE 'Etc/GMT+12';
 IF postral.reserve_draft('a','owner',sid,gen_random_uuid())<>2 THEN RAISE EXCEPTION 'workspace quota reset'; END IF;
 IF (SELECT count(*) FROM information_schema.columns WHERE table_schema='postral' AND table_name='draft_attempt')<>7
 THEN RAISE EXCEPTION 'unexpected stored fields'; END IF;
END $$;
ROLLBACK;
SELECT 'PASS local draft quota · owner, tenant, cancellation, UTC rollover, replay and shared workspace limits';

DO $$
DECLARE sid uuid; first_id uuid:=gen_random_uuid(); second_id uuid:=gen_random_uuid();
BEGIN
 SELECT id INTO STRICT sid FROM postral.space WHERE org='a';
 IF postral.reserve_draft('a','owner',sid,first_id)<>4 THEN RAISE EXCEPTION 'first attempt'; END IF;
 IF postral.finish_draft('b','owner',first_id,'completed') OR
    postral.finish_draft('a','reader',first_id,'completed') OR
    postral.finish_draft('a','owner',first_id,'unexpected') OR
    postral.finish_draft('a','owner',gen_random_uuid(),'completed')
 THEN RAISE EXCEPTION 'invalid completion accepted'; END IF;
 IF NOT postral.finish_draft('a','owner',first_id,'failed') THEN RAISE EXCEPTION 'failure not recorded'; END IF;
 IF postral.finish_draft('a','owner',first_id,'completed') THEN RAISE EXCEPTION 'failure overwritten'; END IF;
 IF postral.reserve_draft('a','owner',sid,second_id)<>3 THEN RAISE EXCEPTION 'failure refunded'; END IF;
 IF NOT postral.finish_draft('a','owner',second_id,'completed') THEN RAISE EXCEPTION 'completion not recorded'; END IF;
 IF postral.finish_draft('a','owner',second_id,'failed') THEN RAISE EXCEPTION 'completion overwritten'; END IF;
 IF postral.reserve_draft('a','owner',sid,gen_random_uuid())<>2 THEN RAISE EXCEPTION 'third attempt'; END IF;
 IF postral.reserve_draft('a','owner',sid,gen_random_uuid())<>1 THEN RAISE EXCEPTION 'fourth attempt'; END IF;
END $$;
SELECT 'PASS local draft quota · actor-scoped single completion, failed and pending attempts still counted';
\endif
