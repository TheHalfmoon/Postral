# Payment controls

See [seller eligibility, provider documentation and test configuration](eligibility.md) for the Saudi, UAE and other jurisdiction checks.

**Offline only.** The acquired Nest payment manager still resolves Stripe for web and RevenueCat for mobile. Public checkout, external synchronization, operator subscription creation, refunds, coupons and both webhook entry points remain closed. No setting or credential enables the provider transports in this revision. A blocked call returns HTTP status 503 through the Nest exception contract. Existing authentication, role and input checks may reject a request earlier.

## Customer behavior

- The tier query serves display quotes from [the shared catalog](../../libraries/helpers/src/commercial/catalog.json). It returns the catalog version, monthly and yearly price lists, trial terms and `checkoutEnabled: false`. Free, custom and unset prices are excluded. Legacy tier identifiers remain readable on existing subscriptions. Cloud preview serves the organization and trial console at /billing. There is no checkout there. The inherited screen outside Cloud still has its legacy price table.
- Trials have no card collection, authorization hold or automatic conversion. The old automatic product and price creation paths were removed. The adapter rejects both unmatched tiers and catalog entries without a verified provider price. The [payment boundary](../../libraries/nestjs-libraries/src/services/payment/payment.boundary.ts) supplies no such mapping.
- Switching an account sends no payment-provider email updates. An unbilled organization can pass the cancellation step before deletion. A Stripe customer reference or a non-lifetime Stripe subscription without a customer reference requires reconciliation before deletion. Existing app-store subscriptions still require cancellation by their owner in the store. Local account deletion does not cancel store renewal.

## Owner plan comparison

In the Cloud subscription details, choose a monthly plan and compare current usage. The [quote endpoint](../../apps/backend/src/api/routes/commercial-billing.routes.ts) checks the current owner, organization, ledger reconciliation and the complete stored catalog against the application catalog. It recomputes reserved seats, active channels, queued posts, storage and local draft usage. An unpriced interval, extra price field or stale version fails. Changing the selection clears the previous quote.

This is a preflight estimate only. It cannot reserve capacity, alter the subscription, issue a payment request or calculate tax and proration. The [database exercise](../db/console-test.cjs) compares all four offers and checks access after suspension. The [browser journey](../browser/journeys.cjs) compares successive selections in both languages and checks unchanged entitlements and history.

## Issuer records and reconciliation

Only an internal fixture importer can currently supply issuer files. [The import function](../db/022.sql) accepts an existing activation, renewal or plan change. Its normalized event must carry the issuer document ID, issue instant, USD cents and SHA-256 of the original file for each invoice or receipt. Duplicate imports return the original file ID. Conflicting issuer metadata or bytes are rejected. The PDF envelope and 2 MiB limit are input checks. They do not establish authenticity or file safety. A future connector needs an authenticated source, signature verification, content screening and retention policy before enabling intake. No public upload endpoint exists.

[The statement comparison](../db/023.sql) takes a separate ordered array of external event IDs and normalized details, the subscription identity, expected period end, state, plan and cadence. Exclude the internal trial. It checks the full sequence and document metadata against stored originals. The result contains discrepancy counts and a contract mismatch flag. A difference requires review and cannot change an entitlement. The [annual fixture](../db/annual.sql) supplies its own temporary price and rolls back after testing renewal. The public catalog has no annual offer.

## Signed controlled issuer

[The internal importer](issuer.cjs) verifies a test-only issuer envelope before touching the ledger. The exact UTF-8 JSON bytes carry an environment, catalog version, organization, subscription, creation time, purpose and payload. A caller supplies the expected tenant, subscription and a dedicated in-memory 32-byte signing key independently. The five-minute window limits stale requests. The event ID and sequence in PostgreSQL handle replay and competing delivery. The importer stores activation or renewal and both original PDF files in one transaction. Failure, refund, scheduled cancellation and resumption carry no files. It checks catalog prices for full charges. It cannot price a prorated change.

Reconciliation accepts a separately signed complete statement. It compares every event and file, the final period, state, plan and interval. Discrepancies do not change access. The reference issuer generates one-page test invoices and receipts. They have no tax or settlement validity. This format models an authenticated handoff inside the isolated test harness. It does not implement a commercial provider's signature format. The verifier is never registered as a public endpoint. Only the fixture source is permitted. Immediate cancellation continues to use the existing internal ledger path and requires separate issuer timing reconciliation.

Run `node commercial/payment/issuer-test.cjs` for the signature, scope, attachment and catalog checks. The [disposable PostgreSQL workflow](../db/documents-test.cjs) also runs the signed lifecycle. It intentionally conflicts the second document of a renewal and verifies rollback of the first document and contract. It compares downloads through the owner controller to the original bytes, replays each event, and rejects changed history. Test data is rolled back.

## Reproduce

The Cloud workflow runs [the isolated issuer](../stack/browser.py) and [the customer session](../browser/journeys.cjs) together. A trial expires before the isolated issuer activates a monthly subscription and supplies synthetic documents. After the owner recovers access, the exercise applies a higher tier, a lower tier, a failure, renewal, refund, scheduled cancellation, resumption and immediate cancellation. Each event is replayed with the same identifier. Each transition must appear exactly once in the refreshed subscription panel, with the corresponding API plan, channel limit, access deadline and unchanged issuer files. A separate statement with a one-cent refund difference must fail reconciliation. A cancelled customer must lose scheduling access.

This fixture supplies normalized events directly to the existing PostgreSQL ledger on an isolated runner. There is no public route for this operation. It provides no evidence of an authenticated webhook, customer-initiated cancellation, payment collection or a merchant sandbox.

From the repository root with the locked workspace dependencies installed, run `rtk proxy node commercial/payment/verify.cjs`. Compare stdout with [the recorded result](evidence.json). The fixture loads the acquired controllers, provider registry, payment service and providers in memory. It supplies synthetic environments, stubs organization and subscription reads, rejects unexpected dependent writes or tracking, and intercepts fetch. SDK imports fail the fixture. The counters cover method calls, including deletion preflight only. They establish no HTTP, database, browser, sandbox, merchant eligibility or live billing qualification.

The backend TypeScript build must resolve JSON modules and ship the imported catalog alongside the emitted helper code. [The replay overlay](../../tools/commercial-overlays/payment.json) records the inherited source edits against `beec674f`. The new payment boundary and test files are tracked separately.

## Conditions for a sandbox adapter

Verify eligibility and a dedicated test account first. Bind each test price ID to the exact catalog version, currency, interval and integer amount. Require authenticated provider events, environment validation, durable deduplication, ordered state transitions, reconciliation, an explicit purchase action and tenant-scoped audit records. Exercise duplicate, late, rejected and failed payment events, cancellation, account deletion and refund reconciliation in a test environment. Keep live collection disabled until separately authorized. Rolling back this code requires keeping external billing disconnected.
