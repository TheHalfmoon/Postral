# Commercial acceptance review

**Hold public launch and payment collection.** This source review covers the public website, the retained Cloud workflow and payment controls in the working tree based on `b32a87e3`. It uses existing evidence. No build, hosted run or external request was performed for this review. Later corrections require a fresh check on their exact revision.

## Agency authorization

Independent review flagged that an unapproved post could fail scheduling for either of two reasons. The added positive control approves the Studio draft, attempts the other client's valid destination, then successfully holds the original destination. See [the evidence and restrictions](verification.md#agency-publication-and-archive-boundaries).

## Trial account closure

The independent review identified old deletion links, pending writes against retained parent records and external payout links as risks. The Cloud service blocks the old routes, rechecks credentials and excludes connected accounts. Database tests exercise a late insert blocked on the closure transaction. CJ22 and CP-08-15 cover the tested single-owner trial. CP-19-18 stays partial because a cross-host recovery and deletion policy covering backups have not been demonstrated. No customer data was used.

## Studio and provider review

Independent review found a stale destination after erasing both Studio text fields. The workspace now remains locked through an active attempt until explicitly cleared. The reviewer also flagged ambiguous Reddit listing matches and reuse of a preceding Instagram story receipt. The adapter tests cover both failures and the legacy Reddit activity retry. [Acceptance scope](verification.md#reviewed-studio-drafts-and-provider-receipts) covers local metering and review only. The [subsequent campaign review](verification.md#campaign-review-and-measured-client-reports) covered the three-draft workflow. External provider and inference quality acceptance remain open.

## Client isolation and data access

Independent review required a disabled owner test, an unchanged audit count on denials, matching metric visibility after access expiry and a separate state for consent restored to another database. The implementation now checks each condition. The [hosted results and limits](verification.md#client-reports-and-workspace-archives) support CJ21, CJ23, CG16 and CP-08-16 for current Cloud workspace data. Historical migration, complete account erasure and vendor reconciliation stay open. Mobile-width browser coverage contributes partial evidence to PR-UX-2412. It does not establish native phone behavior or full accessibility.

## EGM execution review at 59463c23

Two independent reviews traced the acquired services and assessed readiness against the existing journey definitions. Both found that the HTTP exercise in `commercial/stack/journey.py` passes cookies explicitly and tests a disconnected channel. That covers denial, leaving the browser session and successful scheduling untested. The redirect in `layout.context.tsx` can also bypass trial setup. Verify enrollment from each website locale through activation and returning login with browser-managed cookies.

The acquired post repository rotates groups during edits and the service can swallow workflow start errors. Preserve Community behavior. For Cloud, require the approved immutable post ID and UTC instant and record the dispatch hold in the same database transaction. Exclude holds from legacy workflow starts and sweeps. Require a provider receipt before reporting delivery. The acquired media controller only scopes to the organization. Check workspace ownership and file integrity separately. No journey passes on this review alone.

## Independent execution decisions

[Hosted evidence](verification.md) supersedes the original findings below where explicitly recorded. Independent review of the application, SQL, controller and browser assertions supported upgrading the website, private image handling, two-channel text, history, operator inspection, scheduling and separate worker processing checks. Earlier readiness findings remain in the historical section.

The review identified a lock inversion between draft edits and queue admission. Migration 013 orders the draft and channel locks before rechecking ownership. The review also identified that a different database incarnation can be missing a receipt and that the shared library could expose private image metadata. The restored worker now fences that consent, while the shared library excludes private records from lookup, updates, counts and pagination. The support view is scoped to an audited, content-free lookup. A selected impersonation identity cannot act as the operator or access private Cloud media, billing or Studio.

The hosted evidence is cumulative. A successful engineering build covers only the specified operating system and architecture. Timing and receipt assertions use disposable databases and a synthetic transport. Any social or payment action, deployment, real-customer trial, signed distribution and release rights still require separate authorization and evidence.

### Workspace review

The team review found that invitation admission could take the contract lock before the organization lock and conflict with other quota operations. All team changes now lock the organization first, recheck active membership and serialize on the contract. A retained membership write uses the same capacity, including outstanding reservations. The review also found that an approval carrying the image digest alone could precede the submission and wait for unseen text. An editorial decision must match both the stored text and the image digest. Disabled contributors, replayed decisions and changed text fail.

[The checks](verification.md#workspace-access-and-editorial-decisions) use activated accounts and a seeded second workspace. They qualify the in-app invitation and editorial decision paths, with one brand per workspace. Cross-client reporting, exports and authority to publish require distinct evidence.

## Historical follow-up

[The follow-up implementation](https://github.com/TheHalfmoon/Postral/commit/a44e69fc0852f9aa5060d2db824eb7a2915df1ff) uses contract-derived Cloud profile limits and authorization and passes the locale into authentication. The [database exercises](../../commercial/db/results.txt) compare the actual profile and policies before and after the trial. The [locale tests](../../marketing/QA.md) use the real proxy with opposing browser and cookie preferences. The hosted budget increased to 80 minutes. [Payment guidance](../../commercial/payment/README.md) now identifies both billing surfaces. The HTTP harness also checks the denial response for mutations and callback intake. Application-level browser and hosted acceptance remain open.

## Earlier blockers observed on the reviewed revision

| Finding | Evidence and required check |
| --- | --- |
| The account can show the wrong plan and allowance. | [Cloud configuration](../../commercial/stack/check.py#L108) supplies no Stripe keys. [The profile](../../apps/backend/src/api/routes/users.controller.ts#L105) then reports 10,000 channels, an Ultimate fallback and no trial. [The journey](../../commercial/stack/journey.py#L155) checks identity there but checks the five-channel Creator trial only in the overview. Derive Cloud display values from the same contract. Compare both responses before enrollment, after a retry and after expiry. Preserve Community behavior separately. |
| The language selected on the website can change during registration. | [Both localized links](../../marketing/site.mjs#L100) target identical app paths. [The app](../../apps/frontend/src/proxy.ts#L18) chooses a cookie or browser language. [The site test](../../marketing/test.mjs#L199) checks the destination URL. [The stack request](../../commercial/stack/journey.py#L71) forces English and later forwards a cookie manually. Carry the selected locale into the app and follow both language paths through activation, trial and first draft in a browser with a different default language. |
| Paid enrollment remains unavailable. | [Payment evidence](../../commercial/payment/evidence.json) records 195 denials and zero observed side effects with synthetic dependencies. [Hosted quote checks](../../commercial/stack/journey.py#L114) verify catalog values and disabled checkout. Add authenticated HTTP denial checks for mutations and webhook entry points. Before any sandbox purchase, qualify a merchant test account, map exact catalog terms and reconcile purchase, invoice, cancellation and refund. Keep live transport closed. |

## Earlier evidence limits

- [Website QA](../../marketing/QA.md) records 58 pages and 116 renders with manual Edge cleanup. [The workflow harness](../../commercial/stack/check.py#L195) omits the browser flag, so its marketing stage covers HTTP only. Verify unattended shutdown, accessibility, legal notices, private support and service status before launch.
- [The hosted workflow](../../.github/workflows/cloud.yml#L13) allows 45 minutes. [Three sequential builds](../../commercial/stack/check.py#L204) allow 55 minutes combined before service checks. Budget the stages against measured runner times and retain sanitized results per commit. The worker check delivers local email. The draft uses a disabled channel. Neither qualifies social delivery.
- [The Cloud billing page](../../apps/frontend/src/app/%28app%29/%28site%29/billing/page.tsx#L11) selects the account console in preview. Clarify [the payment guide](../../commercial/payment/README.md#L7) so its legacy price-table warning applies to the other branch. Test rendered plan labels in both modes.
