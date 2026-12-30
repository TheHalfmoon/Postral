-- Read-only summary of the dedicated Cloud ledger. Catalog prices are quotes.
-- An event can change access without recording any payment or invoice.
BEGIN;

CREATE FUNCTION postral.quota_summary(consumed bigint, maximum bigint) RETURNS jsonb
LANGUAGE sql IMMUTABLE STRICT AS $$
 SELECT jsonb_build_object('used',consumed,'limit',maximum,'remaining',greatest(0,maximum-consumed))
$$;

CREATE FUNCTION postral.subscription_summary(tenant text, person text) RETURNS jsonb
LANGUAGE plpgsql STABLE SET TIME ZONE 'UTC' AS $$
DECLARE
  c postral.contract%ROWTYPE;
  catalog_body jsonb;
  tier jsonb;
  observed_at timestamptz := statement_timestamp();
  midnight timestamptz := date_trunc('day',observed_at,'UTC');
  issues text[] := ARRAY[]::text[];
  first_seq bigint;
  last_seq bigint;
  event_count bigint;
  provider_issue boolean;
  event_issue boolean;
  last_state text;
  last_plan text;
  last_cycle text;
  recent jsonb;
  quota jsonb;
BEGIN
  IF postral.member_role(tenant,person) IS DISTINCT FROM 'SUPERADMIN' THEN
    RETURN NULL;
  END IF;
  SELECT * INTO c FROM postral.contract WHERE org=tenant;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('orgId',tenant,'contract',NULL,'quota',NULL,'history','[]'::jsonb,
      'reconciliation',jsonb_build_object('status','none','issues',issues));
  END IF;

  SELECT body INTO STRICT catalog_body FROM postral.catalog WHERE version=c.version;
  tier := catalog_body->'plans'->c.plan;
  IF tier IS NULL OR (c.cycle<>'trial' AND
     coalesce(tier->>(c.cycle||'Cents'),'') !~ '^[1-9][0-9]*$') THEN
    issues := array_append(issues,'catalog');
  END IF;

  -- The ledger enforces UNIQUE(org,seq). Together these three checks detect
  -- missing interior entries, an absent trial and drift in either direction.
  SELECT count(*),min(seq),max(seq),
    bool_or(CASE WHEN seq=0 THEN provider<>'internal' OR event_id<>tenant
      ELSE provider IS DISTINCT FROM c.provider
        OR details->>'subscription' IS DISTINCT FROM c.external_id
        OR nullif(btrim(event_id),'') IS NULL END),
    bool_or(CASE WHEN seq=0 THEN kind<>'trial'
      ELSE kind NOT IN ('activate','change','renew','failed','cancel_at_end','resume','cancel','refund')
        OR details->>'kind' IS DISTINCT FROM kind
        OR (kind='refund' AND coalesce(details->>'amountCents','') !~ '^[1-9][0-9]{0,9}$') END)
    INTO event_count,first_seq,last_seq,provider_issue,event_issue
    FROM postral.history WHERE org=tenant;
  IF first_seq IS DISTINCT FROM 0 OR last_seq IS DISTINCT FROM c.sequence
     OR event_count-1<>c.sequence THEN
    issues := array_append(issues,'sequence');
  END IF;
  IF provider_issue OR (c.sequence=0 AND c.provider IS NOT NULL)
     OR (c.sequence>0 AND (nullif(btrim(c.provider),'') IS NULL
                           OR nullif(btrim(c.external_id),'') IS NULL)) THEN
    issues := array_append(issues,'provider');
  END IF;
  IF event_issue THEN issues := array_append(issues,'event'); END IF;

  -- Refunds do not grant or revoke access. Changes to plan and cycle are
  -- authoritative only on the events that actually set those fields.
  SELECT CASE
    WHEN kind='trial' THEN 'trial'
    WHEN kind IN ('activate','change','renew') THEN 'active'
    WHEN kind='failed' THEN 'grace'
    WHEN kind='cancel_at_end' THEN 'ending'
    WHEN kind='resume' THEN CASE WHEN c.cycle='trial' THEN 'trial' ELSE 'active' END
    WHEN kind='cancel' THEN 'cancelled' END
    INTO last_state FROM postral.history
    WHERE org=tenant AND kind<>'refund' ORDER BY seq DESC LIMIT 1;
  SELECT details->>'plan',CASE WHEN kind='trial' THEN 'trial' ELSE details->>'cycle' END
    INTO last_plan,last_cycle FROM postral.history
    WHERE org=tenant AND kind IN ('trial','activate','change','renew') ORDER BY seq DESC LIMIT 1;
  IF (last_state,last_plan,last_cycle) IS DISTINCT FROM (c.state,c.plan,c.cycle) THEN
    issues := array_append(issues,'contract');
  END IF;

  -- Never return event IDs, provider references, customer IDs or raw payloads.
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'kind',CASE WHEN kind IN ('trial','activate','change','renew','failed','cancel_at_end',
      'resume','cancel','refund') THEN kind ELSE 'unknown' END,
    'at',at,
    'amountCents',CASE WHEN kind='refund' AND details->>'kind'='refund'
      AND details->>'amountCents' ~ '^[1-9][0-9]{0,9}$' THEN (details->>'amountCents')::bigint END
  ) ORDER BY seq DESC),'[]'::jsonb) INTO recent
  FROM (SELECT seq,kind,at,details FROM postral.history WHERE org=tenant ORDER BY seq DESC LIMIT 50) h;

  -- Match the scope and units used by each admission rule. Existing usage is
  -- still visible after expiry, with zero remaining capacity.
  SELECT jsonb_build_object(
    'channels',postral.quota_summary(
      (SELECT count(*) FROM public."Integration" WHERE "organizationId"=tenant
        AND NOT disabled AND "deletedAt" IS NULL),postral.capacity(tenant,'channels')),
    'scheduled',postral.quota_summary(
      (SELECT count(*) FROM public."Post" WHERE "organizationId"=tenant
        AND state='QUEUE' AND "parentPostId" IS NULL AND "deletedAt" IS NULL),
      postral.capacity(tenant,'scheduled')),
    'storageBytes',postral.quota_summary(
      (SELECT coalesce(sum(greatest("fileSize",0)),0) FROM public."Media"
        WHERE "organizationId"=tenant AND "deletedAt" IS NULL),
      postral.capacity(tenant,'storageGiB')::bigint * 1073741824),
    'localDrafts',postral.quota_summary(
      (SELECT count(*) FROM postral.draft_attempt WHERE org=tenant
        AND reserved_at>=midnight AND reserved_at<midnight+interval '24 hours'),
      postral.capacity(tenant,'localDrafts'))
  ) INTO quota;

  RETURN jsonb_build_object(
    'orgId',tenant,
    'contract',jsonb_build_object(
      'plan',CASE WHEN tier IS NULL THEN 'unknown' ELSE c.plan END,
      'cycle',c.cycle,
      'state',CASE WHEN c.state='cancelled' THEN 'cancelled'
                   WHEN c.ends<=observed_at THEN 'expired' ELSE c.state END,
      'starts',c.starts,'ends',c.ends,'trialEnd',c.trial_end,'version',c.version,
      'currency',catalog_body->'currency','monthlyCents',tier->'monthlyCents',
      'annualCents',tier->'annualCents'),
    'quota',quota,'history',recent,
    'reconciliation',jsonb_build_object('status',CASE WHEN cardinality(issues)=0 THEN 'ok' ELSE 'review' END,
                                        'issues',issues)
  );
END $$;
REVOKE ALL ON FUNCTION postral.subscription_summary(text,text) FROM PUBLIC;
COMMIT;
