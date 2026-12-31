-- A completed three-part Studio proposal authorizes one explicit transfer.
-- No prompts or unsaved model output are retained. Trial closure cascades
-- through draft_attempt after removing the draft request rows.
BEGIN;
CREATE TABLE postral.campaign_proposal (
  org text NOT NULL,
  request_id uuid NOT NULL,
  PRIMARY KEY(org,request_id),
  FOREIGN KEY(org,request_id) REFERENCES postral.draft_attempt(org,request_id) ON DELETE CASCADE
);

ALTER TABLE postral.draft_request
  ADD COLUMN campaign_id uuid,
  ADD COLUMN campaign_index integer,
  ADD FOREIGN KEY(org,campaign_id) REFERENCES postral.campaign_proposal(org,request_id),
  ADD UNIQUE(org,campaign_id,campaign_index),
  ADD CHECK (
    (campaign_id IS NULL AND campaign_index IS NULL) OR
    (campaign_id IS NOT NULL AND campaign_index IS NOT NULL AND campaign_index BETWEEN 1 AND 3
      AND paired_with IS NULL AND (campaign_index=1)=(request=campaign_id))
  );
COMMIT;
