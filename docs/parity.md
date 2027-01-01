# P05 · Reference comparison

**Partial.** Of 176 isolated examples, 162 matched the imported application. The fourteen
differences include **two changes that can break existing clients**. Check the mobile
callback and SDK server address before migrating clients. The seven filename corrections
and one optional diagnostic service are intentional. Two messages use the new product name. Two requests now return a service error when AI is unavailable.

The [report](../evidence/P05/parity.json) covers all 35 features and 33 controller files
in the [register](master-plan-v1/register.json). The runner invoked all 275 original
HTTP handlers on both sides. The [paired evidence](../evidence/P05/paired.json) records matching runtime cases separately.
The [comparison job](https://github.com/TheHalfmoon/Postral/actions/runs/53162226957/job/164626554459)
matched ten registered scenarios and a configured callback. The callback alone earns no mobile credit.
Each hosted side starts from empty storage, builds Next, Nest and a Temporal worker, and uses
a fresh Chromium profile. The driver compares HTTP and application state including errors, membership,
notification reads, sets, signatures, draft settings, empty media and worker availability after restart.
The [expanded comparison](https://github.com/TheHalfmoon/Postral/actions/runs/53165210361/job/164636029851)
passed all fifteen registered scenarios at [b09bcc8a](https://github.com/TheHalfmoon/Postral/commit/b09bcc8a412b8af0d9a08860b450b9f25c738473).
It also exercises public v1 and the SDK against real Nest endpoints, checks a stored PNG byte for byte,
deletes a library entry, changes a Slack fixture's group, nickname and enabled state, and reads
Mastodon status counts across 1, 7 and 30 days. The two independent environments receive the same
synthetic statuses at the HTTP boundary. The adapter must omit credentials on public reads.
These are scenario results. The broader product requirements still need complete workflow coverage. Keep the TypeScript implementation available.

## The fourteen differences

The agent-unavailable and chat-unavailable cases record the two HTTP 503 responses. The reference leaves both requests unanswered when no key is configured.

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
| `cancel-brand` | Pending cancellation with a future end date | Postiz → Postral in subject and body | Identity change. Recipient, cancellation date and billing link agree. An unchanged cancellation sent no duplicate email. |
| `channel-brand` | No remaining channel slots | Postiz → Postral in the capacity message | Identity change. Both sides returned 400. An expired link still returned 404. |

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
| 331 distinct paths | 57 identical, 187 namespace edits, 66 other edits, 21 absent | The 19 authentication images and two testimonial components remain recorded. The earlier guidance file was a false AI match. Its removal remains in Git history. |
| Nest declarations in 33 files | 275 endpoints in order, 274 identical declarations. POST /billing/sync adds the admin permission | Seven decorated handler bodies changed. Guards, filters and middleware were not run. |
| Counter, slicer, links and post codecs | 18 of 18 examples matched | Both sides use the same installed dependencies. Calendar and history tests round-trip synthetic JSON. |
| Provider methods | 42 length cases across 36 adapter entries and six inline-image cases matched | Includes inherited methods and X account and article variants. Registration, payloads and live support remain open. |
| Controller bodies | 83 of 86 examples matched | Includes membership filtering, queue slots, unavailable AI, admin denial, group projection and health failures. Services, validation results, exceptions and redirects are test doubles. |
| SDK list request construction | One of two examples matched | A recording function intercepted requests before transport. |
| YouTube single-video validation | 7 of 14 examples matched | The previous method accepted any path containing lowercase mp4. Postral checks the last filename before query and fragment, handles uppercase MP4 and rejects a bare hostname or extension. File content and provider acceptance still need independent checks. |
| CLI, MCP and extension build | 6 of 6 examples matched | Config diagnostics with synthetic settings, event-stream negotiation and in-memory Arabic and English locale packaging. The original extension background worker was never loaded. |
| Compose service selection | One of two examples matched | The development services agree after renaming. Spotlight is optional under the diagnostics profile in Postral. The comparison uses Compose configuration only. No services started. |

The posts controller now has 26 additional paired cases. Twelve handlers each passed a successful call and propagated the exact service error. The cases cover post statistics, missing content, release lookup and update, four tag actions, calendar, list, search and slot selection. The runner checks argument order and the organization on each call. Short-link decisions preserved both boolean values and the input messages. These fixtures bypass transport, guards, DTO validation and storage.

## Where coverage is thin

The 68 rows contain 230 links to 176 examples. **37 rows have a single example**.
Another 15 have two, five have three, five have six, two have eight, two have 14, one has 16 and one has 58.
Examples shared by multiple rows count once in the execution totals.

**All 275 original handlers have a paired invocation.** The 176 examples above cover 59 handlers plus helper and provider code. A separate [boundary check](../tools/controller-boundaries.cjs) runs each of the remaining 216 handlers on both sides. It injects an exception at the first collaborator call in 204 cases and observes local validation, response or early return in 12 cases. The runner compares recorded arguments, HTTP response operations, returned values and propagated errors. The report stores shared results under `boundaries` after a deep equality check, plus separate expected webhook outcomes. A changed handler body, missing invocation or unexpected runtime exception fails the check.

Those 216 checks use synthetic parameters and stubbed collaborators. They do not run request guards, networking, actual service writes or provider acknowledgements. One boundary is an intentional correction outside the original 176 examples. The acquired webhook test returned success on a failed request. The updated test only reports success for an HTTP 2xx response. The check compares a transport failure and HTTP 204, 302, 400 and 503 responses, including destination, payload, timeout and redirect policy. A successful test does not establish publication by the destination.

All seven changed handler bodies now have a paired invocation. The earlier callback check and the following isolated checks leave important integration work open.

| Handler | Paired observation | Remaining runtime check |
| --- | --- | --- |
| [Billing](../apps/backend/src/api/routes/billing.controller.ts) `sync`, `cancel`, `addSubscription` | Both versions blocked a conflicting subscription, refused an ordinary user adding a subscription and recorded matching cancellation state with one rebranded email. | Verify owner and reader permissions through Nest and authorized merchant state. No charge attempts. |
| [Connection link](../apps/backend/src/api/routes/no.auth.integrations.controller.ts) `startConnectLink` | Expired and full-workspace links stopped before account connection. | Compare actual callback and account persistence in both applications. |
| [Profile](../apps/backend/src/api/routes/users.controller.ts) `getSelf` | Both local profiles with billing disabled agreed on role, organization, channel limit, hidden key and platform administrator flag. | Compare active, expired and revoked memberships after login. The new Cloud projection requires separate checks. |

The original controller inventory excludes the new Cloud routes. The retained
[post service](../libraries/nestjs-libraries/src/database/prisma/posts/posts.service.ts)
blocks legacy workflow starts in Cloud preview. The [worker guard tests](../commercial/db/held-test.cjs)
use recorded Temporal calls. Neither those checks nor a Cloud-only browser run proves
the same behavior on the imported stack.

The [SDK loopback test](../tools/sdk-loopback.cjs) exercises all five methods of both SDK modules using the installed node-fetch transport and the same explicit local API address. Each version makes 16 requests. The receiver checks multilingual filters, binary multipart data and MIME types, integration listing, a draft round trip, deletion, missing IDs and revocation for every method. Run `node tools/sdk-loopback.cjs` after the frozen workspace install with the pinned Git tree available. The in-memory HTTP receiver does not run Nest, persist across service restarts or send social content. The default base address still differs. Full SDK parity remains open.

The separate [PostgreSQL comparison](pg-roundtrip.md) tests real persistence. Unversioned saves preserve the original behavior. The opt-in single-draft version check intentionally rejects a stale edit. Its additional cases are outside the 176 isolated comparisons.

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
