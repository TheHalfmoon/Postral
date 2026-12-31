-- Recheck the receipt and current account both before and after a public read.
BEGIN;
CREATE VIEW postral.readable_delivery AS
SELECT a.job,a.account,a.remote_id
FROM postral.delivery a
JOIN postral.dispatch d USING(org,post,revision)
JOIN postral.channel_brand c USING(org,space,brand,channel)
JOIN public."Integration" i ON (i."organizationId",i.id,i."internalId")=(a.org,d.channel,a.account)
JOIN public."Post" p ON (p."organizationId",p.id,p."integrationId",p."releaseId")=
  (a.org,a.post,d.channel,a.remote_id)
WHERE a.status='confirmed'
  AND p.state='PUBLISHED' AND p."publishedAt" IS NOT NULL AND p."deletedAt" IS NULL
  AND i."providerIdentifier"='mastodon' AND i.type='social' AND i."deletedAt" IS NULL
  AND NOT i.disabled AND NOT i."refreshNeeded" AND NOT i."inBetweenSteps"
  AND (i."tokenExpiration" IS NULL OR i."tokenExpiration">statement_timestamp() AT TIME ZONE 'UTC')
  AND postral.capacity(a.org,'channels')>0;
CREATE OR REPLACE VIEW postral.visible_snapshot AS
SELECT x.job,x.observed_at,coalesce((
  SELECT jsonb_object_agg(key,value) FROM jsonb_each(x.counts)
  WHERE key IN ('Favorites','Boosts','Replies','Quotes')
    AND CASE WHEN jsonb_typeof(value)='number' THEN
      -- Explicit bounds keep the boolean tree stable across pg_dump and restore.
      value::numeric>=0 AND value::numeric<=9007199254740991
      AND trunc(value::numeric)=value::numeric END
),'{}'::jsonb) AS counts
FROM postral.delivery_snapshot x
JOIN postral.readable_delivery a USING(job)
WHERE x.observed_at<=statement_timestamp();
COMMIT;
