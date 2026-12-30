# P02b and P05 draft persistence comparison

This [paired test](../evidence/P05/roundtrip.json) covers one draft and calendar path
from the imported tree and the working checkout. P02b and P05 remain partial.
The [full-stack procedure](master-plan-v1/continuation.md) still applies.

## Results

Both versions returned one row to A on the chosen UTC day, zero the next day and
zero to B on the chosen day. The generated post and group IDs survived refresh and
restart. The draft retained its original date, text, channel and state. Each run
recorded three workflow lookups across creation and two edits, with zero starts.

**Both versions accepted a stale edit.** B's attempted edit raised a 404 and left
A's row unchanged. Within A, a second editor holding the original ID overwrote the
first editor's update. There is no expected revision in this service call. Matching
the reference therefore leaves a risk of lost edits.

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
SQL with Prisma's empty-schema diff, applies it to both databases, runs the create
phase, stops and restarts PostgreSQL, then runs the read phase in a new Node process.
An exit trap stops this cluster and deletes its directory. The runner does not accept
a database URL. Prisma verifies the server's data directory and socket before writes.

## What the test exercises

The [Node runner](../tools/pg-roundtrip.cjs) reads pinned Git blobs from tree
`6f77abbb596cc4581063bd4926987b94f358d8b0` and reads current files from disk.
It permits the workspace package rename and otherwise requires matching source.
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
- A foreign edit through the service must return a 404 exception and leave the
  original untouched. Then two edits reuse the ID read at the start of the test.
  This tests a sequential stale editor. It does not simulate simultaneous writes.

## Boundaries

The test invokes selected TypeScript methods directly. It skips application startup,
HTTP, authentication, guard and DTO handling, create-controller validation, uploads,
Redis and actual provider execution. Organization IDs are supplied by the fixture.
The integration manager returns no adapter. Sentry metrics and Temporal are recording
doubles. The workflow list is empty. No provider, email or workflow worker runs.
The comparison cannot establish end-to-end tenant authorization or publication behavior.
