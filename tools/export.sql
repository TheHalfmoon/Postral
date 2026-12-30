-- Run through psql -XAtq on a read-only export connection. Excludes all authentication material.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL TIME ZONE 'UTC';
SELECT json_build_object(
 'schema',1,
 'organizations',coalesce((SELECT json_agg(row_to_json(o)) FROM (SELECT id,name FROM "Organization" WHERE "deletedAt" IS NULL ORDER BY id) o),'[]'),
 'accounts',coalesce((SELECT json_agg(row_to_json(a)) FROM (SELECT id,"organizationId","providerIdentifier",disabled FROM "Integration" WHERE "deletedAt" IS NULL ORDER BY id) a),'[]'),
 'media',coalesce((SELECT json_agg(row_to_json(m)) FROM (SELECT id,"organizationId",path,"fileSize",status FROM "Media" WHERE "deletedAt" IS NULL ORDER BY id) m),'[]'),
 'posts',coalesce((SELECT json_agg(row_to_json(p)) FROM (SELECT id,state,"organizationId","integrationId","parentPostId","group",content,extract(epoch FROM "publishDate")::bigint AS due,image,"intervalInDays" FROM "Post" WHERE "deletedAt" IS NULL ORDER BY id) p),'[]'));
COMMIT;
