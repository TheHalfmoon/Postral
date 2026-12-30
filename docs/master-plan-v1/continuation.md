# Implementation acceptance after the public import

This is an amendment to the [master plan](Plan.md). Keep the original Git tree and every existing requirement ID. A source comparison is useful even when a service is unavailable. Only an observed behavior can close a behavioral requirement. No simulation can satisfy a live provider test.

## How to apply the cases

Use the [register](register.json) to look up a requirement by ID. Its scenario links to a work order. For that specific behavior, inspect the listed files and original sources, run the positive case, force the negative case, and compare resulting data, user-visible changes and external effects. Record the fixture, environment, outcome and limitations alongside the test evidence. Use the rollback step if the negative case fails. A shared scenario never grants credit to sibling requirements.

Run `python -B tools/milestones.py` then `python -B tools/check_start.py` from a full checkout. [The trace check](../../tools/acceptance.py) compares all 455 requirement identities, ownership, source references and original behaviors against the founder-reviewed commit. It rejects deleted or merged parity rows, unexplained loss of credit, missing proof paths and missing scenario files. Rebuild [the dashboard](dashboard.html) with `python -B tools/dashboard.py` and the Markdown progress page with `python -B tools/github-report.py`. Review changed evidence before accepting either output.

Section 33 requests representative tests. A verified case in that section means the named test exercised a condition and checked its consequences. Endurance, live integrations and platform qualification each require their own evidence. The [independent assessment](../../evidence/P22/reliability-review.md) records the initial gaps.

## P01, P02 and P05

Use the full GitHub clone with line-ending conversion disabled. Run the commands in [repository checks](../repository.md). Reuse the exact import through Git objects. Do not fetch a second working copy for static comparisons.

1. The original compilation and failure record is under [P02](../../evidence/P02). Preserve the original manifest and lock. The missing Nx configuration, absent original tests and removed command method remain original failures. A build that fails before startup cannot establish runtime behavior. Restrict subsequent comparisons to code that can run independently and identify any repair needed for joint startup.
2. Run the adapted build commands in [verification](../verification.md) on the repaired revision. Require successful exits for the relevant SDK, Nest entry points, Next page generation and actual nonempty tests. A repaired candidate does not replace the original observation. Repeat identical inputs on the imported tree and candidate. Record inputs, revision, build status, output and reason for every discrepancy under evidence/P05.
3. For the integrated run use an isolated, empty runner with no other Postral services. Reject used ports, pre-existing named containers or shared volumes. Keep application and provider traffic local. Set a disposable project name, bind database, Redis and Temporal to loopback and set all outgoing provider, email, analytics and AI integrations off. Start PostgreSQL and Redis before Temporal. Check database readiness, Redis PING and Temporal health. Generate Prisma from the tracked schema and apply it only to a fresh disposable database. Never reset a development database. Start the existing backend and frontend scripts, then the orchestrator when it can reach only test integrations. Use an isolated browser profile. Keep real publishing and mail credentials absent.
4. Create two synthetic owners and separate organizations. For A seed a disconnected test integration. Verify that a text-only draft containing a mixed-language marker returns a new stable ID and stays a draft. Fetch its calendar interval and its adjacent interval. Require one row in the requested interval, none in the adjacent interval and zero rows for B. Refresh and restart the service, compare organization, body, date and state. Reject a stale write if supported and record any difference from the imported behavior. The disconnected integration must have zero provider calls. Remove the fixture records or destroy only the disposable database after saving counts and sanitized results. Stop only processes and containers created for this test.
5. Compare every mapped controller and feature separately. Preserve differences in defaults, even when intentional. Unexecuted requests, account-dependent checks and private service interactions stay open. A partial stack test must name any substituted boundary.

## P03, P04, P11 and P13

