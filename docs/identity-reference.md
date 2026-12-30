# Postral reference identity and independence

**Status is partial.** This is a source transformation of the TypeScript reference at
`fac8de3eda2c79babfba1e962f0e4730479120e7`. The tag `v2.31.0` retains all prior behavior
and assets. Keep the legal files and attribution. No redistribution rights have been inferred.

## Reproduce

Use an isolated checkout with Git, Python 3.12+, ImageMagick 7 and the frozen TypeScript
dependencies. Use LF checkouts (`core.autocrlf=false`). Keep the local design commit
`0df4f1ba` reachable for its verified `prototype/icon.svg`. To replay in a fresh tree,
restore only the application paths named in `ROOTS` from the tag in a disposable worktree,
then run these from its root. The transform compares the exact source and target bytes before
writing. A conflict stops the run. Never replay over unrelated application work.

```powershell
rtk proxy python -B tools/identity_transform.py
rtk proxy python -B tools/identity_scan.py
rtk proxy python -B tools/identity_test.py
rtk proxy node tools/identity_syntax.cjs
rtk proxy docker compose -f docker-compose.dev.yaml config --quiet
rtk proxy docker compose -f docker-compose.yaml config --quiet
```

Provide a private `JWT_SECRET` for the second Compose validation. To check generated files
separately, append `--built apps/frontend/.next/static` or `--built apps/backend/dist` to
the scan. Use only transformed outputs. The scan deliberately reports unresolved bundle tokens
for manual review when the original source path is unavailable. No scan prints matched lines.

The syntax check needs a local installation of TypeScript. A staged transform or a committed
tree is required so Git sees newly created and deleted files consistently. Compare with S01
before making later application changes. ImageMagick version and SVG renderer can affect
raster bytes. A mismatch requires inspection.

## Configuration and compatibility

- Use a fresh development database. The example matches the loopback PostgreSQL and Redis
  services in the development Compose file. Production migration, credentials and backups
  require separate work. Existing schemas, migrations, provider APIs and replay identifiers
  were kept. The local Compose application uses `localhost/postral:engineering` with
  `pull_policy: never`. Build from the checkout explicitly. No upstream product image is used.
  This template uses development credentials and is unsuitable for public deployment.
- Authentication uses `POSTRAL_GENERIC_OAUTH=true` and `POSTRAL_OAUTH_*` plus
  `NEXT_PUBLIC_POSTRAL_OAUTH_*` for labels. Configure your own client and endpoints.
  Previous settings are not inherited. Register the `postral://` mobile return scheme
  before enabling a paired app. No paired mobile product has been qualified.
- Registration displays the operator's terms only when both `NEXT_PUBLIC_POSTRAL_TERMS_URL`
  and `NEXT_PUBLIC_POSTRAL_PRIVACY_URL` are configured. Configure both before deployment.
  Local API guidance replaces the hosted documentation links. The SDK is a private workspace
  package. The third-party CLI and skill installer are not offered as Postral packages.
- Billing no longer turns on Plausible or Dub. Set `POSTRAL_ANALYTICS_DOMAIN` to opt in
  to Plausible. DataFast additionally needs `DATAFAST_WEBSITE_ID`. Dub needs a separate
  `NEXT_PUBLIC_POSTRAL_DUB_DOMAIN`. Chatbase needs your own id and server token. Configure
  advertising, Sentry, support, provider clients and credentials separately, only if needed.
  Leave optional variables empty by default. Rebuild for changes to `NEXT_PUBLIC_*`.
- Source scanner exceptions cover the external wallets package and uploader contracts,
  existing translation keys, API headers, authorization flags, billing metadata, the Temporal
  heartbeat symbol, Mastra ids, MCP resource URIs, a Prisma comment and a copyright notice.
  Vendor service identifiers were not changed into package names that do not exist.
  Unrecognized hits and known operator destinations fail the scan.
- Browser extension, CI workflows, prior deployment helper scripts, root historical docs,
  marketplace submission materials and legal sources are outside this gate. No extension
  from the inherited app was run. The retained public assets still need a rights review. This static
  gate does not inspect network traffic, authorize connector use, prove translation quality,
  certify complete artifact coverage or establish application parity. Full builds,
  rendered browser checks, runtime traffic inspection and isolated stack tests remain
  independent work.

## Qualification update

The source pass covered 998 files and found zero unclassified matches within its scope. The syntax pass parsed 613 changed files and matched 3,113 workspace references. See evidence/P03 for the replay tests, counts and a contact sheet. Visual inspection of the sheet distinguished the new Postral mark, third-party service marks, a generic portrait and a balloon. The 49 binary flags include files that a text scan cannot interpret. The sheet cannot establish rights, inspect embedded font metadata or prove every state of the rendered app. The 16 inherited extension files remain excluded. See extensions/local-draft for the separate offline popup with manual text input.

The reference build enables Sentry build instrumentation and production source maps only with POSTRAL_ENABLE_SENTRY_BUILD=1. This switch is separate from runtime credentials. The local Studio browser journey recorded zero HTTP requests. That observation cannot establish full-stack traffic independence. Retain the source exceptions until the corresponding public contracts are replaced and tested.

## Preview page and compiled output

Reading the preview route exposed an inline SVG with outlines of the old wordmark. It contained no searchable product name. Commit 9106aef5 replaced it with a Postral label and added a regression to the transform replay. The additional check in tools/artifact-identity.py compares 19 distinct path prefixes from the pinned mark sources. It cannot detect every graphical variation.

The conservative line scan in evidence/P03/web-output.json flagged 70 minified lines for investigation. The separate token inventory in compiled-context.json identified translation lookup keys, the existing featured_by_gitroom access flag and the postiz agent identifier on both sides of the compiled application. The latter two have exact source-level compatibility exceptions. No known operator destination or matching SVG prefix was detected by the additional check. This explains the raw findings within the checked scope. It does not establish that every route is visually independent or that there are no runtime requests.
