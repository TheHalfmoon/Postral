-- Support disposition is independent of delivery state and provider receipts.
BEGIN;
ALTER TABLE postral.publication_incident ADD COLUMN phase text NOT NULL DEFAULT 'open'
  CHECK (phase IN ('open','reviewing','closed') AND
    (phase <> 'closed' OR observed IN ('blocked','rejected')));
COMMIT;
