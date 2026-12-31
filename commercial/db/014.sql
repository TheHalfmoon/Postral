-- The first key identifies a complete two-destination submission.
-- Each Post keeps its own group, revision, approval and eventual receipt.
BEGIN;
ALTER TABLE postral.draft_request ADD COLUMN paired_with uuid,
  ADD CONSTRAINT draft_pair_other CHECK (paired_with<>request),
  ADD CONSTRAINT draft_pair_unique UNIQUE(org,paired_with),
  ADD CONSTRAINT draft_pair_key FOREIGN KEY(org,paired_with)
    REFERENCES postral.draft_request(org,request) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX review_history ON postral.review(org,at DESC,post DESC);
COMMIT;
