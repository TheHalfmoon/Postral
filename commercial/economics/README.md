# Cloud subscription economics

Public USD list rates checked January 1, 2027. This is a planning exercise. No account, vendor contract, production usage, checkout or customer revenue was involved.

Run `python -B commercial/economics/model.py --check` and `python -B commercial/economics/test_model.py` from the repository root. Omit `--check` to regenerate [the itemized scenarios](scenarios.json).

## Decision

The [experimental catalog](../../libraries/helpers/src/commercial/catalog.json) at $15/$29/$59/$99 gives $30 monthly revenue per paying organization at a 50/30/15/5 percent mix. At 100 payers, test **$19 Creator, $35 Professional, $69 Business and $119 Agency**. That mix averages $36.30 and clears the modeled 70% contribution target at unchanged demand and usage. Keep Community self-hosted. Leave Enterprise and annual contracts unpriced until usage and supplier terms are known. The live catalog is unchanged.

| Payers | Monthly revenue | Monthly spend | Spend per payer | Contribution | Uncapped stress | Average price for 70% |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 10 | $300 | $294.96 | $29.50 | 1.68% | -1567.99% | $107.64 |
| 100 | $3,000 | $1,047.46 | $10.47 | 65.08% | -1504.58% | $35.59 |
| 1,000 | $30,000 | $8,753.37 | $8.75 | 70.82% | -1498.84% | $29.07 |
| 10,000 | $300,000 | $86,625.57 | $8.66 | 71.12% | -1498.54% | $28.73 |
| 100,000 | $3,000,000 | $866,098.80 | $8.66 | 71.13% | -1498.54% | $28.72 |

The first positive monthly contribution occurs at ten payers. Budget for a subsidized pilot. The target price divides all modeled costs except percentage fees per payer by 0.264 (1 less 70% contribution and 3.6% fees). Figures exclude engineering, sales, compliance, taxes, discounts, chargebacks, redundancy, cross-cloud transfers and unpriced provider fees. Company break-even remains unknown.

## Metering decisions

- Keep bundled AI at zero as in the catalog. Stress adds 35 generated minutes at $315 per active equivalent plus 500,000 input and 250,000 output tokens. Require prepaid budgets and hard stops before dispatch, including retries.
- Meter reads by returned resource and writes by operation. Three URL posts, 27 ordinary posts and 270 billable post reads cost $2.355. Just 75 URL posts consume a $15 subscription before any other expense. Require a separate funded limit on paid providers, analytics polling and automation fan-out. Exclude paid calls from free trials.
- Enforce storage, retention, scheduled post, request and processing limits separately. Count every output rendition. Cap transfer, backup retention, email bursts, trial starts and assisted support. Include per-organization spend alerts and refuse exhausted budgets. These are recommendations pending implementation evidence.

## Price basis

| Source | Modeled unit |
| --- | --- |
| [DigitalOcean Basic Droplets](https://www.digitalocean.com/pricing/droplets) | $24 monthly per 4 GiB app or worker node, $48 per 8 GiB Temporal/search node, $12 per 2 GiB Redis or monitoring node. Assumes self-managed software. |
| [DigitalOcean managed PostgreSQL](https://www.digitalocean.com/pricing/managed-databases) | Standard single nodes at the minimum disk size, $60.90 monthly for 4 GiB application and $30.45 for 2 GiB Temporal. |
| [Cloudflare R2 Standard](https://developers.cloudflare.com/r2/pricing/) | New subscription from January 1, 2027 at $0.0185 per GB-month for media and backup copies. Multiply GiB by 1.073741824. Direct egress free. $4.50 and $0.36 per million Class A and B operations. Uses prorated list values before credits and invoice rounding. |
| [Google Transcoder](https://cloud.google.com/transcoder/pricing) | $0.03 per HD output minute at default rates. |
| [Gemini 2.5 Flash-Lite](https://ai.google.dev/gemini-api/docs/pricing#gemini-2.5-flash-lite) and [fal Veo 3.1 Fast](https://fal.ai/models/fal-ai/veo3.1/fast) | Standard text $0.10 input and $0.40 output per million tokens. 1080p with audio $0.15 per generated second. Stress only. |
| [AWS SES](https://aws.amazon.com/ses/pricing/) | $0.10 per thousand outbound messages without attachments. |
| [X API](https://docs.x.com/x-api/getting-started/pricing) | $0.005 per billable post read, $0.015 per ordinary create and $0.20 per create with URL. Other networks require separate terms. |
| [Stripe US](https://stripe.com/pricing) and [Billing](https://stripe.com/billing/pricing) | One successful domestic card payment per payer at 2.9% plus $0.30, plus 0.7% pay-as-you-go subscription volume. Merchant eligibility unresolved. |

## Measurements and uncertainty

The [Windows desktop benchmark](../../evidence/P20/bench.json) measured 82,397,960 bytes of SQLite including WAL for 110,001 posts and a 5,443,584-byte worker resident set. Ten full uncompressed copies retained for a month would cost about $0.0152 in prorated R2 storage. This reference is separate from the cloud totals because PostgreSQL, Temporal, media and web processes have different resource requirements.

Node capacities, traffic and support time remain hypotheses. The model rounds each node pool up, allows 40 starts per 100 payers with 14 days of equivalent consumption per trial, and reserves six support minutes per active equivalent at an assumed $30/hour. The trial reserve conservatively includes the same paid activity as each scenario even where limits would block it. Stress deliberately ignores entitlements and holds node sizing fixed. Before selling, measure peak process memory, database and WAL growth, object operations, output minutes, support time and per-provider billable events by tier under representative cloud load. Recalculate prices at the observed mix.

## Measured application footprint

[Hosted Cloud profile reads](../../evidence/P20/cloud-reads.json) sampled the Nest process at 1,111,840 KiB after 100 requests at concurrency four. This represents about 26.5% of the modeled 4 GiB application node for one warm process. Its final sample leaves about 2.94 GiB before the OS, web frontend, caches, connection pools and burst growth. Treat that headroom as unallocated. The 500-customer assumption is still unverified. A capacity decision needs a representative mixed load, simultaneous worker measurements, database and storage growth and a failover drill.
