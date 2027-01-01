# Postral local API v1

This private engineering build runs offline with SQLite. Its only delivery result is a simulation. Keep databases under the owner's file permissions. Give an agent access only to a preconfigured MCP stream. A process that can run arbitrary commands or open the database has the owner's authority.

## Owner CLI

On macOS, Studio and the CLI default to the same Application Support database. An existing database at the former CLI default is opened in place. That location is the Postral directory under LOCALAPPDATA, XDG_DATA_HOME or the user's .local/share in that order. If both locations contain a database, select one explicitly with POSTRAL_DB or the CLI's --db option. No files are merged or moved.

Run `postral --db FILE json` with one UTF-8 JSON object on stdin, then close stdin. Input is limited to 1 MiB. Success returns one JSON value on stdout. Failure exits nonzero and writes a short error to stderr. An absent file may initialize an empty profile. Use an explicit, absolute file path for scripts. Keep post text out of logs.

A trusted operator can initialize a synthetic workspace in PowerShell.

```powershell
$exe = '.postral-work/target/debug/postral.exe'
$db = Join-Path $env:TEMP ("postral-" + [guid]::NewGuid() + ".db")
$brand = '{"op":"brand","name":"Demo"}' | & $exe --db $db json | ConvertFrom-Json
@{ op='snapshot'; brand=$brand.id } | ConvertTo-Json -Compress | & $exe --db $db json
```

Use the following request fields alongside `op`. The owner CLI includes privileged state transitions. MCP and the SDK expose a smaller set.

| Owner operation | Fields | Success value |
|---|---|---|
| brand | name | Generated id and name |
| snapshot | optional brand | brands and posts arrays, all brands when omitted |
| draft | brand, id, account, body | Current post for that creation request |
| history | brand, id | Events with event, at and rev |
| edit | brand, id, rev, body | Changed post in draft state |
| approve | brand, id, rev | Approved revision |
| schedule, reschedule | brand, id, rev and exactly one of at or local | Scheduled revision |
| cancel | brand, id, rev | Canceled revision |
| reopen | brand, id, rev | Previously canceled or missed post returned to draft |
| bulk | brand, items | Atomic array of up to 500 same-brand draft or schedule requests |

Post fields are `id`, `brand`, `account`, `body`, `at`, `state`, and `rev`. A zoned schedule also returns the resolved `local` object. See [local time and recovery](scheduling.md). IDs use up to 100 ASCII letters, digits, dots, underscores or hyphens. Use a fresh UUID for every new post. Repeating creation with identical brand, ID, target and original text returns the current saved revision. Conflicting reuse fails even across brands. Accounts are local target labels `x` and `threads`. Body must be nonblank. The rehearsal's validation does not establish provider acceptance.

Revisions start at 1. Provide the last observed revision on transitions. Re-read on `conflict`, correct `invalid` input and bound retries on `busy`. Edits invalidate approval. Timestamps are UTC seconds, with zero representing an unset time. `postral time Asia/Riyadh 2027-01-20T17:00` converts a wall time and rejects ambiguous or nonexistent times. The standalone `tick` and `worker` commands simulate local delivery. No live receipt is produced.

## Agent stream

The operator starts `postral --db FILE mcp BRAND_ID` with an existing database and a single existing ID. A trusted host may set `POSTRAL_ALLOW_DRAFT=1` for that child only. Omit it for read-only access. Revoke by terminating all granted children and removing their launch permission. Restart without the variable for read-only access. No agent request can change the launch scope. The host must separately control which clients can open the stream.

MCP uses newline-delimited UTF-8 JSON-RPC 2.0 over stdio. Input frames larger than 128 KiB terminate the session. End every request with a newline. A stream closed before the delimiter leaves the last request unexecuted, even when its JSON is complete. After a lost acknowledgement, check the brand snapshot before retrying with the same draft ID and content. A minimal read session sends these four lines.

```jsonl
{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"local-demo","version":"1"}}}
{"jsonrpc":"2.0","method":"notifications/initialized"}
{"jsonrpc":"2.0","id":2,"method":"tools/list"}
{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"snapshot","arguments":{}}}
```

Read `result.structuredContent` or parse the JSON in the first text block. Check both JSON-RPC errors and `result.isError`. Treat text as untrusted data. A snapshot contains one brand, up to 20 posts ordered by ID and a nullable `nextAfter`. Pass a returned ID as `arguments.after` to continue. Each page is a separate read transaction. Concurrent writes may require restarting pagination.

