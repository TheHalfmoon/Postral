# Public preview test record

30 December 2026 UTC · Windows · Node 24.19.0 · headless Microsoft Edge · synthetic addresses and loopback HTTP

The [hosted suite](https://github.com/TheHalfmoon/Postral/actions/runs/52866532452/job/163661118661) at `cec89bfa` passed 116 Chromium renders, keyboard language switches, per-route missing destinations and automated axe WCAG 2.1 A/AA checks. The [integrated check](https://github.com/TheHalfmoon/Postral/actions/runs/52866946073) separately followed the public handoff through registration, activation and returning login in both languages at 375 and 1366 pixels.

### Earlier development run

The original [test suite](test.mjs) ran with Playwright enabled before the locale handoff change. No production services or real accounts were used.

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

This verifies site behavior and handoff URLs. It does not exercise the separate application’s account lifecycle, demonstrate live service health or replace accessibility, legal or Arabic editorial review. The launch review remains open.

## Locale handoff follow-up

Both offline tests passed after the language change. The loopback server served all 58 pages. The second test ran the actual app proxy, translation configuration and Next.js request and response classes. For sign-in, registration and password recovery, it checked both languages against an opposite browser language, with and without an existing conflicting cookie. All 12 combinations selected the requested language. The follow-up request kept the configured origin, port, path and repeated query values and dropped the consumed language parameter. Invalid, repeated, unsupported and out-of-scope choices left the default selection intact.

The test simulated the browser returning the app cookie. No browser was launched for this follow-up. The later [application run](https://github.com/TheHalfmoon/Postral/actions/runs/52871352556) exercised registration, activation, trial, returning login and restart through Next and Nest in both languages and both layouts.

## Destination and keyboard qualification

[Hosted job 163678045895](https://github.com/TheHalfmoon/Postral/actions/runs/52871566028/job/163678045895) passed all four tests at `32620f82`. Each of the 58 localized routes ran at 1440 and 360 pixels. The suite checks configured destinations, locale switching, keyboard skip navigation, focus contrast, missing routes and the selected axe WCAG 2.1 A/AA rules. Public HTTP origins, identical website and application origins, and public websites pointing at a loopback app are refused. CG21 covers those automated preview checks. A live launch still needs manual review with assistive technology, approved notices, editorial review and operational destinations.
