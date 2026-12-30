# Running and recovering a private build

## Choose a writer

For one owner, use either the Windows Studio profile or the personal server profile. Keep their databases separate. The desktop, desktop worker and CLI use one SQLite schema, but replicated copies are not coordinated and must never both become publishing authorities. Server access is described in [personal-server.md](personal-server.md). For UI and recovery commands see [desktop.md](desktop.md). Agent scope and API examples are in [local-api.md](local-api.md). The operational targets in both native profiles are simulations. Never place real customer content or credentials in a qualification profile.

The acquired full application is separately retained. Its development stack uses PostgreSQL, Redis and Temporal. The all-in-one reference Compose file builds a local image. It is a development candidate. Configure a private JWT secret, unique database credentials, allowed callback URLs and a private upload directory for an isolated lab. Validate with `docker compose config --quiet`. With a working daemon, use a unique project name and `docker compose -p postral-lab up --build` on a host free of conflicting container names and ports. The Docker engine was offline during review. Never run the acquired publication scripts, GitHub workflows or production database reset commands as installation steps.

For later multi-user deployment, put TLS termination at an owner-controlled proxy, preserve the original host and forwarded scheme, enforce request size and timeouts, keep DB, Temporal, Redis and diagnostics private and require independent tenant authorization tests before access. Disable open registration after controlled onboarding. Confirm destination allowlists and configure provider apps separately. The single-owner binary has no team identity model and must stay on loopback. Keep local diagnostics free of draft bodies and credentials.

## Reproduce PostgreSQL and migration tests

The export selects live organizations, provider identifiers, post relationships and media metadata. It intentionally omits provider authorization, users, private account settings and commercial state. The export may contain sensitive text and references. Keep it on a protected local volume. Use a new private directory for each test.

On the qualified workstation, from the repository root, generate an empty-database schema using Prisma 6.5.0, then use a private temporary Unix socket with PostgreSQL 18 in Ubuntu WSL. The schema URL is a synthetic placeholder for Prisma's parser. The fixture script creates its own local cluster.

```powershell
$env:DATABASE_URL='postgresql://localhost:5432/postral_fixture'
rtk proxy node_modules/.bin/prisma.cmd migrate diff --from-empty --to-schema-datamodel libraries/nestjs-libraries/src/database/prisma/schema.prisma --script --output D:/Postral-work/schema.sql
rtk proxy wsl -d Ubuntu -- bash /mnt/d/Postral/tools/pg-fixture.sh /mnt/d/Postral-work/schema.sql /mnt/d/Postral-work/export.json
rtk proxy python -X utf8 tools/test-import.py D:/Postral-work/export.json D:/Postral-work/target/release/postral.exe
```

For a separate authorized test snapshot run psql with `-XAtq -v ON_ERROR_STOP=1 -f tools/export.sql` using read-only access, with output redirected as UTF-8 into a new file. Run `python tools/import.py export.json new-profile.db` and then `postral --db new-profile.db verify`. Existing files are rejected. Keep the original unchanged. The importer checks brand ownership and references before committing. Uncomplicated X and Threads text can become **drafts only**. Original dates remain in staged_posts.due for review. Disabled accounts, unsupported providers, threaded children, recurrence and attachments are quarantined. The importer stages metadata only. It does not fetch media, validate asset bytes, migrate full histories, resolve identities, reactivate schedules or offer automatic reverse sync.

## Cutover controls

Back up application state and media with matching keys and a tested pg_dump/pg_restore pair. Inventory deployed schema drift and stop source writers before taking the definitive export. Compare counts, owners, original dates, media hashes, rendered calendars and a sample of each workflow. Any missing record, quarantined feature without an accepted solution or unresolved delivery prevents activation. Rollback keeps the original snapshot authoritative. Stop replacement workers, reconcile known receipts and recover the compatible original application plus database. Database downgrades are never automatic. The current slice is not eligible for production cutover.
