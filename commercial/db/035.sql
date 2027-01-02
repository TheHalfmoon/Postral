-- Configurable data retention controls, customer support escalation SLA tracking
-- and scoped desktop/mobile/self-hosted client pairing with single scheduler authority.
BEGIN;

CREATE TABLE postral.retention_policy (
  org text PRIMARY KEY REFERENCES postral.contract(org) ON DELETE CASCADE,
  draft_days int NOT NULL DEFAULT 30 CHECK(draft_days BETWEEN 7 AND 3650),
  media_days int NOT NULL DEFAULT 30 CHECK(media_days BETWEEN 7 AND 3650),
  analytics_days int NOT NULL DEFAULT 30 CHECK(analytics_days BETWEEN 7 AND 3650),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
REVOKE ALL ON postral.retention_policy FROM PUBLIC;

CREATE TABLE postral.support_ticket (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org text NOT NULL REFERENCES postral.contract(org) ON DELETE CASCADE,
  requester text NOT NULL REFERENCES public."User"(id) ON DELETE RESTRICT,
  category text NOT NULL CHECK(category IN ('billing','publishing','account','privacy','technical')),
  subject text NOT NULL CHECK(length(btrim(subject)) >= 3 AND length(btrim(subject)) <= 120 AND subject !~ '[<>[:cntrl:]]'),
  redacted_ref text NOT NULL DEFAULT '' CHECK(length(redacted_ref) <= 80 AND redacted_ref !~ '[<>[:cntrl:]]'),
  status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','triaged','resolved_pending_confirm','closed')),
  operator_actor text REFERENCES public."User"(id) ON DELETE RESTRICT,
  opened_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  first_response_at timestamptz,
  resolved_at timestamptz,
  customer_confirmed_at timestamptz,
  CHECK(customer_confirmed_at IS NULL OR resolved_at IS NOT NULL)
);
REVOKE ALL ON postral.support_ticket FROM PUBLIC;

CREATE TABLE postral.client_pairing (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org text NOT NULL REFERENCES postral.contract(org) ON DELETE CASCADE,
  actor text NOT NULL REFERENCES public."User"(id) ON DELETE CASCADE,
  device_label text NOT NULL CHECK(length(btrim(device_label)) >= 1 AND length(btrim(device_label)) <= 64 AND device_label !~ '[<>[:cntrl:]]'),
  platform text NOT NULL CHECK(platform IN ('desktop','mobile_web','ios','android','self_hosted')),
  token_digest bytea NOT NULL UNIQUE,
  scheduler_authority text NOT NULL DEFAULT 'cloud' CHECK(scheduler_authority IN ('cloud','local')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  revoked_at timestamptz
);
-- Enforce single active local scheduler authority per organization.
CREATE UNIQUE INDEX single_local_authority ON postral.client_pairing(org)
  WHERE revoked_at IS NULL AND scheduler_authority = 'local';
REVOKE ALL ON postral.client_pairing FROM PUBLIC;

CREATE FUNCTION postral.apply_retention(tenant text, person text)
RETURNS int LANGUAGE plpgsql AS $$
DECLARE policy postral.retention_policy%ROWTYPE; r1 int := 0; r2 int := 0; r3 int := 0;
BEGIN
  IF postral.member_role(tenant,person) IS DISTINCT FROM 'SUPERADMIN' THEN
    RAISE EXCEPTION 'owner required' USING ERRCODE='42501';
  END IF;
  SELECT * INTO policy FROM postral.retention_policy WHERE org=tenant;
  IF NOT FOUND THEN RETURN 0; END IF;
  WITH pruned AS (
    DELETE FROM postral.draft_revision
    WHERE org=tenant AND autosave = true
      AND created_at < clock_timestamp() - (policy.draft_days * interval '1 day')
    RETURNING id
  ) SELECT count(*) INTO r1 FROM pruned;
  WITH pruned_media AS (
    DELETE FROM postral.media_derivative
    WHERE org=tenant
      AND created_at < clock_timestamp() - (policy.media_days * interval '1 day')
    RETURNING id
  ) SELECT count(*) INTO r2 FROM pruned_media;
  WITH pruned_attr AS (
    DELETE FROM postral.attribution_event
    WHERE org=tenant
      AND occurred_at < clock_timestamp() - (policy.analytics_days * interval '1 day')
    RETURNING id
  ) SELECT count(*) INTO r3 FROM pruned_attr;
  INSERT INTO postral.audit(org,actor,action,target) VALUES(tenant,person,'retention-applied',(r1 + r2 + r3)::text);
  RETURN r1 + r2 + r3;
END $$;
REVOKE ALL ON FUNCTION postral.apply_retention(text,text) FROM PUBLIC;

COMMIT;
