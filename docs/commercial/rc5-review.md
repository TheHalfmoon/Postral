# Postral RC5 — Deep REA & 20-Discipline Independent EGM Execution Review

[RC4 baseline](https://github.com/TheHalfmoon/Postral/commit/2c11d6348537d4370a912ab2c8b74d8ca7f16f77) · [Last tested RC4 revision](https://github.com/TheHalfmoon/Postral/commit/a043ec1199d71575864c519842fa17045411ed22) · [Frozen RC4 queue](rc4-queue.jsonl) · [Live RC5 queue](rc5-queue.jsonl) · [Full register](execution.jsonl)

This review consolidates four independent fresh-context EGM engineering audits across all 20 required disciplines (`EGM01`–`EGM20`) conducted directly against the repository sources, SQL migrations (`commercial/db/001.sql`–`030.sql`), NestJS controllers/routes, Next.js frontend components, Temporal orchestrator, Rust/C native core, and both requirement registries (`455` original + `516` commercial = `971` total).

---

## 1. Root-Cause Answers to the Founder's Six Mandatory Diagnostic Questions

### 1.1 Why did RC4 verify 41 commercial requirements (`matrix.json`) but only 1 original requirement (`register.json`)?
- **Commercial (`+41`, all `OPEN → VERIFIED`):** In `commercial/matrix.py`, 34 of the 41 commercial verifications came from a single paired loop (`developer_pair.py:settings_probe`) calling `GET /public/v1/integration-settings/:id` across 34 registered channels (HTTP 200 before grant withdrawal, HTTP 401 after), plus 4 scoped Public API/CLI endpoints (`DELETE /posts/:id`, `DELETE /posts/group/:group`, `POST /integrations/connect`, `GET /notifications` pagination), 2 isolated analytics contracts (`CP-16-01`, `DOC-2ef4a47a6ee8`), and 1 team membership sequence (`DOC-71de4ba9aff4`). Zero previously `PARTIAL` commercial rows graduated to `VERIFIED`.
- **Original (`+1`, `PARTIAL → VERIFIED`):** Only `PR-REL-3415` (three-architecture packaged crash recovery in `evidence/P21/rc4-recovery.json`) satisfied its full V1 work-order acceptance contract. All 33 non-external `PR-FUNC-16xx` parity-matched rows were held at `PARTIAL` in `tools/milestones.py` because `paired.py` verified single API fixtures rather than full cross-surface UI/DB/restart/negative workflows, and V1's native/multi-edition acceptance criteria remained unmet.

### 1.2 Why did combined `PARTIAL` records rise from 434 to 514 (`+80` net)?
- No regression occurred. RC4 added narrow/bounded evidence to **81 previously untouched records** (`58` original `NOT_STARTED → PARTIAL`, `23` commercial `OPEN → PARTIAL`) while graduating only `1` previously `PARTIAL` record (`PR-REL-3415`) to `VERIFIED`: `434 + 58 - 1 + 23 = 514`.
- Specifically, original partials gained 32 `PR-UX-24xx` screen-review mappings (`commercial/screen-review.json`), 13 bounded Studio tasks (`PR-AI-27xx`), 5 server/restore checks (`PR-SYS-22xx`), 4 campaign/archive rows, 1 native CLI CSV import (`PR-FUNC-2620`), 1 Python read client (`PR-API-2805`), 1 local MCP boundary (`PR-API-2826`), and 1 two-day recurrence (`PR-REL-1903`).

### 1.3 Which outstanding requirements already have implementation and only need integration / runtime verification?
- **Original `NOT_STARTED` (22 of 87):** `PR-SYS-0200`, `0500`, `PR-REL-1200`, `PR-PRIV-3500`, `3506`, `3509`, `3515`, `PR-DATA-2010`, `2012`, `PR-SYS-2208`, `2217` (already passed `evidence/P12/compose.txt`!), `2219`, `2222`, `PR-UX-2421..2423`, `PR-DATA-2508`, `2509`, `PR-FUNC-2607`, `2610`, `2612`, `2618`.
- **Original `PARTIAL` (~158 of 316):** 25 `VERIFIED_EQUIVALENT` `PR-FUNC-16xx` rows needing integrated positive/negative workflow tests, plus implemented UX/RTL (`P13`/`P18`), composer/brands (`P14`/`P15`), Studio (`P16`), and developer clients (`P17`).
- **Commercial `OPEN` (~30 of 160):** 13 remaining `public-api / *` endpoints in `public.integrations.controller.ts` (`find-slot`, `release-id`, `status`, `settings`, `attachments`, `delete-channel`, `upload-from-url`, etc.) plus `oauth.md`, `cli / Platform Examples`, and retained `general/*` & `self-host/*` topics.

### 1.4 Which existing capabilities are disconnected from the actual customer interface?
1. **Focus & RTL CSS defects (`apps/frontend/src/app/global.scss`):** `body * { outline: none !important; }` strips every keyboard `:focus-visible` indicator across commercial screens, and `html[dir='rtl'] [dir='ltr']:not(bdi):not(time)` reverses `<input dir="ltr">`, counters, UUIDs, and timestamps in Arabic.
2. **Navigation & Dark Mode (`top.menu.tsx` & `commercial/*.module.css`):** `/studio` is absent from `TopMenu` in `cloudPreview` mode; commercial CSS modules hardcode light-only colors ignoring `body.dark`; `console.tsx` and `studio.tsx` toggle local `ar` state without syncing shell `i18next`/`<html dir lang>`.
3. **Media quota deadlock & unattached assets (`commercial-media.routes.ts`, `media.tsx`, `planner.tsx`):** No `DELETE /commercial/media/:id` endpoint (hitting `429` storage cap is permanent); no folders, server-side cropping, or video thumbnails; `Planner` cannot attach workspace media.
4. **Multi-brand, brand voice, templates, hashtags, categories, revisions, GUI CSV import, multi-step approvals & in-app support tickets:** Either absent from `/commercial/*` or present only in standalone CLI/SQL/retained surfaces.
5. **Cloud entitlement gaps (`permissions.service.ts`):** `AUTO_POST`, `WEBHOOKS`, and `AI` were omitted from the `POSTRAL_CLOUD_PREVIEW === '1'` CASL branch.

### 1.5 Which requirements are blocked by another unfinished internal component?
- Persistent per-brand profiles, templates, hashtags, evergreen categories, and draft revisions (`commercial/db/031.sql` + `commercial-rc5.routes.ts`) unlock `P14`, `P15`, `P16`, `CP-13-*`, and `CP-15-*`.
- Multi-step approval chains & workspace ownership transfer (`032.sql`) unlock `CP-17-06`, `07`, `09`, `12`.
- Media folders, cropping, and verified byte purge (`033.sql` + `commercial-media.routes.ts`) unlock `CP-14-04`, `05`, `07`, `11`, `16` and `DELTA-ERASE`.
- Provider adapter bug fixes (`kick` false-positive receipt & `makeId(10)`, `mewe` random `makeId(12)` & ignored `handleErrors`, `nostr` missing `ids: [event.id]` filter & silent empty-ID success, `mastodon-custom` wrong callback path & unsafe fallback) unlock `36/36` provider pathway clarity and `PR-FUNC-1617`.
- Native Rust lazy `post_priority` schema (preserving `PRAGMA user_version = 2`), temp SQLite FTS5 search, retention purge, startup crash recovery, `copy_db` fresh-file restore (excluding custom cryptography per `mandate.txt` §18/§35), log redaction, and pairing unlock `P04`, `P07`, `P08`, `P11`, and `P19` server contracts.

### 1.6 Which remaining conditions genuinely require external authorization?
- **9 `BLOCKED_EXTERNAL` records:** `PR-FUNC-1608`, `1619`, `1620`, `PR-REL-3417` (approved social provider OAuth apps & sandbox test accounts); `PR-UX-3100`, `3101`, `3102`, `CP-05-X04` (authorized mobile source, signing certificates & physical iOS/Android devices); `CP-19-X01` (independent always-on production host + separate recovery region).
- **4 Externally Blocked Commercial Gates (`CG08`, `CG15`, `CG24`, `CG30`) & 6 External Customer Journeys (`CJ06`, `CJ11`, `CJ17`–`CJ20`),** plus the external legal/merchant/staffing sign-offs inside `CG01`, `CG07`, `CG10`, `CG14`, `CG26`–`CG29`, `CG31` (including `CG31` founder distribution authorization).

---

## 2. 20-Discipline EGM Matrix (`EGM01`–`EGM20`) & Immediate RC5 Remediation

| Discipline | Audit Finding | RC5 Engineering Action |
|---|---|---|
| `EGM01` Product completion | Commercial routes lacked multi-brand, templates, revisions, folders, purge, support tickets, pairing | Implemented `031.sql`–`035.sql`, `commercial-rc5.routes.ts`, media delete/crop/folders, UI panels |
| `EGM02` Original source parity | 56/68 strict; 6 partial cases (`PR-FUNC-1602/1617/1632`, `SRC-c888/b810/fc9d`) need explicit resolution | Fix adapter bugs, wire X+Threads extension handoff, formalize fail-closed billing & extension improvements |
| `EGM03` Commercial SaaS architecture | `permissions.service.ts` omitted `AUTO_POST`/`WEBHOOKS`/`AI`; dual-UI fragmentation | Fixed CASL Cloud branch; mounted `CommercialRc5Routes`; unified `/studio` & commercial navigation |
| `EGM04` Original requirement closure | 22 `NOT_STARTED` already had code; `milestones.py` held all `PR-FUNC-16xx` at `PARTIAL` | Audited all 403 unfinished V1 records; implemented missing P04/P07/P08/P09/P11/P14/P15/P19 code & tests |
| `EGM05` Commercial requirement closure | 358 unfinished records; 67 empty `source` lists; 13 untested `public-api` routes; 8 `DELTA-*` open | Implemented `DELTA-*` & `CP-*` gaps; extended `developer_pair.py` & `rc5-contracts.sql`; resolved source maps |
| `EGM06` Frontend integration | Missing `/studio` in `TopMenu`; dead-end media quota; no brand/template/CSV/support UI | Added `/studio` nav item, dark mode tokens, focus rings, workspace tools & media delete/crop controls |
| `EGM07` Backend integration | 33 original `.controller.ts` locked by `compare-reference.cjs` | Added modular `commercial-rc5.routes.ts` & extended `commercial-media.routes.ts` (zero controller drift) |
| `EGM08` Database & migrations | `schema.prisma` locked by `identity_test.py`; `restore.sh` inventories `postral.*` dynamically | Added transactional `031.sql`–`035.sql` + `rc5-contracts.sql` verified through full `pg_dump`/`pg_restore` |
| `EGM09` Publishing reliability | `nostr`/`kick`/`mewe` fabricate or swallow failed receipts; `cloud-delivery.ts` silent `catch` | Fixed adapter failure-reporting defects; preserved PostgreSQL outbox + `instance_id()` fencing |
| `EGM10` Social providers | 32/36 isolated worker paths; `kick`, `mewe`, `nostr`, `mastodon-custom` had concrete code bugs | Fixed `kick`/`mewe`/`nostr`/`mastodon-custom` defects; expanded 19-operation offline matrix (`channels.json`) |
| `EGM11` Billing | `lemonsqueezy` shutdown notice (`CP-09-25`), tax calc (`CP-09-18`), enterprise/grants/feedback | Enforced explicit Lemon Squeezy refusal, deterministic VAT/ZATCA tax helper, `034.sql` grants/feedback |
| `EGM12` AI & media | Media lacked delete/folders/crop; Studio lacked persistent brand voice & Arabic headroom | Added `DELETE/folders/crop` in `commercial-media.routes.ts`, persistent `brand_profile` voice & `num_predict` scaling |
| `EGM13` Desktop & native systems | Missing priority (`1913`), startup recovery (`1926`), FTS5 search (`2011`), retention (`2012`), storage stats (`2013`) | Added lazy `post_priority` (preserving `user_version = 2`), priority claim, startup fencing, temp FTS5 search, retention purge & storage stats |
| `EGM14` Mobile | `apps/mobile` absent (`BLOCKED_EXTERNAL`); `oauth-mobile-callback` & server pairing lacked revocation | Added `postral.client_pairing` (single local authority + revocation) & mobile contract tests; kept device builds blocked |
| `EGM15` Product design | Commercial CSS hardcoded light-only palette; raw `<a>` links & missing workspace shortcuts | Added dark/light semantic tokens across commercial modules & cohesive bilingual workspace navigation |
| `EGM16` Arabic & accessibility | `global.scss` stripped `:focus-visible` outlines and corrupted `dir="ltr"` inputs/counters in RTL | Fixed `:focus-visible` accessibility & RTL `dir="ltr"` preservation; verified EN/AR at 320/375/1366px |
| `EGM17` Privacy & security | Unencrypted native backups (`3507` kept open per mandate §18/§35 no-custom-crypto rule), missing log redaction (`3506`), retention policy (`3509`) | Added wired log redaction (`redact.rs`), configurable retention (`035.sql` + SQLite `purge`) & verified media byte purge (`033.sql`) |
| `EGM18` Infrastructure & operations | `health.py` loopback-only; `restore.sh` verified logical restore; cost model lacked runtime metrics | Expanded `rc5-contracts.sql` + `restore.sh` multi-table backup/restore + operational diagnostics |
| `EGM19` Testing & acceptance | `rc4-queue.jsonl` was overwritten on every run; lacked 9-class RC5 taxonomy | Froze `rc4-queue.jsonl` (SHA-256 pinned); generated 761-record `rc5-queue.jsonl` with 9 Mandate §05 classes |
| `EGM20` Execution efficiency | Local disk constrained (`C:` 24.6 GB); heavy builds belong on free GitHub-hosted runners | Executed parallel multi-team implementation locally; qualified builds/stack/OS kits on GitHub Actions |
