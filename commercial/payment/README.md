# Payment controls

**Offline only.** The acquired Nest payment manager still resolves Stripe for web and RevenueCat for mobile. Public checkout, external synchronization, operator subscription creation, refunds, coupons and both webhook entry points remain closed. No setting or credential enables the provider transports in this revision. A blocked call returns HTTP status 503 through the Nest exception contract. Existing authentication, role and input checks may reject a request earlier.

## Customer behavior

- The tier query serves display quotes from [the shared catalog](../../libraries/helpers/src/commercial/catalog.json). It returns the catalog version, monthly and yearly price lists, trial terms and `checkoutEnabled: false`. Free, custom and unset prices are excluded. Legacy tier identifiers remain readable on existing subscriptions. Cloud preview serves the organization and trial console at /billing. There is no checkout there. The inherited screen outside Cloud still has its legacy price table.
- Trials have no card collection, authorization hold or automatic conversion. The old automatic product and price creation paths were removed. The adapter rejects both unmatched tiers and catalog entries without a verified provider price. The [payment boundary](../../libraries/nestjs-libraries/src/services/payment/payment.boundary.ts) supplies no such mapping.
- Switching an account sends no payment-provider email updates. An unbilled organization can pass the cancellation step before deletion. A Stripe customer reference or a non-lifetime Stripe subscription without a customer reference requires reconciliation before deletion. Existing app-store subscriptions still require cancellation by their owner in the store. Local account deletion does not cancel store renewal.

## Reproduce

From the repository root with the locked workspace dependencies installed, run `rtk proxy node commercial/payment/verify.cjs`. Compare stdout with [the recorded result](evidence.json). The fixture loads the acquired controllers, provider registry, payment service and providers in memory. It supplies synthetic environments, stubs organization and subscription reads, rejects unexpected dependent writes or tracking, and intercepts fetch. SDK imports fail the fixture. The counters cover method calls, including deletion preflight only. They establish no HTTP, database, browser, sandbox, merchant eligibility or live billing qualification.

The backend TypeScript build must resolve JSON modules and ship the imported catalog alongside the emitted helper code. [The replay overlay](../../tools/commercial-overlays/payment.json) records the inherited source edits against `beec674f`. The new payment boundary and test files are tracked separately.

## Conditions for a sandbox adapter

Verify eligibility and a dedicated test account first. Bind each test price ID to the exact catalog version, currency, interval and integer amount. Require authenticated provider events, environment validation, durable deduplication, ordered state transitions, reconciliation, an explicit purchase action and tenant-scoped audit records. Exercise duplicate, late, rejected and failed payment events, cancellation, account deletion and refund reconciliation in a test environment. Keep live collection disabled until separately authorized. Rolling back this code requires keeping external billing disconnected.
