# Postral • engineering index

The [founder engineering report](../founder-report.md), [recovery checkpoint](../checkpoint.md) and [independent findings](../../evidence/P22/review.md) supersede early feasibility observations for the tested Windows build. The tagged planning decision remains a historical record.

Read [progress and check results on GitHub](../progress.md). Start with [Plan.md](Plan.md) and the [bilingual dashboard](dashboard.html). [Open the offline Studio prototype](../../prototype/index.html) with synthetic data. It demonstrates review and local scheduling. It does not send a post. For actual release status use [qualification.json](qualification.json). No production permission is implied.

|Question|Where to look|
|---|---|
|Which goals, rights and constraints did the founder set?|[Directive and publication amendment](mandate.txt), [scope, authorization and ADRs](Plan.md), [upstream license](../../LICENSE)|
|What was acquired, discovered or deferred?|[Source registry](sources.json), [tags, branches and deltas](discovery.json), [blob inventory](tree.json), [dependencies](dependencies.json), [workspace lock](../../pnpm-lock.yaml)|
|Who is the customer, what works elsewhere and what costs money?|[Competitive research and functional matrix](market.md), journeys in Plan.md|
|What must be preserved and how does each requirement relate to delivery?|[Requirements, ownership, parity, work orders, verification, evidence and dependency layers](register.json), generated from [tools/plan.py](../../tools/plan.py)|
|What can each channel do? What interfaces exist for agents?|[Provider review](providers.md), [field-level inventory](providers.json)|
|Which assumptions were challenged?|[Engineering findings and risks](engineering.md), [readiness findings](goldfish_review_report.md), [experiments](experiments.md)|
|How are the UI and language tested?|[Studio documentation](../../prototype/README.md), [browser evidence](../../evidence/P00/browser.json), [counter evidence](../../evidence/P00/fixture.json)|

Requirements inherit acceptance and failure scenarios from the linked work order. Every PR id uses a discipline, a two-digit mandate section and a two-digit index within that section. Keep the directive immutable. Add new requirements with new identifiers. The inventory of possible source paths is a research aid, not verified equivalence. Read PARTIAL and BLOCKED literally. A capability may exist upstream and remain NOT_STARTED in the port. The same release decision must never be inferred from the count of completed checks.

## Planning outcome for the founder

The first justified investment is a reversible local studio for a portfolio owner. It takes the original counter and verifies local drafts, isolated targets, explicit review and recovery with synthetic data. The reasons to keep the original system include its provider-specific behaviors and ongoing workflow state. The reasons to keep the local binary independent include self-hosting complexity and optional paid service dependencies. No provider is selected for live publication. Full reference operation, deployment, agent access and parity remain separately gated.
