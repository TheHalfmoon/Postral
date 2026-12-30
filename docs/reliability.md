# P20 offline reliability checks

The [recorded run](../evidence/P20/reliability.json) passed in **68.815 seconds** on a Windows debug build of the v2 Rust owner CLI. The report identifies the executable by SHA-256. Elapsed wall time includes process startup and waits. This is a short functional check of part of [§33](master-plan-v1/mandate.txt).

## Reproduce

From the repository root, supply an existing CLI executable. For example, run

```powershell
python -X utf8 tools/reliability.py .postral-work/target/debug/postral.exe
```

Use Python 3.10+ with SQLite 3.38+ and a local volume supporting hard links. The script checks for 500 MB of free scratch space, creates a disposable directory under `.postral-work`, and removes it on exit. Every command uses an explicit test database. A successful run replaces the evidence JSON. A failed run exits nonzero and leaves any previous report in place. The 60-second subprocess timeout is a test guard, separate from performance budgets.

## Required outcomes

| Check | Passing result |
| --- | --- |
| Load | Direct SQL seeds 10,000 drafts and 100,000 future jobs with triggers enabled. An initial CLI tick completes zero jobs. After one additional CLI-created post runs, `verify` reports 110,001 posts, 110,002 revisions and 110,013 audit entries across seven brands. |
| Brand isolation | Compare every scoped snapshot with its expected IDs, text, account, revision, state and UTC time. Each of the other six brands must fail to read the MedScale post’s history or edit it. A mixed-brand batch must roll back its first insert. |
| Concurrent writes | Start three CLI processes behind a SQLite writer lock, then release them together. Exactly one edit and one subsequent schedule must win their respective races, with two conflicts each. Check the saved winning body and time and all six history entries. |
| Duplicate processing | Two competing tick processes must return one completion and one zero. A fresh tick must return zero. Exactly one simulated receipt must match the post, brand, attempt and revision. |
| Restart | After the load checkpoint, inject three additional SQL fixtures. Two fresh ticks must leave an expired claim uncertain, a 1,000-second-old schedule missed and an unexpired claim active. Neither tick may simulate a job. |
| Backup and restore | Verify counts and compare all source and backup rows. Restore into a new path and reject a second restore there. Each of 100,000 schedules and one active claim must become uncertain, clear its lease, increment its revision and add one audit event. The earlier expired claim brings the total uncertain to 100,002. Preserve all other rows and history. A restored tick must complete zero jobs. |

The seven synthetic workspaces are MedScale, Addat, Lagon, Ascout, Montral, Ecra and Postral. Both `x` and `threads` are local labels in each workspace. Owner scope checks cover accidental cross-brand operations. They do not establish tenant authorization.

Only one job executes, entirely in local simulation. The large seed bypasses per-post API creation and approval. Fresh processes exercise reopen behavior with synthetic lease and clock conditions. This run does not measure endurance, power loss, actual suspension, disk pressure, migrations, time-zone changes, media conversion, network or provider failures, live accounts, or release builds on other platforms. See [scheduling](scheduling.md) for separate recovery and migration tests.
