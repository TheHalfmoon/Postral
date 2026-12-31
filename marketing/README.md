# Postral public preview

Run `node marketing/site.mjs` from the repository with Node 22 or later. Open [English](http://localhost:4300/en/) or [العربية](http://localhost:4300/ar/). The process renders 29 routes in each language at startup. It has no installation step, build directory, browser scripts, third-party embeds or database. The footer links every public page. Language changes retain the route.

## Runtime configuration

| Variable | Local default | Purpose |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | Listen interface |
| `PORT` | `4300` | Listen port |
| `POSTRAL_SITE_URL` | `http://localhost:4300` | Canonical public origin at the root of its own domain |
| `POSTRAL_APP_URL` | `FRONTEND_URL` or `http://localhost:4200` | Web app origin for registration, sign-in and recovery. An optional public query string is preserved. |
| `POSTRAL_SOURCE_SHA` | unset | Full lowercase deployment commit for the source link. An unset value links the repository root. |

For isolated deployment, set both origins explicitly and bind the process inside the test environment. The site requires separate origins and HTTPS outside loopback. When the site origin is public, a missing or loopback app destination stops startup. Use a root URL without credentials, a path or a fragment. Only the app URL can include query parameters. The app handles `/auth`, `/auth/login` and `/auth/forgot`. The preview does not collect credentials. The app must run separately for account flows. Keep registration and redirects in the test environment. `GET /en/` and `HEAD /ar/` are useful readiness probes. Restart after configuration, copy or catalog changes.

## Language handoff

The three account links include the page language as `postralLocale=en` or `postralLocale=ar`. This value replaces any configured value for that key. Other query parameters from the configured app origin, such as `?source=website`, stay visible on the links. Use public values only. Marketing does not forward query parameters from a visitor’s address.

The [app proxy](../apps/frontend/src/proxy.ts) accepts a single supported choice on a GET to one of those exact paths. It sets the app’s existing `i18next` session cookie, then redirects once to the same origin and path with that parameter removed. Existing browser and cookie preferences apply on normal visits. The marketing site itself does not set cookies. Use the matching proxy revision when testing the handoff.

Include this directory, [the shared catalog](../libraries/helpers/src/commercial/catalog.json), [Postral mark](../prototype/icon.svg), [English preview](../evidence/P05/preview-en.png) and [Arabic preview](../evidence/P05/preview-ar.png) in the same repository layout. The catalog supplies all plan rates, channel counts and trial length. The original campaign illustration is [poster.svg](poster.svg). Only allowlisted assets are served. The source and public issue links navigate off-site only on request.

## Checks

Run `node --test marketing/test.mjs` with the repository dependencies available. The proxy test uses the installed TypeScript, Next.js and accept-language packages. For the dependency-free route checks alone, use `node --test --test-name-pattern "Every required" marketing/test.mjs`.

For the rendered checks, set `POSTRAL_PLAYWRIGHT` to a locally resolvable Playwright module name or its module directory. The suite uses Microsoft Edge on Windows and Chrome elsewhere. It skips browser checks when the variable is absent. It runs headlessly against a temporary loopback server and blocks any page request to another origin. Set `POSTRAL_CAPTURE` to a scratch filename prefix for optional home and pricing screenshots. Use a writable scratch area for `TEMP` and `TMP`. No screenshots or generated HTML need committing.

## Release boundary

This build is marked `noindex`. It describes pending releases, proposed plans, and legal and operational limits. Before public deployment review the Arabic copy, legal notices and actual data flows, provide verified support and status contacts, test the configured application handoff, and check the matching source offer and asset rights. Release approval remains separate. No payment, publishing, monitoring, private support inbox or public installer is activated by this server.

See the [local test record](QA.md).
