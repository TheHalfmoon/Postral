# P02b and P05 draft persistence comparison

This [paired test](../evidence/P05/roundtrip.json) covers one draft and calendar path
from the imported tree and the working checkout. P02b and P05 remain partial.
The [full-stack procedure](master-plan-v1/continuation.md) still applies.

## Results

Both versions returned one row to A on the chosen UTC day, zero the next day and
zero to B on the chosen day. The generated post and group IDs survived refresh and
restart. The draft retained its original date, text, channel and state. The original
creation and two unguarded edits produced three workflow lookups on each side.
No workflow starts were recorded in any test case.

**Omitting the version retains the original behavior.** B's attempted edit raised a
404 and left A's row unchanged. Within A, a second editor holding only the original
ID overwrote the first editor's update. The existing client response contains only
`postId` and `integration`. Clients that omit the version can still lose edits.

**Declaring the version changes the result.** Both versions received the same two
edits with the same group and timestamp. The imported service ignored the additional
field and saved both edits. The adapted service saved the first edit and raised a
409 on the second. The imported service entered workflow maintenance twice. The
adapted service skipped it for every guarded request. Both differences are intentional.

## Opt in from an editor

Load the draft through `GET /posts/:id`. For an existing single-channel, single-entry
draft, send the normal `POST /posts` body with these values taken from the same read.

| Request field | Value |
| --- | --- |
| `type` | `"draft"` |
| `shortLink` | `false` |
| `expectedVersion` | The exact `posts[0].updatedAt` ISO timestamp, including milliseconds and `Z` |
| `posts[0].group` | The editor's original group |
| `posts[0].value[0].id` | The original draft ID |
| `posts[0].integration.id` | The original channel ID |

Keep the existing date, settings, media and tag fields in the request. A successful
guarded save returns `version` and `group` alongside the normal response fields. Use
these for the next save. On a conflict, reload, show the changes and ask the editor
to reconcile them. Retrying automatically with a new version would discard the
other editor's work.

The service raises a 400 for malformed versions, multiple entries, new drafts
without IDs, short links or other save modes. Missing, deleted or foreign draft IDs
raise a 404. A stale version, changed group, different channel, non-draft state or
existing thread raises a 409. These are service exceptions. Earlier controller
validation can reject invalid requests before this path.

The repository compares the ID, organization, channel, group, timestamp, draft state,
deletion flag and root status in one conditional PostgreSQL update. It advances the
timestamp by at least one millisecond, checks the channel and thread, and updates
tags inside the same Prisma transaction. No schema change is required. Existing
clients must explicitly adopt the protocol. Automation subscriptions and comment
maintenance remain outside the transaction. Guarded edits only change existing
drafts. Looking up and terminating workflows after commit could interfere with a
newer schedule, so the guarded path never calls workflow maintenance.

## Reproduce

Run as an ordinary Linux user from the checkout with the pinned Git tree available.
The recorded environment used Ubuntu on WSL, Node 22, PostgreSQL 18, the frozen
workspace dependencies and Prisma 6.5.0. Generate the Prisma client from the tracked
schema first. The runner compares its schema byte for byte and needs the matching
Prisma engine cache for Debian OpenSSL 3, including SHA-256 files. A Windows-generated
client can use these Linux engines. No Docker daemon or application secrets are needed.

From PowerShell on the qualified host, run

```powershell
rtk proxy wsl.exe -d Ubuntu -- bash tools/pg-roundtrip.sh --check
```

From Linux, run `bash tools/pg-roundtrip.sh --check`. Use `--write` to replace the
evidence only after reviewing changes. The check compares the whole report, including
tool versions and source hashes. A different tool version can cause a diff.

The [shell runner](../tools/pg-roundtrip.sh) creates a private temporary cluster
with peer authentication, Unix socket only and separate empty databases. It builds
separate SQL from each revision's Prisma schema and verifies the candidate's
additional feed interval column with its one-hour default. Both databases run the create
phase, stops and restarts PostgreSQL, then runs the read phase in a new Node process.
An exit trap stops this cluster and deletes its directory. The runner does not accept
a database URL. Prisma verifies the server's data directory and socket before writes.

## What the test exercises

The [Node runner](../tools/pg-roundtrip.cjs) reads pinned Git blobs from tree
`6f77abbb596cc4581063bd4926987b94f358d8b0` and reads current files from disk.
It permits the workspace package rename and checks recorded hashes for the DTO,
service and repository changed by [identity replay](../tools/identity_transform.py).
It transpiles each side separately against the same generated Prisma client.
The evidence records both sets of hashes. A source change needs review before replay.

- Two synthetic local users each have a SUPERADMIN membership in a separate
  organization. A has a disabled, disconnected Threads channel with an empty token.
- `PostsService.createPost` receives a prepared draft with no media or links.
  `PostsRepository.createOrUpdatePost` persists it through `PrismaRepository`.
- `PostsController.getPosts` calls the inherited service, repository and calendar
  codec. The test expands the JSON response and compares the owner, channel, text,
  date, ID and state against PostgreSQL. It repeats the read before and after restart.
  The captured row masks random IDs only after checking their actual values.
- A foreign edit through the service must raise a 404 exception and leave the
  original untouched. Two sequential edits then reuse the original ID. A second
  pair also supplies the original timestamp and group.
- The adapted service additionally receives two concurrent guarded submissions
  with the same version and group. A future fixture timestamp tests a writer whose
  clock is behind. Only one save succeeds, including when the group stays fixed.
- Tags with identical names in A and B exercise organization filtering. A temporary
  constraint rejecting a tag insert forces a failure after the post update and
  earlier tag removal. Both the prior draft and prior tag must survive rollback.

## Boundaries

The test invokes selected TypeScript methods directly. It skips application startup,
HTTP, authentication, guard and DTO handling, create-controller validation, uploads,
Redis and actual provider execution. Organization IDs are supplied by the fixture.
The integration manager returns no adapter. Sentry metrics and Temporal are recording
doubles. The workflow list is empty. No provider, email or workflow worker runs.
The comparison cannot establish end-to-end tenant authorization or publication behavior.
