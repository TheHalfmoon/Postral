# Local scheduling

The [owner CLI](local-api.md) accepts a local wall time or UTC seconds for a single approved revision. The worker runs an offline simulation. It has no provider transport or live publication receipt.

## Schedule a local time

Send one JSON object on stdin to `postral --db FILE json`. Replace the example brand, post ID and revision with values from your approved post.

```json
{
  "op": "schedule",
  "brand": "demo",
  "id": "one",
  "rev": 2,
  "local": {
    "zone": "America/New_York",
    "wall": "2030-11-03T01:30",
    "offsetSeconds": -14400
  }
}
```

New York repeats 01:30 that day. The first occurrence uses UTC−04:00 and returns `at=1919914200`. Choosing `-18000` selects the second occurrence at `1919917800`. The returned post and owner snapshot include both `at` and the resolved `local` object. The worker uses the saved UTC instant even if the host time zone changes.

- Use an IANA zone and a wall time in `YYYY-MM-DDTHH:MM` format. The offset is a signed integer number of seconds east of UTC.
- For an ordinary time, omit `offsetSeconds` to use the zone's offset. Any supplied offset must match. For a repeated time, omission returns an error listing both valid offsets. Choose one and retry with the same revision.
- A skipped time, such as `2030-03-10T02:30` in New York, fails even with an offset. Choose a different wall time.
- Supply exactly one of `local` and `at`. Both forms require an instant at or after the current second, within the positive Unix seconds through the end of year 9999. The existing UTC request still works.

```json
{"op":"schedule","brand":"demo","id":"one","rev":2,"at":1919914200}
```

Use `reschedule` on a scheduled post with its current revision. A UTC reschedule removes any prior local fields. Canceling preserves the saved time. Reopening a canceled or missed post clears it and returns the post to draft for approval. A same-brand `bulk` request may contain local and UTC `schedule` items. A stale revision, invalid time or other failed item rolls back the entire batch and its audit entries.

## Worker and recovery

Run `postral --db FILE worker` for continuous processing or `postral --db FILE tick` for one bounded pass. Jobs up to 900 seconds late are eligible in due order, with one active claim per brand and account. Older jobs become `missed`.

A claim lasts 120 seconds. A completion must match the brand, post, attempt, revision and lease. A matching completion before the claim start or at or after expiry moves the post to `uncertain`. The next worker pass also holds abandoned expired claims. Stale completions cannot change another attempt. Uncertain posts require manual review and never replay automatically.

The `simulated` audit event records the local result in the same write as the state change. Unique indexes prevent a second simulation receipt for the post or attempt. The owner can check `history` for the event and revision. Attempt IDs stay internal. These constraints cover only the local database.

## Schema upgrade

Stop old workers and create a verified backup before opening a v1 profile with this build. The first writable open applies `native/migrations/002.sql` transactionally. It preserves UTC schedules, revisions, audit history and import staging tables. Existing rows have no invented local time. The migration links historical results only where a stored attempt matches the saved state and revision. Duplicate simulated receipts cause the upgrade to roll back.

`verify` and `backup` can read v1 without upgrading it. Restoring into a fresh path upgrades the staged copy and changes scheduled or claimed posts to `uncertain` before publishing the file. The source stays unchanged. Keep the v1 backup for any rollback to an older build.

## Reproduce the checks

From the repository root with the locked crates available, run

```sh
cargo test --locked --offline -j 2 --manifest-path native/Cargo.toml
```

The scheduling fixtures in [flows.rs](../native/tests/flows.rs) exercise concurrent choices for a repeated hour, a 30-minute transition, batch rollback, expired and stale completions, failed receipt writes, restart, v1 restore and migration rollback. The [recovery tests](../native/tests/recovery.rs) also stop a worker after it claims a post.

## Completion checks

The original failure allowed a result row to escape before a deferred constraint prevented commit. Each completion now opens a write transaction, checks the exact claim and commits before reporting success. The worker persists an uncertain outcome on expiry and propagates a failed commit as an error. The migration check compares the required index and trigger definitions to the versioned schema, normalizing Windows line endings. An object with the expected name but different behavior is rejected.
