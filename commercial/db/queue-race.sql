\if :{?after_restart}
DO $$
BEGIN
 IF postral.capacity('a','scheduled')<>300 OR postral.capacity('a','channels')<>5 OR
    (SELECT count(*) FROM "Post" WHERE "organizationId"='a' AND state='QUEUE')<>300
    OR NOT EXISTS(SELECT FROM "Post" WHERE id='cap-300' AND state='QUEUE')
    OR NOT EXISTS(SELECT FROM "Post" WHERE id='cap-301' AND state='DRAFT')
 THEN RAISE EXCEPTION 'slot race did not persist'; END IF;
 BEGIN
   UPDATE "Post" SET state='QUEUE' WHERE id='cap-301';
   RAISE EXCEPTION 'restart admitted extra post';
 EXCEPTION WHEN check_violation THEN IF SQLERRM<>'scheduled post limit reached' THEN RAISE; END IF; END;
 -- Free a slot, admit the previously rejected revision, then restore the
 -- empty queue needed by subsequent billing reconciliation checks.
 UPDATE "Post" SET state='DRAFT' WHERE id='cap-300';
 UPDATE "Post" SET state='QUEUE' WHERE id='cap-301';
 IF NOT FOUND THEN RAISE EXCEPTION 'slot release failed'; END IF;
 UPDATE "Post" SET state='DRAFT' WHERE "organizationId"='a' AND id LIKE 'cap-%' AND state='QUEUE';
END $$;
SELECT 'PASS scheduled quota after restart and plan changes, denial, slot release and admission';
\else
DO $$
DECLARE sid uuid; bid uuid; item text; revision timestamp;
BEGIN
 SELECT space,brand INTO STRICT sid,bid FROM postral.channel_brand WHERE org='a' AND channel='c1';
 IF postral.capacity('a','scheduled')<>300 THEN RAISE EXCEPTION 'trial catalog changed'; END IF;
 FOR n IN 1..301 LOOP
   item:='cap-'||n;
   INSERT INTO "Post"(id,state,"publishDate","organizationId","integrationId",content,"group","updatedAt")
     VALUES(item,'DRAFT',now()+interval '1 day','a','c1','Reserved',item,clock_timestamp())
     RETURNING "updatedAt" INTO revision;
   PERFORM postral.decide('a','owner',sid,bid,item,revision,true);
   IF n<300 THEN UPDATE "Post" SET state='QUEUE' WHERE id=item; END IF;
 END LOOP;
END $$;
\endif
