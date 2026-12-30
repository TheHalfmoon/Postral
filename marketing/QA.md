# Public preview test record

30 December 2026 UTC · Windows · Node 24.19.0 · headless Microsoft Edge · synthetic addresses and loopback HTTP

The [test suite](test.mjs) ran with Playwright enabled. No production services or real accounts were used.

| Check | Observed |
| --- | --- |
| Route inventory | 29 distinct titles per language, 58 successful pages, five local assets |
| Navigation | Both language trees linked from every respective footer, matched language switch destinations, root redirects, unknown route 404 and unsupported write 405 |
| Configuration | Canonical origin, revision-specific source link, login and registration destinations matched the test configuration |
| Catalog | Both pricing tables matched all six plans, channel limits, configured monthly amounts and trial days |
| Browser | 58 routes at 1440 × 900 and 360 × 800, 116 renders with the expected text direction, visible heading text, loaded images and no horizontal overflow |
| Browser actions | Switched English home to Arabic, opened pricing through both navigation layouts and followed the footer to registration. The continuation link resolved to the configured app URL |
| Network | No page-initiated third-party requests, failed HTTP responses, page exceptions or browser cookies observed |
| Visual review | Inspected English and Arabic home layouts at both widths and Arabic phone pricing. The campaign art is illustrative. The review capture uses existing sample data |

The rendered checks passed. On this Windows host Edge shutdown stalled after the assertions and required manually closing the test-owned headless process. The harness starts its own loopback Playwright server and requests termination after a grace period. Unattended browser cleanup still needs verification. Repeat with the instructions in [README.md](README.md).

This verifies site behavior and handoff URLs. It does not exercise the separate application’s account lifecycle, demonstrate live service health or replace accessibility, legal or Arabic editorial review. CG21 remains open for those applicable release checks.
