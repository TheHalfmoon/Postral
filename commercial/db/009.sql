-- One latest snapshot per confirmed operation. Unknown metrics stay absent.
BEGIN;
ALTER TABLE postral.delivery ADD COLUMN next_read timestamptz;
CREATE TABLE postral.delivery_snapshot (
  job uuid PRIMARY KEY REFERENCES postral.delivery(job) ON DELETE CASCADE,
  observed_at timestamptz NOT NULL,
  counts jsonb NOT NULL CHECK(jsonb_typeof(counts)='object' AND counts<>'{}'::jsonb)
);
COMMIT;
