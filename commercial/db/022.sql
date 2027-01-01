-- Store original issuer documents only. No entitlement or payment mutation.
BEGIN;
ALTER TABLE postral.history ADD CONSTRAINT history_document_owner UNIQUE(org,provider,event_id);
CREATE TABLE postral.billing_document (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 org text NOT NULL, provider text NOT NULL, event_id text NOT NULL,
 source_id text NOT NULL CHECK(length(source_id)>=1 AND length(source_id)<=200 AND source_id=btrim(source_id)),
 kind text NOT NULL CHECK(kind IN ('invoice','receipt')),
 issued timestamptz NOT NULL CHECK(isfinite(issued)),
 currency text NOT NULL CHECK(currency='USD'),
 amount bigint NOT NULL CHECK(amount BETWEEN 0 AND 9999999999),
 original bytea NOT NULL CHECK(octet_length(original)>=16 AND octet_length(original)<=2097152
   AND substring(original FROM 1 FOR 5)=convert_to('%PDF-','UTF8')
   AND (substring(original FROM octet_length(original)-4)=convert_to('%%EOF','UTF8')
     OR substring(original FROM octet_length(original)-5)=convert_to(E'%%EOF\n','UTF8')
     OR substring(original FROM octet_length(original)-6)=convert_to(E'%%EOF\r\n','UTF8'))),
 digest bytea GENERATED ALWAYS AS (sha256(original)) STORED,
 UNIQUE(provider,source_id,kind),
 FOREIGN KEY(org,provider,event_id) REFERENCES postral.history(org,provider,event_id)
);
CREATE INDEX billing_document_recent ON postral.billing_document(org,issued DESC,id);
REVOKE ALL ON postral.billing_document FROM PUBLIC;

-- The trusted importer must first validate the issuer, signature and file.
-- Bind downloaded bytes and financial metadata to the applied event record.
CREATE FUNCTION postral.import_document(tenant text, source text, event_key text,
 source_id text, doc_kind text, issued timestamptz, currency_code text, cents bigint, pdf bytea)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE document uuid; previous postral.billing_document%ROWTYPE;
BEGIN
 IF doc_kind NOT IN ('invoice','receipt') OR issued>clock_timestamp()
    OR NOT EXISTS (
      SELECT FROM postral.history h JOIN postral.contract c ON c.org=h.org AND c.provider=h.provider
      WHERE h.org=tenant AND h.provider=source AND h.event_id=event_key AND h.seq>0
        AND h.kind IN ('activate','renew','change') AND h.details->>'subscription'=c.external_id
        AND h.details->doc_kind=jsonb_build_object('id',source_id,'currency',currency_code,
            'amountCents',cents,'sha256',encode(sha256(pdf),'hex'),
            'issuedAt',to_char(issued AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
    ) THEN RAISE EXCEPTION 'issuer record mismatch'; END IF;
 INSERT INTO postral.billing_document(org,provider,event_id,source_id,kind,issued,currency,amount,original)
 VALUES(tenant,source,event_key,source_id,doc_kind,issued,currency_code,cents,pdf)
 ON CONFLICT DO NOTHING RETURNING id INTO document;
 IF document IS NOT NULL THEN RETURN document; END IF;
 SELECT * INTO STRICT previous FROM postral.billing_document d
 WHERE d.provider=source AND d.source_id=$4 AND d.kind=doc_kind;
 IF (previous.org,previous.event_id,previous.issued,previous.currency,previous.amount,previous.original)
    IS DISTINCT FROM (tenant,event_key,issued,currency_code,cents,pdf)
 THEN RAISE EXCEPTION 'issuer document conflict'; END IF;
 RETURN previous.id;
END $$;
REVOKE ALL ON FUNCTION postral.import_document(text,text,text,text,text,timestamptz,text,bigint,bytea) FROM PUBLIC;
COMMIT;
