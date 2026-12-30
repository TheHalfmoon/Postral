# Social publishing, AI and developer platform review

Review scope covers mandate §§3, 4, 23 and 27–29. This internal engineering assessment uses upstream Git commit `fac8de3eda2c79babfba1e962f0e4730479120e7`. Relative source references below start at that repository root. Library references prefixed with L/ resolve under `libraries/nestjs-libraries/src/`.

## EGM-10 • Social integrations

The post-transformation comparison in tools/provider-limits.cjs extracts each pure maxLength method from the pinned and adapted trees with the TypeScript parser. It follows the source class for inherited limits. It requires identical method text before exercising it in isolation. The [42 results](../../evidence/providers/limits.json) cover 36 entries including the disabled adapter and seven X settings cases. No provider constructor, authentication, transport, post creation or live quota was exercised.

**Findings and evidence.** [Provider registry](providers.json) maps 36 adapter files to the 35 constructors enabled in L/integrations/integration.manager.ts. The custom Mastodon constructor is commented out. Visibility and migration settings can further change the channels offered by a deployment. Among registered adapters, 12 declare channel analytics and 22 declare post analytics. These overlap. A method declaration alone cannot establish useful data, authorization, plan availability or even a nonempty implementation. [Static checks](../../evidence/providers/check.json) cover inventory integrity, inheritance and selected limits. Gate H remains **BLOCKED** for live use. No sandbox or live account was exercised.

Each record identifies source file and line, registration, authentication entry, custom field names or literal scopes where extractable, environment variable references, account hints, editor, settings DTO, content terms, character limits, media hints, publishing and analytics methods, validation, rate hints and qualification. A lexical match can include a comment, fallback setting or delegated call. Missing evidence is unknown. The adapter's job concurrency cap is a local scheduling choice. Provider quota windows, media bytes and duration, developer approvals, eligible accounts, fees and permission requirements must be confirmed independently for each product and tier. No entry certifies free access. The following interpretation supplements the per-field source references.

| Provider ID | Account or application to check | Content and special conditions to verify |
|---|---|---|
| linkedin, linkedin-page | Member OAuth versus organization administrator permissions | Organization inherits 3,000 characters. One video or a carousel of at least two pictures. Keep organization analytics separate. |
| x | Configured OAuth version, application entitlement, member tier | Ordinary 280, premium 4,000, article 100,000. Up to four pictures or one video. Verify article permission separately. |
| facebook | Meta app and Page access | Text, photos, video. Story requires media. |
| instagram, instagram-standalone | Business account linked to a Facebook Page versus Instagram app login | Media required. Check carousel range 2–20 separately from Story rules. |
| threads | Threads app and profile grants | Text, single attachment or carousel. Verify container completion. |
| tiktok, tiktok-business | Separate client applications and creator permissions | Video or photos required. Business hint allows 35 photos. Preserve distinct caption rules and delayed publication IDs. |
| youtube | Google OAuth and channel upload quota | Video required. Validate description and metadata separately. |
| pinterest | App and writable board | Images up to five. Video flow also needs a cover. |
| reddit | OAuth app, member and subreddit permissions | Verify each subreddit’s allowed submission types and pacing. |
| bluesky | Service, identifier and app credential | Optional media, up to four pictures or one video. |
| mastodon, mastodon-custom | Instance registration, member access | Check instance-specific text and attachment limits. Keep custom adapter disabled. |
| discord | Application, bot and destination permissions | Markdown message and channel delivery. Check mention behavior. |
| telegram | Bot and target chat permissions | HTML, media groups split at ten. Verify captions separately. The web3 marker describes the legacy connection UI. |
| gmb | Google Business Profile app and managed location | Update, event or offer. Optional single picture. |
| devto, hashnode, medium | User API key and publication permissions | Markdown articles. Confirm publication, title and tag constraints by platform. |
| dribbble | Application and eligible creator | Shot attachment, first file path and upload format. |
| wrapcast | Farcaster identity and Neynar configuration | Cast, reply and embed limits. Preserve the source identifier. |
| kick, twitch | Streaming app and chat permissions | Chat text capped at 500 by adapters. |
| lemmy | Service and member with community access | Community submission and a single cover. |
| listmonk | Configured instance and list authorization | HTML campaign. Treat delivery as a consequential external action. |
| mewe | Configured application and audience | Check post visibility and target settings. |
| moltbook | Agent connection and posting entitlement | Community post and reply. Validate derived title. |
| nostr | Signing identity and relay configuration | Verify note and reply semantics without exporting signing material. |
| skool | Browser extension and authorized community | Community post and replies. Keep disabled outside supported extension flows. |
| slack | Workspace app and channel grants | Message and replies. Check workspace limits. |
| tumblr | OAuth application and writable blog | Image post hint allows 30 pictures. Verify post type. |
| vk | Configured app and wall permissions | Verify wall destination and attachment support. |
| whop | Application and forum access | Markdown forum post and reply. Verify attachment processing. |
| wordpress | Configured site and publishing account | HTML article. Check draft versus published status. |

**Risk and assumption.** Membership in the manager does not guarantee an available app grant. A generic retry after an ambiguous response can duplicate a publication. Assume every provider can return an indeterminate outcome.

