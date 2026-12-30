# Postral Commercial Master Plan V2

This extends [V1](../master-plan-v1/Plan.md) after the [commercial review](review.md). Cloud delivery takes precedence across work orders. Keep the acquired application working throughout. A feature is commercially ready only after its integrated journey, negative cases, rights, operating procedure and measurable evidence pass independent review.

[Reviewed scope](scope.json) · [Commercial matrix](matrix.json) · [Provider capabilities](channels.json) · [Reference and economics](market.md) · [Acceptance findings](acceptance.md) · [Verification](verification.md) · [Operations](operations.md) · [Release gates](readiness.md)

## Product and boundary decisions

Cloud and Community share the existing Next frontend, Nest API, Prisma/PostgreSQL, Redis, Temporal workflows and workers, provider clients and object storage. Cloud owns paid contracts. Community runs independently of Postral infrastructure and payment secrets. Desktop preserves local SQLite rehearsal. Desktop and Mobile connect through the selected server's authenticated versioned API. Developer clients use the same authorization and quotas. Each schedule has one authoritative execution host. A local record cannot act as a Cloud receipt. Mobile distribution requires verified rights and pairing revocation on both platforms. Keep Rust and C for tested local functions and integrate individual replacements only after differential verification.

For every capability inspect the acquired implementation first, then authorized founder components, compatible external components, adaptation, integration and only then new implementation. Keep the original notices, pinned provenance and exact source offer for the deployed revision. Recheck asset licenses, service contracts and rights to any later upstream changes. No paid setup, production deployment, real charge or live publication is approved.

## Work orders and exit criteria

| ID | Delivery and integration point | Prerequisites | Exit test and rollback |
| --- | --- | --- | --- |
| CW01 | Inventory current products and releases against the pinned import, keep V1 and V2 traceability separate | — | Rebuild matrix, detect missing IDs or sources. Revert invalid links without rewriting history. |
| CW02 | Build the full acquired web stack and exercise original login, API, database and workers in disposable infrastructure | CW01 | Register, activate, save and reload after restart. Block unapproved egress. On failure stop isolated services and retain diagnostics. |
| CW03 | Reuse organization authentication, add workspace and brand scopes across records, storage and queues | CW02 | Two clients inside one organization plus another organization. Deny stale membership and cross-client writes. Keep ambiguous records inaccessible during migration. |
| CW04 | Version pricing, commerce projection, provider inbox, trials and transactional quotas at the server | CW01 | Race the last unit, replay and reorder events, expire a trial and verify denial. Freeze writes and reconcile on ambiguity. |
| CW05 | Original bilingual public routes, onboarding, customer and operator workspaces | CW01, CW03, CW04 | Verify sign-up through a first draft in both directions. Audit and limit operator access. Disable unqualified actions. |
| CW06 | Retain composer, storage, media processing, approvals, calendar and content workflows | CW03 | Edit a scheduled revision and replace media. Invalidate approval and retain history. Revert to draft on uncertainty. |
| CW07 | Keep acquired provider clients and version Temporal scheduling with a PostgreSQL attempt ledger | CW03, CW04, CW06 | Race workers, cancel and revoke access. Hold unknown results for reconciliation. No implicit retry after an ambiguous write. |
| CW08 | Adapt retained analytics, AI tools, MCP, API, CLI, SDK, automations and reporting | CW04, CW07 | Separate absent and zero observations. Deny out-of-scope calls and unapproved AI sends. Roll back to read-only access. |
| CW09 | Qualify Community, Desktop, Mobile and native interoperability | CW02, CW06 | Pair, revoke and reconcile edits offline. Verify clean install and restore. Preserve the existing web path on failures. |
| CW10 | Operating cost, support, privacy, deployment and continuity | CW01 | Test restoration, rollback, export, deletion and incident ownership on synthetic data. Keep public access closed. |
| CW11 | Independent commercial release decision | CW02–CW10 | Require explicit evidence for all gates and journeys. Unresolved items hold activation. |

## Detailed implementation plan

Start CW02 and CW04 independently. Use development-only network isolation and a fresh database per run. No direct schema push into a customer database. Deploy additive migrations first. Resolve the authenticated user on the server, check an active organization membership and require an explicit workspace and brand for scoped actions. Composite references must include the owning organization and workspace. Check object keys, cache entries and asynchronous operations against the same identifiers. Map existing organizations into a default workspace after a verified backfill. Treat Customer as a grouping hint only. Resolve ambiguous ownership manually. Retain audit tombstones when removing a membership.

Keep provider-specific credentials outside application state. The billing provider verifies an event and maps external IDs to an existing contract. Apply it once in an organization transaction with an immutable event key and effective time. Keep refunds distinct from cancellation. Coalesce duplicate notifications, hold stale or mismatched state for reconciliation and preserve prior contract terms. Offers and enterprise overrides need dated approval. Use the experimental catalog, include a 14-day trial for eligible new Cloud customers and restrict expensive operations until priced. Read decisions at request, reservation and dispatch. Release quota after a definitive rejection. Retain ambiguous reservations until reconciliation.

Retain Temporal V113 histories. New workflows need a distinct version at both call sites, with a unique key per organization, workspace, integration, post, revision, occurrence and thread part. Serialize delivery against cancellation and require approval of the exact content and attachment hashes. Apply an initial fifteen-minute late hold to new Cloud work pending product validation. Resume confirmed failures only under bounded provider-specific retry policy. Never automatically resend unknown outcomes or restored pending jobs. Persist provider IDs, receipt time and status before updating analytics. Require a worker on an authorized always-on host independent of the customer machine.

Link each commercial capability to an original source or an explicit gap, a work order, an acceptance condition and its proof. Keep implementation, offline tests, sandbox results, live results and blockers independent. Preserve the pre-existing 455-entry register and all 68 feature comparisons. Review the commercial extension alongside those records. No release credit follows from an isolated test, a rendered page or admission of this plan.
