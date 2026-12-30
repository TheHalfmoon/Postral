# Commercial reference and cost decisions

Evidence observed on 30 December 2026. Public marketing is evidence of positioning. It cannot establish merchant eligibility or running product behavior.

## Baseline and discovery

[Public release](https://github.com/gitroomhq/postiz-app/releases/tag/v2.31.0) v2.31.0 was the latest listed release at inspection. [The main-branch comparison](https://github.com/gitroomhq/postiz-app/compare/v2.31.0...ac644b13554e90b7a8c8f366b6c03e63cb1c3519) had 58 subsequent commits touching 121 paths. [The inventory](upstream.json) records the exact hashes, files and public organization repositories. Do not apply main wholesale. Review single-platform MCP tools, grant-based billing, cancellation feedback, Instagram metric freshness and disconnect handling, provider refresh indicators, Moltbook reconnection and media erasure individually. A later edit does not imply that the base lacks the entire feature.

The [website](https://postiz.com/) presents agent-driven and classic scheduling with an embedded demonstration, developers and workflow automation. This inspection covers public text and the documented [first post](https://docs.postiz.com/general/quickstart.md). Playback and authenticated product testing remain outstanding. [Public pricing](https://postiz.com/pricing) displayed a seven-day trial with monthly Standard $29 for five channels, Team $39 for ten, Pro $49 for thirty and Ultimate $99 for one hundred. Separate image, video and clipping allowances illustrate why channel count alone cannot govern cost. These terms are not the Postral offer.

The [documentation index](public-index.json) contains 176 public topics at observation. Detailed samples included [connection choices](https://docs.postiz.com/general/channels/connect.md), [scheduling](https://docs.postiz.com/general/composer/scheduling.md), [attachments](https://docs.postiz.com/general/composer/media.md), [client review](https://docs.postiz.com/general/approvals.md), [analytics](https://docs.postiz.com/general/analytics.md), [RSS](https://docs.postiz.com/general/automations/auto-post-rss.md), [agents](https://docs.postiz.com/general/agents.md), [captioned clips](https://docs.postiz.com/general/clipping.md), [API](https://docs.postiz.com/public-api/introduction.md), [MCP tools](https://docs.postiz.com/mcp/tools.md) and [CLI](https://docs.postiz.com/cli/introduction.md). The unlisted review link enables comments but does not enforce approval. Require a separate signed-in revision decision for gated campaigns. The published docs, marketing lists and source have different channel counts and distinct variants. Use integration identifiers when qualifying support.

The main repository is AGPL-3.0. Supporting repositories include documentation, a Helm chart, n8n integration, agent tooling and mobile source. Treat detected license labels as preliminary. Unknown rights remain unresolved, especially for mobile. The existing [source record](../master-plan-v1/sources.json) retains earlier acquisition decisions. No additional repository was copied.

## Payment options

[Stripe](https://stripe.com/global) lists supported business regions including extended network distinctions. Establish the legal entity, settlement bank and available payment methods before onboarding. [Paddle](https://www.paddle.com/help/start/intro-to-paddle/which-countries-are-supported-by-paddle) describes supplier location restrictions. Confirm merchant-of-record acceptance, product review and payout support separately. [Lemon Squeezy](https://docs.lemonsqueezy.com/help/getting-started/supported-countries) currently states that new signups are closed and shutdown is planned for March 31, 2027. Exclude it from new onboarding. RevenueCat is present for mobile lifecycle handling and needs store contracts. No jurisdiction, tax nexus, approval, settlement rate or live merchant account is assumed.

## Unit economics

Run `python -B commercial/economics/model.py --check`. All values are illustrative USD planning inputs. [Scenario data](../../commercial/economics/scenarios.json) exposes assumed rates, capacity steps, itemized spend, trial exposure and usage volumes. No revenue, customer or vendor quote is represented as actual. Mix is 50% Creator, 30% Professional, 15% Business, 5% Agency. Use weighted monthly revenue of $30 per payer and annualize by twelve. Enterprise, indirect taxes, discounts and annual prepayments are excluded.

| Paying | MRR | ARR | Cost per payer | Contribution margin | Heavy-use margin |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 10 | 300 | 3,600 | 27.20 | 9.34% | −248.03% |
| 100 | 3,000 | 36,000 | 9.02 | 69.94% | −187.43% |
| 1,000 | 30,000 | 360,000 | 7.38 | 75.38% | −181.98% |
| 10,000 | 300,000 | 3,600,000 | 7.30 | 75.67% | −181.70% |
| 100,000 | 3,000,000 | 36,000,000 | 7.30 | 75.67% | −181.70% |

Assume 40 trial starts per 100 payers each month and fourteen days of consumption at the same rate, including support. Round capacity up by resource, initially one worker per 350 active equivalents, one web unit per 500 and one database unit per 1,000. These are hypotheses pending load tests. The first positive monthly contribution occurs at nine payers before engineering, sales, compliance and overhead. This is not company break-even. The stress scenario includes 35 generated video minutes, 120 GiB egress and 8,000 paid provider requests per active equivalent. Keep synthetic trial spend capped. Do not bundle paid video or expensive APIs at these prices. Price measured packs separately after obtaining supplier terms and target a minimum 70% contribution after support and fees. Keep Community free with operator-funded infrastructure.
