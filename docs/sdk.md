# Local TypeScript SDK

Use [the source package](../packages/local-sdk/index.ts) with Node 22.18+ and the matching [owner CLI](local-api.md). Each synchronous call starts one CLI process against one local database and brand. Scheduling only queues a simulation. The SDK cannot start a worker, contact providers or publish.

Use a trusted executable and an existing profile. Stop older workers and back up a v1 profile before the first call. Even a snapshot opens the profile for [schema migration](scheduling.md#schema-upgrade). Keep process and file access restricted to trusted code. Hosts giving agents access should use the narrower [MCP stream](local-api.md#agent-stream).

## Read and draft

Supply absolute paths and an existing brand ID. This example uses a synthetic draft in a test profile.

```ts
import { localClient } from './packages/local-sdk/index.ts';

const options = {
  executable: process.env.POSTRAL_EXE!,
  database: process.env.POSTRAL_DB!,
  brand: process.env.POSTRAL_BRAND!,
};
const reader = localClient(options);
const writer = localClient({ ...options, allowDraft: true });
const post = writer.draft({ id: 'demo-001', account: 'threads', body: 'Hello' });
const events = reader.history(post.id);
const workspace = reader.snapshot();
```

Use a fresh ID for each creation. Retrying the same ID with the same original account and text returns the **current** post. It might already have been edited, approved or scheduled. A different payload or another brand reusing that ID gets `conflict`.

## Grant individual operations

The default client can read snapshots and history. Set `allowDraft: true` for draft creation. Each additional operation requires its own entry in `allowOperations`. The client copies these grants at creation. Keep the reviewer and scheduler separate if they have different responsibilities.

```ts
const reviewer = localClient({ ...options, allowOperations: ['approve'] });
const scheduler = localClient({ ...options, allowOperations: ['schedule'] });

// After the operator has reviewed this specific draft revision.
const approved = reviewer.approve({ id: 'demo-001', rev: 1 });
const scheduled = scheduler.schedule({
  id: approved.id,
  rev: approved.rev,
  local: { zone: 'America/New_York', wall: '2040-11-04T01:30', offsetSeconds: -14400 },
});
```

| Operation | Input and result |
| --- | --- |
| `edit` | Pass `id`, `rev` and `body` for a draft or approved post. Editing clears approval. |
| `approve` | Pass the exact `id` and `rev` of a reviewed draft. |
| `schedule` | Pass an approved `id` and `rev` plus exactly one of `at` or `local`. |
| `reschedule` | Pass a scheduled `id` and `rev` with a new time. UTC input clears previous local fields. |
| `cancel` | Pass a scheduled `id` and `rev`. Cancellation preserves the saved time. |
| `reopen` | Pass a canceled or missed `id` and `rev`. The result is a draft without a scheduled time. |
| `bulk` | Pass an array of 1–500 draft or schedule inputs, each with an `op` field. Grant `bulk` and each included operation. One failed item rolls back all changes and audit events. Successful posts follow input order. |

For UTC, supply `at` in Unix seconds. For local time, the CLI resolves the IANA zone and wall minute and returns `at` and the resolved `local` fields. A repeated hour without a choice throws the exported `AmbiguousTimeError`. Present its `offsetChoices` to the operator and retry with the selected `offsetSeconds` in seconds east of UTC. A skipped hour requires a different time. See [local scheduling](scheduling.md) for the full time contract.

On `conflict`, read the current post and review the change before retrying. Bound retries on `busy`. Calls have a 1 MiB input limit, a 16 MiB output buffer and a 15-second timeout. A timeout or lost response leaves the outcome unknown. Check the snapshot and history before repeating any transition.

## Run the offline checks

From the repository root with dependencies and locked crates already available, run these commands in PowerShell.

```powershell
$env:CARGO_TARGET_DIR = Join-Path (Get-Location) '.postral-work/target'
cargo build --offline --locked --bin postral --manifest-path native/Cargo.toml
$env:POSTRAL_EXE = Join-Path $env:CARGO_TARGET_DIR 'debug/postral.exe'
node node_modules/typescript/bin/tsc --noEmit -p packages/local-sdk
node --test packages/local-sdk/checks.ts
```

On other platforms set `POSTRAL_EXE` to the absolute path of the native binary. The tests create temporary databases and synthetic brands. They ignore any configured profile or brand.