Change owned reference code through tools/identity_transform.py and verify with tools/identity_test.py, tools/identity_scan.py and tools/artifact-identity.py. Replay the pinned artwork and reject obsolete destinations, marks and undeclared changes. Original legal assets, migration identifiers and third-party package coordinates remain inventory exceptions. Use tools/reference-preview.cjs for the localized preview. Capture loaded destinations in a new browser profile and retain failures.

Modify prototype/studio.ts, model.ts and studio.css, run prototype/build.cjs and compare prototype/index.html to the stage produced by native/build.rs. Review native/capabilities/studio.json and native/tauri.conf.json whenever commands change. Build the desktop and test with tools/desktop-check.cjs. Package through tools/desktop-package.cjs and tools/desktop.nsi. Re-extract and compare the payload digest before repeating the browser checks. The executable is unsigned. Signing, clean installation, upgrade and removal stay separate.

## P06 to P08

The source of truth for storage is [migration 001](../../native/migrations/001.sql) followed by explicitly versioned migrations. Preserve globally unique post IDs alongside brand ownership, original creation text, revisions, audit revision and an attempt identifier. Each transition and audit entry commits in one transaction. A different brand reusing a post ID must fail without learning the other brand's content.

|Owner operation|Precondition|Observable result|
|---|---|---|
|draft|Existing brand, new ID, nonblank body, no NUL, local account x or threads|Draft revision 1. Exact creation retry returns the current row. Same ID with different creation fields fails.|
|edit|Draft or approved at the expected revision|Draft, previous approval invalidated. Scheduled or claimed edits fail.|
|approve|Draft|Approved, revision increases once.|
|schedule|Approved, instant from now through epoch second 253402300799|Scheduled at the resolved UTC instant.|
|reschedule|Scheduled and unclaimed|Updated instant, previous revision unusable.|
|cancel|Scheduled and unclaimed|Canceled. In a cancel and claim race only one transition wins.|
|reopen|Canceled or missed|Draft. No implicit approval.|
|bulk|1–500 draft or schedule operations in one brand|Commit the entire set or preserve every original row.|

The rehearsal accepts at most 500 Unicode scalars on threads. The x path has an 8,192-scalar input ceiling and a 280-unit rehearsal counter. Check the limit, one unit over it, emoji, links and Arabic. Provider rules remain separate. The owner CLI admits state changes. MCP requires explicit grants and pagination. The web prototype has separate storage. Compare its duplicate creation, approved edits and time boundaries against the CLI before declaring interchangeability. Check the desktop command error mapping, too.

Use exactly one time input. UTC epoch seconds remain valid. Local time requires an IANA zone and minute precision. Reject gaps. An overlap requires an explicit valid offset in seconds east of UTC. Persist the original zone, local time and resolved offset together. A migrated UTC-only row keeps all three absent. Test a non-hour change and an incorrect offset.

Within one write transaction claim the earliest due row per brand and account, assign a fresh attempt and a 120-second lease and advance the revision. Jobs later than 900 seconds enter missed. Completion must match brand, ID, attempt, revision, state and unexpired lease. A late completion enters uncertain or leaves the recovered row unchanged. A committed attempt can have at most one simulated audit receipt. An uncertain external write must never be retried without independent reconciliation.

Use [the staging guide](../migration-and-operations.md) and tools/test-import.py. Import organizations first. Check account and post parent keys, retain source dates and states in staging and allow eligible text only as unscheduled drafts. Quarantine attachments and unknown targets. Reject foreign-brand references and repeated imports into an occupied destination. Compare source and destination counts, zero eligible claims and the source digest. Restore into a different path. Before exposing the restored file, change scheduled and claimed rows to uncertain, clear leases, advance affected revisions and verify zero restart claims. On failure keep the live profile and discard only the incomplete staging file.

## Further work

Use [the work register](register.json) for IDs, prerequisites, evidence and rollback. Rebuild and test each affected surface after a change. If a stage remains unqualified, keep the TypeScript implementation in place. A physical host, approved integration or real capability remains a separate acceptance condition whenever the requirement calls for one.
