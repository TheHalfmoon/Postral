# P05 · Reference comparison

**Partial.** Of 142 isolated examples, 132 matched the imported application. The ten
differences include **two changes that can break existing clients**. Check the mobile
callback and SDK server address before migrating clients. The seven filename corrections
and one optional diagnostic service are intentional. No further differences appeared
in these examples.

The [report](../evidence/P05/parity.json) covers all 35 features and 33 controller files
in the [register](master-plan-v1/register.json). The runner invoked 41 of the 275 original
HTTP handlers on both sides. All 68 comparisons still have an open runtime case. No paired
full-stack journey has passed. Keep the TypeScript implementation available.

## The ten differences

The first seven entries concern [YouTube validation](../libraries/nestjs-libraries/src/integrations/social/youtube.provider.ts)
in `PR-FUNC-1619`. The original method searched the entire path for lowercase `mp4`.
Postral checks the final filename after removing the host, query and fragment.
Accept and reject below describe the filename check alone.

| Evidence ID | Input or setting | Original → Postral | Classification and impact |
| --- | --- | --- | --- |
| `video-name` | `mp4-not-video.txt` | Accept → reject | Correction. A substring in the name cannot qualify a text file. |
| `video-host` | `https://example.mp4` | Accept → reject | Correction. The URL has a host but no filename. |
| `video-stem` | `.mp4` | Accept → reject | Correction. A file needs a name before the extension. |
| `video-url-case` | `https://media.invalid/clip.MP4?download=1` | Reject → accept | Correction. The uppercase extension survives query removal. |
| `video-file-case` | `a.MP4` | Reject → accept | Correction. Extension matching ignores case. |
| `video-query` | `a.png?format=mp4` | Accept → reject | Correction. A query parameter cannot qualify a PNG filename. |
| `video-folder` | `folder.mp4/a.txt` | Accept → reject | Correction. Only the final path segment determines the extension. |
| `compose-spotlight` | Main [Compose file](../docker-compose.yaml) with default profiles | 9 services → 8 | Optional diagnostic. Select the `diagnostics` profile to include Spotlight. |
| `mobile-callback` | [Mobile callback](../apps/backend/src/api/routes/auth.controller.ts) without an explicit scheme | `postiz://auth/callback` → `postral://auth/callback` | Breaking default. A client registered only for the old scheme will miss the return. |
| `sdk-base` | [SDK client](../apps/sdk/src/index.ts) without a server argument | `https://api.postiz.com` → `http://localhost:3000` | Breaking default. A hosted client must supply the intended server as the second constructor argument. |

The Compose case belongs to `PR-FUNC-1635`, the callback to both `PR-FUNC-1602` and
`SRC-3f601d3fb9`, and the SDK case to `PR-FUNC-1629`. An explicit `MOBILE_APP_SCHEME`
produced the same 302 and encoded parameters on both sides. An explicit SDK base
produced the same GET path and encoded filters. Verify the return on each supported
device and test an explicit base against an isolated server before switching clients.
For video, test actual media bytes, including mislabeled content and extensionless
objects. A valid MP4 served through an opaque URL can still fail this filename rule.

## Findings

