-- The credential belongs to an account, independent of tenant membership.
-- Store neither credential material nor a copy of the mailbox address.
BEGIN;
CREATE FUNCTION postral.audit_password_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO postral.audit(org,actor,action) VALUES ('platform',NEW.id,'password-changed');
 RETURN NEW;
END;
$$;
CREATE TRIGGER postral_password_change AFTER UPDATE OF password ON public."User"
 FOR EACH ROW WHEN (NEW."deletedAt" IS NULL AND NEW."providerName"='LOCAL'
   AND OLD.password IS NOT NULL AND NEW.password IS NOT NULL
   AND NEW.password IS DISTINCT FROM OLD.password)
 EXECUTE FUNCTION postral.audit_password_change();
COMMIT;
