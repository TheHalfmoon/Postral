# Payment provider eligibility

Reviewed 1 January 2027 using public provider documentation. No account, agreement, merchant jurisdiction or settlement currency was assumed. All service transports remain disabled. The application trial collects no payment details.

## Selection by legal seller

| Candidate | Merchant location and approval | Published cost and technical constraints |
| --- | --- | --- |
| [Moyasar](https://moyasar.com/en/) | Saudi Arabia is a candidate market. Ask sales to confirm the seller's registration documents, beneficial ownership, settlement bank, accepted business category, currencies and recurring payment approval. Prepare a product description, pricing, refunds and contact details for review. | Fees require a sales quote. The [subscription test guide](https://docs.moyasar.com/docs/guides/subscriptions/testing.md) covers declined renewals and recovery. Confirm USD acceptance separately. Never send the current USD amount as SAR. |
| [Stripe](https://stripe.com/global) | The public seller list includes the UAE, UK and US. Saudi Arabia was absent at review. Confirm local merchant eligibility only for a jurisdiction in which the seller is actually established. | As an example, [UAE domestic cards](https://stripe.com/ae/pricing) list 2.9% + AED 1 per successful transaction. Billing, conversion and international charges need separate pricing. Use a [sandbox](https://docs.stripe.com/testing) with separate access. |
| [Paddle](https://www.paddle.com/help/start/intro-to-paddle/which-countries-are-supported-by-paddle) | A merchant of record for software. Saudi Arabia was absent from its unsupported supplier list. Obtain product, identity, domain, payout and business approval. This absence does not guarantee eligibility. | [Standard price](https://www.paddle.com/pricing) is 5% + USD 0.50 per checkout transaction. [Sandbox accounts](https://developer.paddle.com/build/tools/sandbox) are separate. Confirm payout currency, FX and applicable custom terms. |
| [Lemon Squeezy](https://docs.lemonsqueezy.com/help/getting-started/supported-countries) | The provider announces closure to new signups and shutdown on 31 March 2027. Its historical country list is insufficient for onboarding. | Exclude from new enrollment. No pricing assumption. |

Obtain the legal seller's jurisdiction, business type, settlement country and currency privately before choosing a provider. A payment gateway leaves merchant responsibilities with the seller. With a merchant of record, confirm the contractual split for tax, refunds, chargebacks and customer support. Confirm applicable invoicing and record retention obligations with the responsible adviser. No financial arrangement is needed to run the local checks.

## Integration boundaries

- [Moyasar plans](https://docs.moyasar.com/docs/guides/subscriptions/create-a-plan.md) use currency minor units. Require a distinct price mapping per revision. Hosted trial signup can temporarily verify a card with a one-unit charge and reversal. Keep Postral's existing card-free trial independent. [Signup](https://docs.moyasar.com/docs/guides/subscriptions/subscribe-a-customer.md) requires status confirmation before access. For [plan changes](https://docs.moyasar.com/docs/guides/subscriptions/manage-a-subscription.md) reconcile the next billing cycle without assuming immediate proration. Verify [webhook authentication](https://docs.moyasar.com/docs/guides/dashboard/setting-up-webhooks.md) over HTTPS, then retrieve authoritative state. Align [failure recovery](https://docs.moyasar.com/docs/guides/subscriptions/failed-payments.md) with the local grace deadline.
- For Stripe verify [price mode, interval and amount](https://docs.stripe.com/api/prices/object) before constructing a [checkout session](https://docs.stripe.com/api/checkout/sessions/create). For Paddle check [price and trial terms](https://developer.paddle.com/api-reference/prices/get-price) before preparing an [automatically collected transaction](https://developer.paddle.com/api-reference/transactions/create-transaction). Reject currency overrides, variable pricing and unapproved trials until supported.
- [Request preparation](prepare.cjs) accepts a normalized observation and private mapping. It serializes a test request without a host, credentials or network client. It cannot authenticate the observation. The [fixtures](prepare-test.cjs) use synthetic identifiers and reserved return URLs. Run `node commercial/payment/prepare-test.cjs` to check the three formats and rejection cases. No result establishes provider acceptance.
- Before connecting a sandbox, obtain separate permission. Retrieve provider prices using the provider's test credentials in a trusted service, validate ownership and environment, persist the customer-approved order with an immutable tenant binding, and reuse one request identity on retries. A reference field alone does not prevent duplicate orders. Require provider-specific idempotency or reconcile before retrying. Verify authenticated events and statements before applying benefits. Handle duplicate deliveries and missing or reordered events. Never grant access from a browser redirect. Keep secrets in the approved secret store and publish only redacted results.

## Private configuration template

Leave provider selection empty and transport disconnected. Keep completed mappings private. The template carries no credential and does not enable any endpoint.

```json
{
  "transport": "disabled",
  "binding": {
    "provider": null,
    "environment": "test",
    "version": null,
    "plan": null,
    "cycle": null,
    "priceId": null
  }
}
```
