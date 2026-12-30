# P05 · Reference comparison

**PARTIAL.** The [report](../evidence/P05/parity.json) covers all 68 [register](master-plan-v1/register.json)
IDs. All 35 features and 33 controller files now have at least one paired executable example.
Each row retains an open runtime case. No full end-to-end result is claimed. Keep the TypeScript implementation available.

## Findings

| Check | Result | Limit |
| --- | --- | --- |
| 35 requested capabilities and 33 controller files | 68 rows compared | Several features use the same handler. A paired helper or validation case covers only one part of a workflow. |
| 331 distinct paths | 57 identical, 199 namespace edits, 54 other edits, 21 absent | The 19 authentication images and two testimonial components remain recorded. The earlier guidance file was a false AI match. Its removal remains in Git history. |
| Nest declarations in 33 files | 275 endpoints in order, 274 identical declarations. POST /billing/sync adds the admin permission | Six decorated handler bodies changed. Guards, filters and middleware were not run. |
| Counter, slicer, links and post codecs | 18 of 18 examples matched | Both sides use the same installed dependencies. Calendar and history tests round-trip synthetic JSON. |
| Provider methods | 42 length cases across 36 adapter entries and six inline-image cases matched | Includes inherited methods and X account and article variants. Registration, payloads and live support remain open. |
| Controller bodies | 51 of 52 examples matched | Includes membership filtering, queue slots, unavailable AI, admin denial, group projection and health failures. Services, validation results, exceptions and redirects are test doubles. |
| SDK list request construction | One of two examples matched | A recording function intercepted requests before transport. |
| YouTube single-video validation | 7 of 14 examples matched | The previous method accepted any path containing lowercase mp4. Postral checks the last filename before query and fragment, handles uppercase MP4 and rejects a bare hostname or extension. File content and provider acceptance still need independent checks. |
| CLI, MCP and extension build | 6 of 6 examples matched | Config diagnostics with synthetic settings, event-stream negotiation and in-memory Arabic and English locale packaging. The original extension background worker was never loaded. |
| Compose service selection | One of two examples matched | The development services agree after renaming. Spotlight is optional under the diagnostics profile in Postral. The comparison uses Compose configuration only. No services started. |

**132 of 142 examples matched.** Seven filename cases and the main Compose profile differ as described above. Two more differences concern defaults. The mobile callback returned a 302 to
`postiz://auth/callback` on the baseline and `postral://auth/callback` on the current app.
With an explicit scheme the redirect and query encoding matched. The SDK changed its default
base from the hosted API to `http://localhost:3000`. With the same explicit base the request
method, path and encoded filters matched. The callback is linked from two rows. Five register rows have fixture differences. Counts across rows overlap.

The separate [PostgreSQL comparison](pg-roundtrip.md) tests real persistence. Unversioned saves preserve the original behavior. The opt-in single-draft version check intentionally rejects a stale edit. Its additional cases are outside the 142 isolated comparisons.

Cloud self reports the active contract. Billing sync and grant now enforce the closed payment boundary. The other changed route bodies update billing cancellation mail and the unauthenticated
channel-limit response. Outside those bodies, the research command now checks consent and
configuration, preview comments have their own translation catalog, and Compose selects a
local engineering image. Matching method signatures cannot establish that the application
starts or that clients see equivalent responses.

The bulk scheduling row now links to the actual contract. The
[post DTO](../libraries/nestjs-libraries/src/dtos/posts/create.post.dto.ts) allows an array of posts
and per-channel dates. The [posts handler](../apps/backend/src/api/routes/posts.controller.ts)
accepted two items with a successful validation double and stopped before writing when the
second failed validation. A draft tolerated invalid settings and excess length but failed an
empty-content check. The double supplies these flags. Separate scheduling, persistence and
worker execution remain untested. Likewise, organization switching is only a candidate for
workspace behavior, and comment resolution does not establish required approval.

## Reproduce offline

Use the repository root, a complete local Git object store, Node 22 and the frozen workspace
dependencies or the [small runner dependencies](continued-checks.md). Use Docker Compose v2 on Linux or Ubuntu WSL on Windows. Set POSTRAL_WSL_DISTRO to select another distribution. The runner passes both manifests over standard input with an empty environment and a synthetic placeholder. It does not require a running Docker daemon. The recorded run used Node 22.24.0.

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