**Decision and alternative.** Keep TypeScript behavior behind a versioned interface while Rust owns job identity, policy checks and persistence. A simultaneous rewrite removes the bridge sooner but loses an executable comparison for account variants. Migrate one adapter after measuring usage, latency and maintenance cost. No usage ranking is available yet.

**Contract.** Derive provider operations from L/integrations/social/social.integrations.interface.ts. Use a versioned envelope with operation, brand, account, provider ID, immutable draft revision, validated provider settings, media references, attempt and deduplication key. Resolve authorization inside the adapter boundary. Return a receipt with remote ID and URL, pending correlation ID, explicit rejection, retry delay for confirmed nonacceptance, or unknown outcome. Persist before completing the job. Reconcile pending and unknown cases before resending. Preserve analytics windows, breakdowns and aggregation type. Expired authorization pauses delivery for reconnect.

**Experiments and acceptance.** P02 and P05 capture synthetic baseline payloads. P07, P08, P09 and P14 supply durable queue, storage, media and brand checks. P10 owns EXP-10 and EXP-12. Replay boundary lengths, invalid attachment combinations, delayed IDs, expired grants, throttling and restart after remote acceptance against a mock transport. Require identical normalized payloads and outcomes, zero cross-brand effects and no second send for an ambiguous result. Retain legacy routing until per-provider acceptance and authorized sandbox evidence exist. Store redacted fixtures under evidence/providers/ by provider and revision.

## EGM-13 • Optional AI

**Findings and evidence.** L/openai/openai.service.ts lines 8, 36–45 and 78–100 configure an OpenAI client and select models for clips and images. L/chat/mastra.service.ts builds the agent runtime. Neither source establishes offline inference or availability of the configured model names.

**Risk and assumption.** Brand guidance, private drafts and media may be sensitive. Assume zero model credentials and an offline machine on first run.

**Decision and tradeoff.** P16 should expose a typed generation interface with disabled, explicit local Ollama, user-selected OpenAI-compatible and optional founder endpoints. A single hosted model simplifies testing but adds a required service and cost. Admit only selected text, approved context, language, operation, model and output budget. Show destination and data before remote transfer. Never switch endpoints after timeout. Return editable suggestions with provenance. Model output has no authority to approve or publish.

**Dependencies and acceptance.** P04, P14 and P15 establish offline operation, brand boundaries and versioned drafts. EXP-14 must test disabled inference, local model discovery, cancellation, unreachable endpoint, consent withdrawal and Arabic/English output. Exercise generation, rewrite, summary, translation, tone, voice, platform variants, threads, captions, hashtags, campaigns, repurposing, calendar suggestions, quality, duplicates, accessibility and alt text. Require usable manual editing with AI disabled, zero unapproved network requests and isolated brand context. Compare local latency and memory under P20. Model availability and editorial quality remain open.

## EGM-14 • Developer platform

**Findings and evidence.** apps/sdk/src/index.ts lines 15–74 exposes post, postList, upload and integrations with a hosted default URL. apps/commands/src/tasks contains agent.run, configuration and refresh.tokens. These operational tasks evidence only a subset of a user CLI. L/chat/start.mcp.ts lines 59–90 uses Mastra. L/chat/tools/tool.list.ts lists 27 tool classes including scheduling, deletion, analytics and upload widgets. Tool registration and availability in each client require separate checks.

**Decision and tradeoff.** P17 should use one Rust command service for MCP stdio, native CLI, versioned HTTP and generated TypeScript client. Separate implementations simplify individual interfaces but multiply policy paths. Require explicit endpoint selection. Export OpenAPI operation IDs, versioned schemas and a machine-readable error format. Map read commands to brands, accounts, calendars, analytics, status and failures. Separate draft creation and edits, previews, media upload, campaigns, approval requests, cancellation and approved scheduling. Bind each write to actor, brand, requested scope, expected revision and request ID. Recheck effective policy before execution. Append a redacted audit event. Generate webhooks from a durable outbox with event IDs, bounded retries and deduplication. Add a Python client when a consumer justifies its maintenance.

**Risks, assumptions and acceptance.** Assume agent clients retry and may hold stale previews. P07, P08, P12 and P14 supply durability, HTTP and permissions. P17 owns EXP-15. Run the same synthetic calendar read, draft update, stale approval, denied cross-brand request, duplicate schedule, cancellation and failure query through every interface. Require matching outcomes, one durable action per request, no write from read scope, no inherited hosted URL and no public listener by default. Audit failures and replay webhooks into a local receiver. P22 must independently verify these outcomes.

## Optional integrations and reproducibility

* Optional research uses a synthetic request fixture. Validate the public query, language and limits. No transport ran.
* The local URL builder tests opted-in UTM attribution and rejects conflicting parameters. Proposed import fields are site, campaign, landing page, date range, traffic, conversions and source. Verify metric definitions, timezone and ownership before adding landing-page, product, content or SEO reporting.
* Offer clients the same scoped MCP contract. No separate internal source was copied and host interoperability remains open.

From D:/Postral, run `rtk proxy node tools/providers.mjs` to check the pinned Git objects against the committed registry. Set POSTRAL_REFERENCE to another local repository containing the same commit if needed. Append `--write` to regenerate the registry and report. Run `rtk proxy node tools/providers.contracts.mjs tests/research-catalog.json` to repeat the optional mapping experiment using a synthetic catalog. Node 24 and Git suffice. Source scans use pinned formatting and explicit assertions. Review extractor and expected counts together when changing revisions.
