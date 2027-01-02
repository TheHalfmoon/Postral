-- Enterprise contracts, tax configuration, granted subscriptions (DELTA-GRANT),
-- cancellation feedback (DELTA-CANCEL), UTM attribution and operator aggregates.
BEGIN;

CREATE TABLE postral.enterprise_contract (
  org text PRIMARY KEY REFERENCES postral.contract(org) ON DELETE CASCADE,
  contract_ref text NOT NULL CHECK(length(btrim(contract_ref)) >= 3 AND length(btrim(contract_ref)) <= 64 AND contract_ref !~ '[<>[:cntrl:]]'),
  custom_channels int NOT NULL CHECK(custom_channels BETWEEN 1 AND 10000),
  custom_members int NOT NULL CHECK(custom_members BETWEEN 1 AND 1000),
  custom_storage_gib int NOT NULL CHECK(custom_storage_gib BETWEEN 1 AND 10000),
  invoicing_mode text NOT NULL CHECK(invoicing_mode IN ('net30','annual_invoice','manual')),
  approved_by text NOT NULL REFERENCES public."User"(id) ON DELETE RESTRICT,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  CHECK(ends_at > starts_at)
);
REVOKE ALL ON postral.enterprise_contract FROM PUBLIC;

CREATE TABLE postral.tax_profile (
  org text PRIMARY KEY REFERENCES postral.contract(org) ON DELETE CASCADE,
  country_code text NOT NULL CHECK(country_code ~ '^[A-Z]{2}$'),
  tax_scheme text NOT NULL CHECK(tax_scheme IN ('none','vat','zatca','gst','sales_tax')),
  rate_bps int NOT NULL CHECK(rate_bps BETWEEN 0 AND 3000),
  tax_inclusive boolean NOT NULL DEFAULT false,
  tax_id_digest bytea,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
REVOKE ALL ON postral.tax_profile FROM PUBLIC;

CREATE TABLE postral.granted_subscription (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org text NOT NULL REFERENCES postral.contract(org) ON DELETE CASCADE,
  plan text NOT NULL CHECK(plan IN ('creator','professional','business','agency','enterprise')),
  granted_by text NOT NULL REFERENCES public."User"(id) ON DELETE RESTRICT,
  reason text NOT NULL CHECK(length(btrim(reason)) >= 3 AND length(btrim(reason)) <= 200 AND reason !~ '[<>[:cntrl:]]'),
  starts_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  ends_at timestamptz NOT NULL,
  revoked_at timestamptz,
  CHECK(ends_at > starts_at)
);
REVOKE ALL ON postral.granted_subscription FROM PUBLIC;

CREATE TABLE postral.cancellation_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org text NOT NULL REFERENCES postral.contract(org) ON DELETE CASCADE,
  actor text NOT NULL REFERENCES public."User"(id) ON DELETE RESTRICT,
  reason text NOT NULL CHECK(reason IN ('price','missing_feature','temporary_pause','switched_tool','other')),
  detail text NOT NULL DEFAULT '' CHECK(length(detail) <= 500 AND detail !~ '[<>]'),
  retention_offer_shown boolean NOT NULL DEFAULT false,
  retention_offer_accepted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
REVOKE ALL ON postral.cancellation_feedback FROM PUBLIC;

CREATE TABLE postral.utm_campaign (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org text NOT NULL,
  space uuid NOT NULL,
  brand uuid NOT NULL,
  slug text NOT NULL CHECK(slug ~ '^[a-z0-9][a-z0-9_-]{1,63}$'),
  utm_source text NOT NULL CHECK(length(btrim(utm_source)) BETWEEN 1 AND 64),
  utm_medium text NOT NULL CHECK(length(btrim(utm_medium)) BETWEEN 1 AND 64),
  utm_campaign text NOT NULL CHECK(length(btrim(utm_campaign)) BETWEEN 1 AND 64),
  utm_content text NOT NULL DEFAULT '' CHECK(length(utm_content) <= 64),
  landing_path text NOT NULL CHECK(landing_path ~ '^/[A-Za-z0-9._/?=&%-]{0,200}$'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(org,space,brand,slug),
  FOREIGN KEY(org,space,brand) REFERENCES postral.brand(org,space,id) ON DELETE CASCADE
);
REVOKE ALL ON postral.utm_campaign FROM PUBLIC;

CREATE TABLE postral.attribution_event (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org text NOT NULL,
  campaign uuid NOT NULL REFERENCES postral.utm_campaign(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK(kind IN ('click','visit','conversion')),
  value_cents int NOT NULL DEFAULT 0 CHECK(value_cents >= 0),
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX attribution_campaign_idx ON postral.attribution_event(org,campaign,kind,occurred_at DESC);
REVOKE ALL ON postral.attribution_event FROM PUBLIC;

CREATE FUNCTION postral.grant_subscription(
  tenant text, operator_id text, tier text, until_at timestamptz, justification text
) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE gid uuid;
BEGIN
  IF NOT EXISTS(SELECT FROM public."User" WHERE id=operator_id AND "isSuperAdmin" AND activated AND "deletedAt" IS NULL) THEN
    RAISE EXCEPTION 'platform operator required' USING ERRCODE='42501';
  END IF;
  PERFORM 1 FROM postral.contract WHERE org=tenant FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'contract required' USING ERRCODE='23514'; END IF;
  INSERT INTO postral.granted_subscription(org,plan,granted_by,reason,ends_at)
  VALUES(tenant,tier,operator_id,btrim(justification),until_at) RETURNING id INTO gid;
  UPDATE postral.contract SET plan=tier, state='active', ends=greatest(ends,until_at) WHERE org=tenant;
  INSERT INTO postral.audit(org,actor,action,target) VALUES(tenant,operator_id,'subscription-granted',gid::text);
  RETURN gid;
END $$;
REVOKE ALL ON FUNCTION postral.grant_subscription(text,text,text,timestamptz,text) FROM PUBLIC;

CREATE FUNCTION postral.operator_revenue_summary(operator_id text)
RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS(SELECT FROM public."User" WHERE id=operator_id AND "isSuperAdmin" AND activated AND "deletedAt" IS NULL) THEN
    RAISE EXCEPTION 'platform operator required' USING ERRCODE='42501';
  END IF;
  INSERT INTO postral.audit(org,actor,action) VALUES('platform',operator_id,'inspect-revenue');
  RETURN (
    SELECT jsonb_build_object(
      'activeContracts', count(*) FILTER (WHERE c.state='active'),
      'trialContracts', count(*) FILTER (WHERE c.state='trial'),
      'graceContracts', count(*) FILTER (WHERE c.state='grace'),
      'cancelledContracts', count(*) FILTER (WHERE c.state='cancelled'),
      'grantedActive', (SELECT count(*) FROM postral.granted_subscription g WHERE g.revoked_at IS NULL AND g.ends_at > clock_timestamp()),
      'enterpriseContracts', (SELECT count(*) FROM postral.enterprise_contract e WHERE e.ends_at > clock_timestamp()),
      'estimatedMrrCents', coalesce(sum(coalesce((cat.body#>>ARRAY['plans',c.plan,'monthlyCents'])::int,0)) FILTER (WHERE c.state IN ('active','ending')),0)
    )
    FROM postral.contract c JOIN postral.catalog cat USING(version)
  );
END $$;
REVOKE ALL ON FUNCTION postral.operator_revenue_summary(text) FROM PUBLIC;

COMMIT;