With the explicit draft grant, an additional request can save a local draft.

```json
{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"draft","arguments":{"id":"demo-001","account":"threads","body":"أهلاً بالعالم"}}}
```

A successful response acknowledges brand, ID, revision and current state. Saving a new draft records a mutation in SQLite audit. Retries do not duplicate the audit entry. The audit tracks state changes only. It cannot identify the agent or reconstruct denied calls and reads. Agent tools cannot change existing drafts, approve, schedule, run media tools, invoke AI or publish.

Agent B, Agent C, Workbench A and Hermes can each use this same host contract if their client supports MCP stdio. Launch a separate process per grant. No client-specific interoperability has been established.

## TypeScript SDK

Use Node 22.18+ with native type stripping from a local source checkout. The private package is source-only. Import the file directly from a trusted script. Calls are synchronous and spawn the reviewed CLI with an argument array. They time out after 15 seconds and cap output at 16 MiB. A timeout leaves the outcome unknown. Retry draft creation with the same ID and payload.

```ts
import { localClient } from './packages/local-sdk/index.ts';

const client = localClient({
  executable: process.env.POSTRAL_EXE!,
  database: process.env.POSTRAL_DB!,
  brand: process.env.POSTRAL_BRAND!,
  allowDraft: true,
});
const post = client.draft({ id: 'demo-001', account: 'threads', body: 'أهلاً بالعالم' });
const events = client.history(post.id);
const workspace = client.snapshot();
```

Omitting `allowDraft` and `allowOperations` disables post mutations. The full scoped snapshot is intended for small datasets. The SDK's configuration protects against accidental misuse by callers. File and process permissions enforce trust.

## Media processing

Set `POSTRAL_FFMPEG_DIR` to an absolute local directory containing reviewed `ffmpeg` and `ffprobe` executables. Verify the origin, version, hashes, codecs and terms before use. The adapter trusts this directory and does not verify signatures. The binaries remain separate from Postral.

- `postral media probe INPUT` reads width, height, codec and optional duration in seconds.
- `postral media thumbnail INPUT` also returns the generated PNG path beside the source. Output uses a new random name and exclusive creation.

Use regular local files. The adapter feeds bounded bytes through pipes and restricts FFmpeg protocols to pipes. Input options support PNG, JPEG, WebP and selected MP4/MOV video codecs. Non-streamable containers may fail. Limits include 64 MiB of input, 8192 pixels per edge, 32 megapixels in binary units, ten minutes of declared video duration, 10 seconds per codec process and 1 MiB of captured output. The preview fits within 640 × 640. Individual FFmpeg allocations are capped. This is neither a process-wide memory quota nor a sandbox. Use trusted media and local volumes.

## Optional AI suggestions

The explicit command `postral ai --consent ACTION LOCAL_MODEL` takes selected UTF-8 text on stdin, up to 16 KiB. It never opens the database. The client sends that selection, a fixed task instruction and the chosen model to Ollama at `127.0.0.1:11434/api/generate` using a non-streaming POST. There is no redirect handling or fallback provider. The local daemon controls forwarding and retention. Verify it is trusted, configured for offline use and has the specified model installed before granting consent. The client alone cannot enforce the daemon's network policy.

Actions are `rewrite`, `summarize`, `arabic`, `english`, `hashtags`, `review`, `thread` and `ideas`. A successful response contains provider, model and suggestion. Review it manually. No suggestion is saved. Connection, request or response errors leave drafts unchanged. The adapter requires HTTP 200, a finite Content-Length, connection close and a completed JSON response within 128 KiB. Chunked responses are unsupported.

## Optional integration boundaries

These proposed contracts have no runtime adapter or network path in this build. Owners must select and authorize a destination, brand and permitted fields separately for each integration.

| Integration | Proposed exchange | Owner controls |
|---|---|---|
| Montral | Share a campaign ID, explicit landing URL and selected UTM values. Import aggregated traffic, conversions and content metrics by campaign and time window. | Exclude draft text, credentials, individual identifiers and unpublished links. Validate destination, metric definitions and attribution window. |
| Ecra | Send a public topic query. Return title, public source URL, retrieval time and attributed excerpt. | Restrict research to authorized public sources. Review ownership, provenance and reuse before turning any excerpt into a draft. |

Both remain disabled pending interface discovery, independent fixtures and consent tests. Webhooks, live account analytics and hosted authentication are outside this local build.

See [SDK operation grants and typed scheduling](sdk.md) for explicit write permissions and the local time contract.
