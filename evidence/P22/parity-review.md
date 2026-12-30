# P22 independent review of P05 comparison coverage

**Accept the claim that all 68 register rows have paired isolated examples. Keep P05 and functional parity PARTIAL.** This was a static review of the [comparison runner](../../tools/compare-reference.cjs), [paired report](../P05/parity.json), [identity replay](../../tools/identity_transform.py) and revised [YouTube validation](../../tools/youtube-validation.txt). I inspected the recorded mappings and expected outcomes without executing the application, replay or builds.

## What the counts establish

- The runner requires 68 distinct row IDs and compares the controller list with the pinned Git tree and tracked candidate files. Each feature must resolve every requested fixture group against its own source or supplemental paths. Each controller needs at least one example. The final nonempty check covers every row. Each row retains a pending runtime scenario.
- Count each entry in `fixtures` once. Several rows reuse the same result. Drafts, scheduling, bulk scheduling and the posts controller reuse validation cases. The callback difference appears in the authentication feature and controller. Summing the row counts would overstate test volume. The [report summary](../P05/parity.json) holds the current totals.
- Route matches describe extracted declarations. A controller example can exercise a single method. Several methods return arguments from recording doubles. These examples do not establish middleware behavior, a working server, or coverage of every endpoint. No full-stack acceptance follows from a matching declaration or unchanged source.
- Examples with a limited relationship to a feature need their stated follow-up. Comment resolution alone cannot establish an approval requirement. An autopost list cannot establish recurrence. A free-slot lookup does not exercise queue execution. Locale packaging does not exercise an installed extension. Compose service names omit environment, health and runtime behavior.

## Decision boundaries

The admin pair checks both denial and delegation. Health exercises success and failure with connection closure. The posts handler checks a failing second item and validation flags in draft and scheduled modes. Its doubles cannot prove persisted or atomic scheduling. The [PostgreSQL comparison](../P05/roundtrip.json) is separate evidence for a narrower persistence path.

The revised YouTube branch checks the first media list for exactly one item. It removes query and fragment text and a URL authority, extracts the final path component, requires a nonempty stem and accepts MP4 case-insensitively. The paired cases assert specific old and new outputs. They distinguish a genuine suffix, uppercase extension and download URL from a substring in another filename, a directory, a query value, a bare host or a missing stem. This validates a filename rule only. File contents, codec support, additional post entries and provider acceptance remain unverified.

## Reproducibility and limits

The runner pins the original tree, normalizes text line endings, records source digests and compares the regenerated JSON in `--check` mode. Synthetic time fixes the organization-selection expiry. Compose uses a minimal environment, a fixed project name and sorted service lists. Reproduction still depends on the installed TypeScript and text library, Compose CLI and the selected Linux environment on Windows. The report records no live or end-to-end runs. Those fields describe fixture design and are not independent traffic measurements.

The method extractor rebuilds parameters from names. A static parameter check found no current exercised default initializer or rest parameter affecting these cases. Revisit extraction if a tested signature gains either. JSON comparison also collapses omitted values in arrays to null. Use explicit synthetic inputs when the distinction matters. Keep the narrative counts synchronized with the regenerated evidence.
