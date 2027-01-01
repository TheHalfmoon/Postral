# CW02 · Retained application check

Run [Postral Cloud application check](../../.github/workflows/cloud.yml) manually on the public `TheHalfmoon/Postral` main branch. The job is limited to GitHub-hosted Ubuntu 24.04. Use the run URL, checked-out SHA, individual PASS or FAIL lines and final conclusion as evidence. A queued run and the presence of this workflow provide no qualification.

## Personal settings

In `/billing`, select **Edit preferences** under **My profile and email**. The name and bio belong to the signed-in account across its organizations. Choose which post results, streaks and product updates should generate email. Save once. A stale tab must reload before editing a more recent revision. The settings form does not replace the account picture, change credentials or grant access to any workspace.

## Queue capacity

A top-level queued post occupies one slot until it leaves the queue. A full queue keeps the next approved draft unscheduled. Once capacity returns, refresh the reviews and confirm the schedule again. The worker checks active channels and queued posts against the current plan. A downgrade below current usage can block a due Mastodon delivery and return it to drafts. Review that draft again before rescheduling. Restored or uncertain deliveries still require separate reconciliation.

## Recover a local password

From `/auth/login`, select the forgotten password link and enter the email for an active local account. Open the most recent email within 20 minutes. Use matching passwords of at least eight characters and at most 72 UTF-8 bytes. Once the reset succeeds, sign in again on each device. All prior links and sessions are invalid. Request a fresh link after upgrading from a release without the reset epoch. Identity provider accounts use their own recovery process.

The isolated test uses a loopback mailbox. Never copy a recovery URL into reports, issue trackers or service logs.

## Client reports and export

Choose **Order confirmed posts by** to compare favorites, boosts, replies or quotes. The report sorts all matching confirmations before displaying the first 100. Recent confirmations win ties. Posts without a measurement appear last. Counts show the most recent public reading. Older posts may have had more time to collect reactions. A missing text excerpt means the current content could not be matched to the original delivery.

On `/billing`, open Client reports and select the workspace. Choose seven or thirty days. The period applies to confirmations. Counts show the latest available measurement for each confirmed post. Coverage gives the number measured, including zero. The display shows at most 30 drafts and 100 confirmed posts. The archive covers the selected workspace independently of this period and these display limits. Keep the downloaded archive private. It contains customer text and media.

The publication chart includes days with zero confirmations. Each interval is 24 hours ending at the next boundary shown in UTC. The last interval ends when the report runs. These are counts of posts confirmed by Postral. The visible engagement counters are latest observations for that set of posts. They do not measure how much engagement occurred during each day.

## Entry points inside the disposable stack

Use the workflow above to start the isolated qualification environment from a clean checkout. The lab owns the loopback addresses and is destroyed after testing. There is no public deployment. The marketing server uses port 4300, Next uses 4200, Nest uses 3000 and the worker health endpoint uses 3002. The site starts at `/en/` or `/ar/`. Choose pricing, register at `/auth` and activate through the lab inbox. Sign-in is at `/auth/login`. In Cloud preview, `/billing` opens the organization console with the trial, subscription, workspace, drafts, review decisions, schedule, publishing history, private image library and workspace invitations. The acquired calendar is at `/launches`. The operator needs a separate platform grant at `/admin/operations`. Studio at `/studio` is disabled without an approved local model.

### Review issuer files

Open **Subscription** in `/billing` and select **View details**. An owner with imported documents can download up to 50 recent original files. Check the date, amount and currency. If the browser cannot verify the PDF, refresh the subscription before trying again. The browser requires a secure context or loopback for digest verification. A trial or price quote alone never creates an invoice.

### Delete an eligible personal trial

Use the owner account section on `/billing`. Export what you need first. Enter the current local password and type `DELETE`. Closing removes the trial, memberships, drafts and private images. The browser returns to sign-in. A deleted user record, deleted organization record and a closure audit containing their internal IDs and time remain. Existing backups and downloaded archives are outside the database transaction. No social content is deleted from providers.

This path accepts an unshared local owner with one trial and no provider grants or payout links. Accounts with team invitation history, other memberships, a pending model request, scheduling history, linked credentials, unsupported legacy records or billing dependencies need separate handling. A rejected request leaves the account intact. If the connection drops after confirmation, check sign-in before attempting another action.

### Review a Studio proposal

The HTTP check first verifies that Studio is disabled without configuration. Inside the isolated namespace the supervisor then starts a test service on loopback port 11434 and enables the offline model protocol for Nest only. The fixture validates the campaign request and returns fixed text in the requested language. It cannot test inference quality. No model download is required.

For a three-part campaign, choose **Plan a campaign**. When the model returns three distinct paragraphs, switch to the campaign editor. Choose one destination and three increasing UTC times, edit the proposed texts and review all three before saving. If the result cannot be split safely, Studio still offers the single draft editor. Follow the review link and match the campaign reference and draft number. Approve each draft separately. A later edit requires a new decision. Approval alone never authorizes a public post.

In `/studio`, select an owner workspace, give consent for a request, edit the result, then choose the destination and proposed UTC time. Review the text before saving. The draft appears in the review queue on `/billing`. A saved proposal has no approval, schedule or permission to publish. If the save acknowledgement is lost, retry the same request. Clear the proposal before switching clients.

### Invite a contributor

Open **Manage invitations** under the organization account. Both people need activated Postral accounts. The recipient shares their invitation address privately. The owner chooses the workspace, enters the address and a private label, and sends the invitation. Refresh the recipient inbox to accept. Pending invitations reserve one seat for seven days. Revocation removes a pending invitation or ends accepted access. Contributors see the workspace’s brands without an organization role. They have no access to the owner’s drafts or billing. The Creator trial includes only the owner seat.

