-- One immutable escalation per delivery attempt. A record does not
-- acknowledge a provider response or change the worker's retry decision.
BEGIN;
CREATE TABLE postral.publication_incident (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 job uuid NOT NULL UNIQUE,
 org text NOT NULL,
 actor text NOT NULL,
 observed text NOT NULL CHECK (observed IN ('blocked','rejected','uncertain','restore_review')),
 opened_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
REVOKE ALL ON postral.publication_incident FROM PUBLIC;
COMMIT;
