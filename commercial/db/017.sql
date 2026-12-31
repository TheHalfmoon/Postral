-- The retained membership API and the in-app invitation queue must compete
-- for the same seats. Community databases do not install this migration.
BEGIN;
CREATE OR REPLACE FUNCTION postral.seats(tenant text) RETURNS int LANGUAGE sql VOLATILE AS $$
 SELECT count(*)::int FROM (
   SELECT "userId" FROM public."UserOrganization"
     WHERE "organizationId"=tenant AND (NOT disabled OR role='SUPERADMIN')
   UNION
   SELECT recipient FROM postral.workspace_invite WHERE org=tenant AND revoked IS NULL
     AND (accepted IS NOT NULL OR expires>clock_timestamp())
 ) occupied
$$;
CREATE FUNCTION postral.enforce_organization_seats() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='UPDATE' THEN
   IF (OLD."userId",OLD."organizationId") IS DISTINCT FROM (NEW."userId",NEW."organizationId") THEN
     RAISE EXCEPTION 'membership identity changed' USING ERRCODE='23514';
   END IF;
   -- Suspension of an owner never frees a seat. Existing roles can always
   -- be suspended or restored to an already reserved owner seat.
   IF NOT OLD.disabled OR OLD.role='SUPERADMIN' THEN RETURN NEW; END IF;
 END IF;
 IF NEW.disabled AND NEW.role<>'SUPERADMIN' THEN RETURN NEW; END IF;
 PERFORM 1 FROM public."Organization" WHERE id=NEW."organizationId" FOR NO KEY UPDATE;
 -- Account creation precedes Cloud enrollment. Existing members count at
 -- enrollment and consume all available capacity on a subsequent downgrade.
 UPDATE postral.contract SET admissions=admissions+1 WHERE org=NEW."organizationId";
 IF FOUND AND postral.seats(NEW."organizationId")>postral.capacity(NEW."organizationId",'members') THEN
   RAISE EXCEPTION 'member limit reached' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER validate_organization_seats AFTER INSERT OR UPDATE OF disabled,role,"userId","organizationId"
 ON public."UserOrganization" FOR EACH ROW EXECUTE FUNCTION postral.enforce_organization_seats();
COMMIT;
