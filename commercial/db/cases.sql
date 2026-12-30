INSERT INTO "Organization"(id,name,"updatedAt") SELECT i,i,now() FROM unnest(ARRAY['a','b','c']) i;
INSERT INTO "User"(id,email,"providerName",timezone,"updatedAt")
 SELECT i,i||'@example.invalid','LOCAL',0,now() FROM unnest(ARRAY['owner','reader','other']) i;
INSERT INTO "UserOrganization"(id,"userId","organizationId","updatedAt",role)
 VALUES ('1','owner','a',now(),'SUPERADMIN'),('2','reader','a',now(),'USER'),('3','other','b',now(),'SUPERADMIN');
DO $$
DECLARE sid uuid; other_space uuid;
BEGIN
 BEGIN PERFORM postral.start_trial('a','reader','cloud-experiment-1','wrong');
 RAISE EXCEPTION 'reader started a trial'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM postral.start_trial('a','other','cloud-experiment-1','wrong');
 RAISE EXCEPTION 'cross-tenant trial'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 sid:=postral.start_trial('a','owner','cloud-experiment-1','مساحة');
 IF sid<>postral.start_trial('a','owner','cloud-experiment-1','retry') THEN RAISE EXCEPTION 'trial replay'; END IF;
 other_space:=postral.start_trial('b','other','cloud-experiment-1','Second');
 IF (SELECT count(*) FROM postral.history WHERE org='a')<>1 OR
 (SELECT trial_end-starts FROM postral.contract WHERE org='a')<>interval '14 days'
 THEN RAISE EXCEPTION 'duration or replay'; END IF;
 BEGIN INSERT INTO postral.brand(org,space,name) VALUES('a',other_space,'foreign');
 RAISE EXCEPTION 'tenant isolation'; EXCEPTION WHEN foreign_key_violation THEN NULL; END;
 UPDATE "UserOrganization" SET disabled=true WHERE id='1';
 IF postral.member_role('a','owner') IS NOT NULL THEN RAISE EXCEPTION 'disabled member'; END IF;
 UPDATE "UserOrganization" SET disabled=false WHERE id='1';
END $$;
SELECT 'PASS owner, tenant, membership revocation, workspace, 14-day trial and duplicate prevention';
INSERT INTO "Integration"(id,"internalId","organizationId",name,"providerIdentifier",type,token)
 SELECT 'c'||i,'c'||i,'a','demo','demo','social','fixture' FROM generate_series(1,4) i;
INSERT INTO "Post"(id,state,"publishDate","organizationId","integrationId",content,"group","updatedAt")
 VALUES ('draft','DRAFT',now(),'a','c1','مسودة','grp',clock_timestamp());