| Check | Result | Limit |
| --- | --- | --- |
| 35 requested capabilities and 33 controller files | 68 rows compared | Several features use the same handler. A paired helper or validation case covers only one part of a workflow. |
| 331 distinct paths | 57 identical, 198 namespace edits, 55 other edits, 21 absent | The 19 authentication images and two testimonial components remain recorded. The earlier guidance file was a false AI match. Its removal remains in Git history. |
| Nest declarations in 33 files | 275 endpoints in order, 274 identical declarations. POST /billing/sync adds the admin permission | Six decorated handler bodies changed. Guards, filters and middleware were not run. |
| Counter, slicer, links and post codecs | 18 of 18 examples matched | Both sides use the same installed dependencies. Calendar and history tests round-trip synthetic JSON. |
| Provider methods | 42 length cases across 36 adapter entries and six inline-image cases matched | Includes inherited methods and X account and article variants. Registration, payloads and live support remain open. |
| Controller bodies | 51 of 52 examples matched | Includes membership filtering, queue slots, unavailable AI, admin denial, group projection and health failures. Services, validation results, exceptions and redirects are test doubles. |
| SDK list request construction | One of two examples matched | A recording function intercepted requests before transport. |
| YouTube single-video validation | 7 of 14 examples matched | The previous method accepted any path containing lowercase mp4. Postral checks the last filename before query and fragment, handles uppercase MP4 and rejects a bare hostname or extension. File content and provider acceptance still need independent checks. |
| CLI, MCP and extension build | 6 of 6 examples matched | Config diagnostics with synthetic settings, event-stream negotiation and in-memory Arabic and English locale packaging. The original extension background worker was never loaded. |
| Compose service selection | One of two examples matched | The development services agree after renaming. Spotlight is optional under the diagnostics profile in Postral. The comparison uses Compose configuration only. No services started. |

## Where coverage is thin

The 68 rows contain 194 links to 142 examples. **42 rows have a single example**
(15 features and 27 controller files). Another 18 have two each, five have six each,
two have 14 each and one has 58. Drafts, scheduling and bulk scheduling share the same
six controller examples. Platform-specific content alone links to 58 length and image
checks. Adding links across rows would count some executions several times.

**234 handlers have no paired invocation.** Only one of six changed bodies ran on both
sides, `AuthController.mobileCallback`. Prioritize the other five for paired testing.

| Unpaired change | Current evidence in that controller | Required paired check |
| --- | --- | --- |
| [Billing](../apps/backend/src/api/routes/billing.controller.ts) `sync`, `cancel`, `addSubscription` | Two examples read `isTrialFinished`. The runner checks the stricter sync permission in source. | Compare owner and reader responses, synthetic renewal state, captured cancellation mail and zero charge attempts. Keep the payment boundary closed. |
| [Connection link](../apps/backend/src/api/routes/no.auth.integrations.controller.ts) `startConnectLink` | The example lists integrations. | Replay an expired link and a full channel allowance. Compare errors and unchanged account counts. |
| [Profile](../apps/backend/src/api/routes/users.controller.ts) `getSelf` | Two handlers list and switch organizations. | Compare active, expired and revoked memberships after login, including organization, role, plan and channel limit. |

The original controller inventory excludes the new Cloud routes. The retained
[post service](../libraries/nestjs-libraries/src/database/prisma/posts/posts.service.ts)
blocks legacy workflow starts in Cloud preview. The [worker guard tests](../commercial/db/held-test.cjs)
use recorded Temporal calls. Neither those checks nor a Cloud-only browser run proves
the same behavior on the imported stack.

The separate [PostgreSQL comparison](pg-roundtrip.md) tests real persistence. Unversioned saves preserve the original behavior. The opt-in single-draft version check intentionally rejects a stale edit. Its additional cases are outside the 142 isolated comparisons.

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
dependencies or the [small runner dependencies](continued-checks.md). Use Docker Compose v2 on Linux or Ubuntu WSL on Windows. Set POSTRAL_WSL_DISTRO to select another distribution. The runner passes both manifests over standard input with an empty environment and a synthetic placeholder. It does not require a running Docker daemon. The original run used Node 22.24.0. The latest replay used Node 24.19.0.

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
  Each changed example carries a `review` with its ID, classification, rationale and linked rows.
  `routes[].pairedHandlers` lists the handlers called on both sides. `summary.coverage` counts
  those handlers and names each changed handler without a pair.
  The runner transpiles reviewed code from each side separately. It omits controller and
  provider initialization. No extension loads, service starts, credentials or outbound calls
  are part of the replay.
- Use `pendingRuntime` and `acceptance` as a test plan. Run both full stacks on separate
  disposable stores with the same synthetic records, isolated workers and recording sinks.
  Begin with account creation, organization selection, draft save, calendar reload and
  rescheduling. Compare responses, persisted records, visible state and job counts.
  Retain the evidence for each discrepancy. The [verification guide](verification.md) covers
  the independent service and release checks.