### Review a contribution

After acceptance, the workspace owner can open the assignment and share one private image from the workspace. Only the selected file and its name become available to that contributor. The contributor opens the assignment to inspect the image and submit text. The owner refreshes the assignment and approves or returns the exact text and image. Both parties verify the image bytes in the browser. Each invitation supports one submission and one final editorial decision. The immutable submission stays in the database after access is revoked. Editorial approval does not schedule or publish a post.

## Execution

1. The host installs locked pnpm dependencies with lifecycle scripts disabled, generates Prisma and renders SQL from the empty schema. It uses the runner PostgreSQL binaries, Ubuntu Redis packages and the [Temporal CLI 1.5.1 release](https://github.com/temporalio/cli/releases/tag/v1.5.1). The script checks the pinned SHA-256 digest. It extracts Redis without starting a host server.
2. [The storage test](../browser/storage.cjs) uses another temporary PostgreSQL cluster on loopback with a random password. It takes one logical backup before an isolated worker attempt and another after a synthetic receipt. Each restore must recover the media digest and permissions. The first must refuse reconsent and dispatch. The second must retain the receipt and metrics. No real provider transport is used.
3. [run.sh](run.sh) creates private Linux network and process namespaces. Only loopback is available. It drops privileges, clears the environment and invokes [check.py](check.py). The job rejects application environment files and occupied service ports. Namespace or isolation failure stops the run. Never substitute a shared database, namespace or service.
4. The runner checks English and Arabic marketing routes over HTTP, replays the pricing scenarios and exercises payment controls in a clean test environment. It then builds the actual Nest backend, Nest orchestrator and Next application with the retained build commands. It loads the Prisma SQL, [numbered Cloud migrations](../db/) in order and [catalog](../db/seed.py) into disposable PostgreSQL, checks Redis and starts Temporal in development mode. The retained stack uses `POSTRAL_CLOUD_PREVIEW=1` for the Cloud API and billing page. Social queues are excluded. No payment, AI, analytics or social credentials are provided.
5. A Nodemailer loopback SMTP sink collects mail in memory. A separate `sendSingleEmailWorkflow` must cross Temporal's main and priority queues and arrive in that inbox. Registration uses the application's synchronous activation email.
6. [journey.py](journey.py) requests the Next register, login, calendar and billing pages and checks the anonymous calendar redirect. It checks the trial route's CORS preflight from the Next origin. It registers two independent owners through Nest, requires login denial before verification, activates each once, checks activation replay denial and signs in again. It verifies the user and organization from each login cookie, distinguishes organization ownership from platform administration and checks that the authenticated tier quotes agree with the catalog with no checkout or automatic charge.
7. The first owner starts a Creator trial twice. The workspace ID must stay stable, the workspace count must remain one, and the other organization must have no trial or workspace. The fixture inserts only one disabled, tokenless Threads channel. Nest must save a mixed Arabic and English draft. The calendar and PostgreSQL must agree across a backend and database restart, with no adjacent-day or second-owner rows and no release receipt.

Failures in independent stages remain visible and fail the job. Diagnostics are restricted to check names, exit or HTTP status, code locations and error classes. Application logs, cookies, mail and database contents are never uploaded. The runner stops the processes, destroys the namespaces and removes the private temporary directory. A cancelled runner discards its ephemeral disk. The workflow allows 80 minutes including preparation, builds and teardown. It exercises the HTTP payment denial response, verifies the channel allowance before and after trial enrollment and requires the opt-in studio to be disabled without a configured model. The fixture database includes every numbered Cloud migration.

## Evidence boundary

The HTTP tests forward cookies directly. The [Chromium checks](../browser/journeys.cjs) use fresh browser contexts, real Next pages, Nest, local SMTP and PostgreSQL. They follow each English and Arabic website handoff at 375 and 1366 CSS pixels with the opposite browser language. The [controller](browser.py) provides the email link, two tokenless test channels on the same brand and a historical rejection fixture. It controls membership suspension, restart, temporary platform access and expiry. No public provider can receive the content. A second browser context registers and activates an independent account. Only in this disposable database, the supervisor changes the test plan from Creator to Professional and back. It checks seat refusal again after restart. No checkout occurs. The browser checks invitation, acceptance, replay, revocation, independent text revisions, a stale decision in another tab, two held schedules, image conversion failure and retry, and an audited lookup. A rejected archive fixture only tests support behavior. Only fixed progress fields are printed. Chrome and the temporary Playwright driver run in the same isolated namespace.

The [paired qualification](../../.github/workflows/paired.yml) is a separate job. Its disposable worker enables only the Threads provider queue in addition to the normal core queues. It requires an unprivileged PID 1 under loopback-only isolation and uses a recording fetch adapter with synthetic tokens. The browser and API use a separate controlled origin for consent and insights. The run checks the original and candidate independently. Never preload these adapters in a deployment. See the [comparison results](../../docs/commercial/rc2-results.md).

Only confirmed PASS lines apply. The held queue does not establish provider delivery. Public email, external authorization, real payment processing, long-running worker reliability and production deployment require separate evidence.

For a smaller development check with the pinned dependencies, generated Prisma client, Python 3, PostgreSQL and Bash, run `node commercial/browser/storage.cjs` as a non-root user from the checkout. Windows uses the Ubuntu WSL distribution and its loopback forwarding. The disposable cluster in shared memory has its own random password and never uses the application's database URL. For the public routes alone use `node commercial/browser/journeys.cjs --site` with Playwright and a local browser (Edge on Windows). These checks do not start Next, Nest or Temporal.
