-- Retry-safe single-draft creation for the owner review queue.
BEGIN;
CREATE TABLE postral.draft_request (
  org text NOT NULL REFERENCES public."Organization"(id) ON DELETE CASCADE,
  request uuid NOT NULL,
  actor text NOT NULL,
  space uuid NOT NULL,
  brand uuid NOT NULL,
  channel text NOT NULL,
  post text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (org, request),
  UNIQUE(post)
);
-- Keep the request key after draft deletion. A retry must never recreate content.
COMMIT;
