-- Internal reconciliation only. Supply a complete, normalized statement from
-- the issuer independently of the application ledger. Never mutate access.
BEGIN;
CREATE FUNCTION postral.compare_statement(tenant text, source text, reference text,
  period_end timestamptz, expected_state text, expected_plan text, cadence text,
  events jsonb) RETURNS jsonb LANGUAGE plpgsql STABLE AS $$
DECLARE c postral.contract%ROWTYPE; differences int; attachments int; projection boolean;
BEGIN
 SELECT * INTO c FROM postral.contract WHERE org=tenant;
 IF NOT FOUND OR c.provider IS NULL OR source IS DISTINCT FROM c.provider
   OR reference IS DISTINCT FROM c.external_id OR c.cycle='trial'
   OR jsonb_typeof(events) IS DISTINCT FROM 'array'
 THEN RAISE EXCEPTION 'unmatched statement'; END IF;
 IF jsonb_array_length(events)=0 OR EXISTS(
    SELECT FROM jsonb_array_elements(events) e
    WHERE jsonb_typeof(e->'id') IS DISTINCT FROM 'string' OR btrim(e->>'id')=''
       OR jsonb_typeof(e->'details') IS DISTINCT FROM 'object'
       OR e#>>'{details,subscription}' IS DISTINCT FROM reference
       OR nullif(e#>>'{details,kind}','') IS NULL)
   OR (SELECT count(DISTINCT e->>'id') FROM jsonb_array_elements(events) e)<>jsonb_array_length(events)
 THEN RAISE EXCEPTION 'invalid statement'; END IF;
 -- Position, external key, kind and full payload must all match, including
 -- entries older than the customer-facing activity window.
 WITH external_rows AS (
   SELECT seq, e->>'id' AS eid,e->'details' AS details
   FROM jsonb_array_elements(events) WITH ORDINALITY AS entries(e,seq)
 ), local_rows AS (
   SELECT * FROM postral.history WHERE org=tenant AND seq<>0
 )
 SELECT count(*) INTO differences FROM external_rows x FULL JOIN local_rows h USING(seq)
 WHERE (h.provider,h.event_id,h.kind,h.details)
       IS DISTINCT FROM (source,x.eid,x.details->>'kind',x.details);

 -- Compare all expected files to stored bytes and financial metadata. Missing
 -- documents keep reconciliation open, including after an interrupted import.
 WITH expected AS (
   SELECT e->>'id' AS eid, kind, e->'details'->kind AS metadata
   FROM jsonb_array_elements(events) e CROSS JOIN (VALUES('invoice'),('receipt')) doc(kind)
   WHERE (e->'details') ? kind
 ), actual AS (
   SELECT event_id AS eid, kind, jsonb_build_object('id',source_id,'currency',currency,
     'amountCents',amount,'sha256',encode(sha256(original),'hex'),
     'issuedAt',to_char(issued AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) AS metadata
   FROM postral.billing_document WHERE org=tenant AND provider=source
 )
 SELECT count(*) INTO attachments FROM expected x FULL JOIN actual a USING(eid,kind)
 WHERE x.metadata IS DISTINCT FROM a.metadata;
 projection := (c.ends,c.state,c.plan,c.cycle,c.sequence) IS DISTINCT FROM
     (period_end,expected_state,expected_plan,cadence,jsonb_array_length(events)::bigint)
   OR NOT EXISTS(SELECT FROM postral.history WHERE org=tenant AND seq=0
                 AND kind='trial' AND provider='internal' AND event_id=tenant);
 RETURN jsonb_build_object('status',CASE WHEN projection OR differences>0 OR attachments>0
    THEN 'review' ELSE 'ok' END,'contractMismatch',projection,
    'eventDifferences',differences,'documentDifferences',attachments);
END $$;
REVOKE ALL ON FUNCTION postral.compare_statement(text,text,text,timestamptz,text,text,text,jsonb) FROM PUBLIC;
COMMIT;
