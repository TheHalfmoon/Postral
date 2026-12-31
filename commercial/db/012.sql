-- Time-order a tenant's recent attempts independently of Post changes.
BEGIN;
CREATE INDEX delivery_history ON postral.delivery(org,consented_at DESC,job DESC);
CREATE INDEX delivery_archive_history ON postral.delivery_archive(org,consented_at DESC,job DESC);
CREATE INDEX dispatch_history ON postral.dispatch(org,created_at DESC,post DESC);
COMMIT;