-- A failed statement must fail for the reason under test, not another check.
CREATE FUNCTION pg_temp.deny(stmt text, reason text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 BEGIN
   EXECUTE stmt;
 EXCEPTION WHEN check_violation OR raise_exception THEN
   IF SQLERRM<>reason THEN RAISE; END IF;
   RETURN;
 END;
 RAISE EXCEPTION 'expected denial: %',reason;
END $$;
DO $$
BEGIN
 PERFORM pg_temp.deny($q$INSERT INTO "Integration"(id,"internalId","organizationId",name,"providerIdentifier",type,token)
 VALUES('none','none','c','fixture','demo','social','')$q$,'contract required');
 -- An imported integration may predate Cloud enrollment.
 PERFORM pg_temp.deny($q$SELECT postral.admit('c','scheduled')$q$,'contract required');
END $$;
INSERT INTO "Integration"(id,"internalId","organizationId",name,"providerIdentifier",type,token,disabled,"refreshNeeded")
 VALUES ('other-target','other','b','fixture','demo','social','',false,false),
        ('disconnected','offline','a','fixture','threads','social','',true,true);
INSERT INTO "Post"(id,state,"publishDate","organizationId","integrationId",content,"group","updatedAt")
 VALUES ('offline','DRAFT',now(),'a','disconnected','مسودة · saved','offline',clock_timestamp());
UPDATE "Post" SET content='مسودة · edited' WHERE id='offline';
DO $$
BEGIN
 PERFORM pg_temp.deny($q$UPDATE "Post" SET state='QUEUE' WHERE id='offline'$q$,'unavailable channel');
 PERFORM pg_temp.deny($q$UPDATE "Post" SET "integrationId"='other-target' WHERE id='offline'$q$,'foreign draft channel');
 IF (SELECT content FROM "Post" WHERE id='offline') IS DISTINCT FROM 'مسودة · edited' THEN RAISE EXCEPTION 'draft lost'; END IF;
END $$;
SELECT 'PASS Cloud enrollment required, disabled channel draft edits, unavailable and foreign target denial';

DO $$
DECLARE draft_time timestamp; sid uuid; bid uuid; alternate uuid;
BEGIN
 SELECT "updatedAt" INTO draft_time FROM "Post" WHERE id='draft';
 SELECT space,id INTO sid,bid FROM postral.brand WHERE org='a';
 INSERT INTO postral.brand(org,space,name) VALUES('a',sid,'second') RETURNING id INTO alternate;
 BEGIN PERFORM postral.decide('a','reader',sid,bid,'draft',draft_time,true);
 RAISE EXCEPTION 'reader approved'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM postral.decide('a','owner',sid,alternate,'draft',draft_time,true);
 RAISE EXCEPTION 'wrong brand accepted'; EXCEPTION WHEN check_violation THEN IF SQLERRM<>'brand mismatch' THEN RAISE; END IF; END;
 DELETE FROM postral.brand WHERE id=alternate;
 PERFORM pg_temp.deny($q$UPDATE "Post" SET state='QUEUE' WHERE id='draft'$q$,'approved draft required');
 PERFORM postral.decide('a','owner',sid,bid,'draft',draft_time,true);
 -- A writer that reuses updatedAt must still invalidate the decision.
 UPDATE "Post" SET content='edited' WHERE id='draft';
 PERFORM pg_temp.deny($q$UPDATE "Post" SET state='QUEUE' WHERE id='draft'$q$,'approved draft required');
 BEGIN PERFORM postral.decide('a','owner',sid,bid,'draft',draft_time,true);
 RAISE EXCEPTION 'accepted stale draft';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'draft changed' THEN RAISE; END IF; END;
 SELECT "updatedAt" INTO draft_time FROM "Post" WHERE id='draft';
 PERFORM postral.decide('a','owner',sid,bid,'draft',draft_time,false);
 PERFORM pg_temp.deny($q$UPDATE "Post" SET state='QUEUE' WHERE id='draft'$q$,'approved draft required');
 UPDATE "Post" SET content='ready' WHERE id='draft' RETURNING "updatedAt" INTO draft_time;
 PERFORM postral.decide('a','owner',sid,bid,'draft',draft_time,true);
 UPDATE "UserOrganization" SET disabled=true WHERE id='1';
 PERFORM pg_temp.deny($q$UPDATE "Post" SET state='QUEUE' WHERE id='draft'$q$,'approved draft required');
 UPDATE "UserOrganization" SET disabled=false WHERE id='1';
 UPDATE "Integration" SET "refreshNeeded"=true WHERE id='c1';
 PERFORM pg_temp.deny($q$UPDATE "Post" SET state='QUEUE' WHERE id='draft'$q$,'unavailable channel');
 UPDATE "Integration" SET "refreshNeeded"=false WHERE id='c1';
 PERFORM pg_temp.deny($q$UPDATE "Post" SET state='QUEUE',content='changed' WHERE id='draft'$q$,'reviewed fields changed');
 UPDATE "Post" SET state='QUEUE',"updatedAt"=clock_timestamp() WHERE id='draft';
 IF (SELECT state FROM "Post" WHERE id='draft') IS DISTINCT FROM 'QUEUE' THEN RAISE EXCEPTION 'valid queue admission'; END IF;
 PERFORM pg_temp.deny($q$UPDATE "Post" SET "integrationId"='c2' WHERE id='draft'$q$,'reviewed fields changed');
 PERFORM pg_temp.deny($q$UPDATE "Post" SET "publishDate"=now()+interval '1 hour' WHERE id='draft'$q$,'reviewed fields changed');
 UPDATE "Post" SET state='DRAFT' WHERE id='draft';
 PERFORM pg_temp.deny($q$UPDATE "Post" SET state='QUEUE' WHERE id='draft'$q$,'approved draft required');
END $$;
SELECT 'PASS owner/brand/target/revision binding, rejection, stale edit, revocation, queue admission and fresh review after unschedule';
