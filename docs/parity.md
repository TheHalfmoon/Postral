# P05 · Reference comparison

**PARTIAL.** The [report](../evidence/P05/parity.json) covers all 68 [register](master-plan-v1/register.json)
IDs. Twenty-nine rows have isolated executable examples. The other 39 have source or declaration evidence
only. Every row still has an open runtime case. Keep the TypeScript implementation available.

## Findings

| Check | Result | Limit |
| --- | --- | --- |
| 35 requested capabilities and 33 controller files | 68 rows compared | Search hits can include irrelevant files. Bulk scheduling has no register hit. |
| 329 distinct source paths | 55 identical, 204 changed only by the workspace namespace substitution, 48 other edits, 22 absent | The absent files are 19 authentication images, two testimonial components and a developer guidance file. The three guarded draft files are now explicit edits. |
| Nest declarations in 33 files | All 275 HTTP routes matched in order | Three decorated handler bodies changed. Guards, filters and middleware were not run. |
| Counter, slicer, links and post codecs | 18 of 18 examples matched | Both sides use the same installed dependencies. Calendar and history tests round-trip synthetic JSON. |
| Provider methods | 42 length cases across 36 adapter entries and six inline-image cases matched | Includes inherited methods and X account and article variants. Registration, payloads and live support remain open. |
| Controller bodies | 19 of 20 examples matched | Services, validation results, exceptions and redirects are test doubles. |
| SDK list request construction | One of two examples matched | A recording function intercepted requests before transport. |

**Two defaults differ in 88 comparisons.** The mobile callback returned a 302 to
`postiz://auth/callback` on the baseline and `postral://auth/callback` on the current app.
With an explicit scheme the redirect and query encoding matched. The SDK changed its default
base from the hosted API to `http://localhost:3000`. With the same explicit base the request
method, path and encoded filters matched. The callback is linked from two rows. This accounts
for three rows with fixture differences. Counts across rows overlap.

The separate [PostgreSQL comparison](pg-roundtrip.md) tests real persistence. Unversioned saves preserve the original behavior. The opt-in single-draft version check intentionally rejects a stale edit. Its additional cases are outside the 88 isolated comparisons.

The other changed route bodies update billing cancellation mail and the unauthenticated
channel-limit response. Outside those bodies, the research command now checks consent and
configuration, preview comments have their own translation catalog, and Compose selects a
local engineering image. Matching method signatures cannot establish that the application
starts or that clients see equivalent responses.

The empty bulk scheduling search result deserves further investigation. The
[post DTO](../libraries/nestjs-libraries/src/dtos/posts/create.post.dto.ts) allows an array of posts
and per-channel dates. The [posts handler](../apps/backend/src/api/routes/posts.controller.ts)
accepted two items with a successful validation double and stopped before writing when the
second failed validation. A draft tolerated invalid settings and excess length but failed an
empty-content check. The double supplies these flags. Separate scheduling, persistence and
worker execution remain untested. Likewise, organization switching is only a candidate for
workspace behavior, and comment resolution does not establish required approval.

## Reproduce offline

Use the repository root, a complete local Git object store, Node 22 and the frozen workspace
dependencies. The recorded run used Node 22.24.0. The script needs no private configuration.

```sh
rtk proxy node tools/compare-reference.cjs --check
```

The check rebuilds the report in memory and compares it with the saved evidence.
To regenerate after reviewing a change, run `rtk proxy node tools/compare-reference.cjs`
and inspect the diff. New or changed executable bodies need review before the runner allows
them. Neither invocation changes the planning register.

The runner reads baseline blobs using `git cat-file --batch` against tree
`6f77abbb596cc4581063bd4926987b94f358d8b0` and reads candidate files from the working
checkout, including local edits. `inventorySha256` fingerprints the selected paths and their
SHA-256 values. Text uses LF, images use raw bytes and a shared hash is stored once.
The namespace test performs only a quoted `@gitroom/` to `@postral/` substitution.
Other differences include comments and wording. Their presence alone does not identify a defect.

## Read the report

- Each row keeps the original `source` list and any additional `supplemental` paths.
  `result` highlights the first applicable finding in this order — route drift, fixture
  difference, register gap, missing files, other source edits, namespace edits, identical
  source. Inspect `counts` and `changedBodies` for concurrent findings.
- Join paths to `sources` and `routes`. TypeScript extracts the controller decorators, verb,
  path, handler name and complete method declaration including method and parameter decorators.
  Each route file records ordered endpoints and the digest of those declarations. Body text
  is compared separately. The comparison does not resolve imported DTOs or runtime bindings.
- Join `fixtureGroups` to `fixtures[].group` for inputs and paired JSON outputs.
  The runner transpiles reviewed code from each side separately. It omits controller and
  provider initialization. No extension loads, service starts, credentials or outbound calls
  are part of the replay.
- Use `pendingRuntime` and `acceptance` as a test plan. Run both full stacks on separate
  disposable stores with the same synthetic records, isolated workers and recording sinks.
  Begin with account creation, organization selection, draft save, calendar reload and
  rescheduling. Compare responses, persisted records, visible state and job counts.
  Retain the evidence for each discrepancy. The [verification guide](verification.md) covers
  the independent service and release checks.
