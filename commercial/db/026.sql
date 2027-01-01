-- A personal preference change applies across the user's memberships.
-- Compare only editable fields so worker activity does not invalidate a form.
BEGIN;
CREATE VIEW postral.account_preferences AS
 SELECT id, coalesce(name,'') AS name, coalesce(bio,'') AS bio,
   "sendSuccessEmails" AS success, "sendFailureEmails" AS failure,
   "sendStreakEmails" AS streak, "sendInfoEmails" AS info,
   encode(sha256(convert_to(jsonb_build_array(id,name,bio,"sendSuccessEmails",
     "sendFailureEmails","sendStreakEmails","sendInfoEmails")::text,'UTF8')),'hex') AS revision
 FROM public."User" WHERE activated AND "deletedAt" IS NULL;
REVOKE ALL ON postral.account_preferences FROM PUBLIC;
COMMIT;
