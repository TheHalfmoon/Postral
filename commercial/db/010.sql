-- Cloud only. An OAuth exchange is the sole source of grant evidence.
-- Existing and restored credentials are never enrolled by a migration.
BEGIN;
CREATE FUNCTION postral.forget_mastodon_grant() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM postral.mastodon_grant WHERE channel=OLD.id;
  RETURN NEW;
END $$;

-- A reconnect may return the same token with missing permissions or a
-- different instance. Invalidate even on an assignment of identical bytes.
-- The OAuth transaction may then record the new grant under the same lock.
CREATE TRIGGER postral_mastodon_credential AFTER UPDATE OF token ON public."Integration"
  FOR EACH ROW EXECUTE FUNCTION postral.forget_mastodon_grant();

CREATE TRIGGER postral_mastodon_identity AFTER UPDATE OF
  "organizationId","internalId","rootInternalId","providerIdentifier",
  "customInstanceDetails","deletedAt",scopes,type ON public."Integration"
  FOR EACH ROW WHEN (
    OLD."organizationId" IS DISTINCT FROM NEW."organizationId" OR
    OLD."internalId" IS DISTINCT FROM NEW."internalId" OR
    OLD."rootInternalId" IS DISTINCT FROM NEW."rootInternalId" OR
    OLD."providerIdentifier" IS DISTINCT FROM NEW."providerIdentifier" OR
    OLD."customInstanceDetails" IS DISTINCT FROM NEW."customInstanceDetails" OR
    OLD."deletedAt" IS DISTINCT FROM NEW."deletedAt" OR
    OLD.scopes IS DISTINCT FROM NEW.scopes OR
    OLD.type IS DISTINCT FROM NEW.type
  ) EXECUTE FUNCTION postral.forget_mastodon_grant();
COMMIT;
