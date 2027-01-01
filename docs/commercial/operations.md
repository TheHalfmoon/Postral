# Cloud operating procedure

**Release decision — hold.** Work orders CW02–CW11 use synthetic tenants in disposable environments. Production requires a separate decision. This procedure describes qualification and incident response. No public service, paid account, uptime history, production backup or staffed support coverage is implied.

## Local service monitoring

On a machine running the Cloud stack at its documented loopback ports, run `python3 -B commercial/stack/health.py`. Exit status 0 means every probe responded as expected within five seconds. Exit status 1 means at least one failed. Add `--interval 30` for one JSON line every 30 seconds after the previous sample finishes. Stop with Ctrl+C. The monitor records UTC time, a fixed service name, duration in milliseconds and status. It never prints response bodies or authentication details. Capture stdout in the operator's existing log system.

The checks cover the login page on 4200, the registration policy on 3000, worker namespace access on 3002, a PostgreSQL SSL negotiation response on 5432 and a Redis PING on 6379. A closed registration policy can be healthy. An authenticated Redis endpoint will report unexpected because this probe sends no credentials. Database negotiation alone cannot prove schema integrity, writable storage or query availability. A worker health response cannot prove delivery or the presence of a poller on each queue. Confirm those using a separate test job and its durable receipt. Do not rely on the retained monitor controller's static queue message.

On timeout, unavailability or an unexpected response, inspect the named service in the restricted operator console. Recheck after recovery. Do not replay an uncertain send. This utility provides local observations only and has no external paging, retention or failover service.

## Recovering post-publication actions

A confirmed main post can outlive a failed webhook, repost or reply. Check the receiver or the destination account against the original post ID and action time before considering a manual retry. Never republish the main post to repair a follow-up. Disable a pending global action or disable its channel to stop later lookups. This cannot recall a request already in flight. New V113 commands use one Temporal attempt per webhook or action, with explicit token rejection handled separately for provider actions. A negative threshold check may run again.

For Google Business Profile, verify the selected account, location and local post resource. A receipt does not prove public visibility. Reconnect for a failed authentication challenge. Check location access on permission denial. Missing performance days must stay unavailable in reports.

## Components and installation boundary

Use the [official repository](https://github.com/TheHalfmoon/Postral) at the exact reviewed revision. The [application workflow](../../.github/workflows/cloud.yml) is manually dispatched on public main with read-only repository permission and ephemeral Ubuntu workers. Follow [the stack check](../../commercial/stack/README.md) for tooling, entry points and isolated process startup. The retained Next, Nest, orchestration worker, Redis, Prisma/PostgreSQL and Temporal services remain the application. The [website](../../marketing/README.md) runs independently with an explicit HTTPS app origin for a future release. Keep all external service settings absent in the lab. Never publish an environment file or upload a database, rendered response, access log, email body or browser profile as a workflow artifact.

A fresh Cloud lab uses the pinned Prisma schema, then all numbered migrations in `commercial/db/` in ascending order and the output of `commercial/db/seed.py`, in order. Run `psql` with `ON_ERROR_STOP=1`. Set `POSTRAL_CLOUD_PREVIEW=1` on the server and frontend **only in that lab**. Never apply these triggers to Community or an existing customer database. They deliberately reject unapproved queue writes, including legacy direct scheduling. Switching the flag off does not remove triggers. A deployment upgrade needs a separate data migration, including ownership backfill, grant verification, disabled dispatch and a full rollback drill. Do not reuse a catalog version for changed terms.

The [database suite](../../commercial/db/test.sh) runs on Linux with local PostgreSQL binaries, generated Prisma client and matching cached Linux engines. Run `bash commercial/db/test.sh` from the repository root. It starts a private Unix socket cluster, tests two organizations, contention, expiry, controller queries, audit, local drafting and restart, then dumps the synthetic database and restores into a new database. Its [record](../../commercial/db/results.txt) covers the checked schema and data. Neither a second host nor an object store is involved.

## Enrollment and payments

Use the owner account to open Organization at `/billing`. The first workspace starts a single 14-day Creator trial without a card. The service requires the active organization, explicit action header, server-side owner role and exact organization selected by the form. A stale form returns conflict. A pre-existing payment or subscription record needs reconciliation before enrollment. Active, non-deleted channels consume slots even if refresh is needed. A disconnect must remain possible after expiry. The operator page at `/admin/operations` rechecks the platform grant in PostgreSQL and records each successful report access. An organization owner alone cannot open the report.

Only fixture events enter the internal SQL subscription projection. The [payment controls](../../commercial/payment/README.md) deliberately prohibit checkout, provider writes and callback activation. Verify jurisdiction, tax treatment, merchant approval, payouts, cancellation notices and invoice requirements with the legal operator. Use test-only merchant credentials supplied outside the repository, verified webhook signatures and registered product IDs for future sandbox qualification. Reconcile event identity, invoice amount, currency, interval, workspace owner and revocation. Do not grant an entitlement from a redirect, an unverified event or a manually entered price. Keep annual pricing and paid AI disabled until cost and refund terms are approved.

## Draft decisions

The Organization console shows up to 30 recent single text drafts on active channels bound to the current owner's workspaces. It excludes pending refresh, unsupported settings, media, related replies, recurring jobs and previous deliveries. Read the complete text, destination account, workspace, brand, platform and UTC time before confirming approval or returning it for editing. Decisions require both organization and workspace ownership. They do not enqueue a job. A stale revision, tenant switch or prior decision forces a reload. The owner can edit plain text created here. Editing advances the revision and requires a new decision. Saving to two destinations in one brand creates both drafts in one transaction. Each has a separate review, UTC hold and history. Repeating the unchanged request cannot add another pair. A mismatch or stale revision returns conflict. Review both destinations again after an edit. Preserve the original editor for other post types.

## Cloud delivery and support

A schedule is a hold. Only the separate [Mastodon worker](../../apps/orchestrator/src/cloud-delivery.ts) has a Cloud delivery path for an eligible single public text post. Legacy workflow dispatch is fenced in Cloud preview. Keep `POSTRAL_MASTODON_DELIVERY` unset, outbound networking closed and the social queues excluded throughout qualification. The isolated transport test enables the branch in a process with a synthetic credential and an in-memory transport. It makes no provider calls.

Actual publication requires separate authorization. The [feature check](../../libraries/helpers/src/commercial/delivery.ts) requires Cloud preview, `POSTRAL_MASTODON_DELIVERY=mastodon.social`, the pinned origin and no Mastodon exclusion. An override to another origin disables this worker. Both application and worker must agree. Existing credentials alone are insufficient. The OAuth exchange must bind the stored and usable credentials to the account with the granted `profile` and `write:statuses` scopes. A change to the stored token or identity invalidates that binding. Require a new authorization. A workspace owner must explicitly authorize the exact approved revision and public destination before its due time. The worker enforces the 500-character text limit, rechecks grants and account identity and records a durable claim before transport.

### Withdraw a schedule or prepare another draft

In the workspace calendar, choose **Cancel schedule** on a held post or a delivery you have authorized. Check the destination, text and UTC instant. **Keep schedule** dismisses the confirmation without a write. **Return to drafts** cancels one revision and requires a fresh review. Other destinations remain independent. If another operator has authorized delivery since you opened the page, refresh before deciding again. Once a worker claims the job, cancellation is unavailable. Never treat a timeout, restored job or missing receipt as proof that nothing was sent.

To reuse held text, leave the composer empty and choose **Copy to empty composer**. Select a new time, edit as needed and save. The copy has no approval or permission to publish. The original stays queued.

**إلغاء الجدولة** · اختر «إلغاء الجدولة» ثم «إعادة إلى المسودات» قبل بدء المعالجة. يتطلب المنشور مراجعة جديدة. لا يؤثر الإلغاء في الوجهات الأخرى. إذا تعذّر تأكيد الإلغاء فحدّث القائمة وتحقّق من حالة النشر قبل اتخاذ أي إجراء. لنسخ النص اختر «نسخ إلى محرر فارغ» وحدّد موعدًا جديدًا ثم احفظ المسودة.

### Worker behavior

Apply migrations [029](../../commercial/db/029.sql) and [030](../../commercial/db/030.sql) in order before starting the updated worker. It checks up to ten claims sequentially per pass, waits one second after a full pass and five after an idle or failed pass. One background metrics read can run at a time. It cannot block the next delivery poll. Before sending text, the worker checks the account identity, current grant, destination, active plan, content digest, claim and schedule again. It holds no database lock across an HTTP request. A grant change after this check can still race the outgoing request.

Mastodon HTTP 429 responses set a shared pause for later claims on that account. The triggering attempt is not automatically repeated. Review the post before authorizing another attempt. Jobs more than 15 minutes late return to drafts even under a long pause. The batch size is a processing limit, not a throughput guarantee.

- **Held or authorized**. Review the destination, UTC instant and current revision. Known-unsent blocks, including lateness over 15 minutes, and definitive rejections return to a draft. Their content-free historical records survive subsequent edits. Correct the cause and obtain a fresh approval and consent. A block or rejection alone cannot identify a specific provider error.
- **Sending or missing receipt**. A claim is evidence of an attempt. A worker lost after claiming can leave the state uncertain after ten minutes. Reconcile with the provider before any further action. The dispatcher never automatically repeats an uncertain write.
- **Review after restore**. A backup can predate a successful send. A different PostgreSQL system identifier, database OID or WAL timeline fences pending consent. Verify the service role can read the control metadata before startup. Physical copies that retain all three values require a separate deployment fence. Keep restored environments offline, retire original worker access and reconcile every outstanding attempt before enabling any egress.
- **Confirmed**. Only a validated account-bound response permits a release ID. Public metric reads are separate. Keep missing counts absent and preserve genuine zeros. Do not infer a receipt from a metric.

The owner can give support a failed attempt reference from **Publishing history** in `/billing`. An authorized platform operator can inspect it in `/admin/operations`. The audit records the actor and reference. The response includes the failure state, times and a retry prohibition. Customer content, tokens and account identifiers are excluded. The operator cannot retry the post here. The operations page distinguishes records in the Post error state from the queue and archived delivery outcomes. Impersonation is refused on Cloud account, delivery, media, subscription and Studio routes.

### Record a publication incident

In `/admin/operations`, inspect the failed publication reference supplied through the approved support channel. Confirm the observed state, then choose **Record or retrieve incident**. Save the returned incident reference in the restricted case. An existing record returns its original reference. A revoked operator must stop and hand the publication reference to an authorized operator for fresh inspection.

The record links a publication attempt, organization, operator, failure classification and opening time. It contains no message body or provider credentials. Reads and creation are audited. Creation does not notify the provider, contact the customer, settle an uncertain delivery, or authorize another attempt. Escalate a missing acknowledgement for receipt reconciliation. Follow the incident procedure below for containment and communications.

### Keep the owner informed

Apply [migration 028](../../commercial/db/028.sql) after 027 before upgrading the API. Previous cases start open. Use **Start review** after accepting responsibility. The owner can refresh **Publishing history** to see the support status beside the delivery result for the last 30 attempts. This is an in-product update. A separate private channel is required for any direct notice or for attempts outside that window.

For a blocked or rejected attempt, verify the reason and agree on next steps with the owner through the approved channel before choosing **Close support case**. That action records a disposition and leaves the failed result in place. It cannot establish that a customer acknowledged a notice. Never infer successful delivery from a closed case. For uncertain or restored attempts, escalate for reconciliation. The application refuses closure for those states. If two operators act at once, refresh and inspect the latest case before deciding what remains to be done. Every successful transition is audited once.

**متابعة حالة الدعم** · افتح سجل النشر في صفحة المؤسسة وحدّثه لمتابعة آخر 30 محاولة. عند بدء المراجعة تظهر حالة الدعم بجانب نتيجة النشر. إغلاق حالة الدعم لا يعني نجاح النشر ولا يؤدي إلى إعادة المحاولة. إذا كانت النتيجة غير مؤكدة، انتظر التحقق من المنصة قبل اتخاذ أي إجراء. شارك مرجع المحاولة ووقتها فقط عبر قناة الدعم الخاصة. لا ترسل كلمة المرور أو رموز الدخول أو محتوى المنشور.

## AI and reporting

`/studio` accepts an explicit selection from a workspace owner. Without a model it supports manual editing. For isolated inference tests, provision a dedicated Ollama daemon in the backend network namespace, with verified local model rights, outbound network denied, remote inference disabled and prompt logging off. The only endpoint used by the new route is `127.0.0.1:11434/api/chat`. The server requires both `POSTRAL_STUDIO_OFFLINE=1` and a pre-provisioned `POSTRAL_STUDIO_MODEL`. These settings alone cannot guarantee process isolation. Do not enable them on a shared or unreviewed inference host. There is no client-supplied URL, auto-install or agent tool execution.

Consent covers the text, requested task, language, voice and target platform for one request. The draft is returned for manual review. The new database table retains the organization, workspace, actor, request ID and attempt times only. Each eligible plan has an experimental limit of five attempts per UTC day across the organization. Failure, timeout and crash consume a slot. Do not replay a request with a new ID without another explicit decision. Testing used synthetic model responses. Existing external agents, generation and video services remain outside this assurance. A live service requires separate consent, retention controls and quotas for each.

The original analytics view offers a [channel report](../../commercial/analytics/README.md). Keep exports and printed PDFs private. Missing provider observations must remain unavailable. A trend needs a comparable prior interval and a known denominator.

## Publishing and incident response

1. The on-call application operator checks queue age, failures, recent release changes and service health. Use aggregate counts first. Route customer support to a private channel, verify the organization and role, and request an opaque reference and timestamp. Do not request private content, passwords, tokens or full request logs in a public issue.
2. For suspected cross-tenant access, duplicate delivery or payment disagreement, stop the affected intake and workers immediately. Preserve minimal restricted evidence, identify the accountable operator and affected interval, revoke the affected grants through the authorized service and involve the privacy or payments owner. Record decisions and approvals in an access-controlled incident log.
3. Reconcile each uncertain publication with the remote account and provider receipt. Include integration, revision, scheduled occurrence, thread part and approval in that reconciliation. Block automated retries on unknown outcomes. Keep restored pending jobs fenced. Do not use a successful local callback, a worker restart or an empty report as proof of remote acceptance.
4. Reconcile payment state independently before restoring admission. A second reviewer verifies tenant boundaries, queue state, ledger and notification obligations before canary traffic. Record impact, customer communications, recovery time and follow-up tests. No operator is authorized to send social content through this procedure.

## Recovery and service objectives

Target 99.9% monthly availability of authenticated reads, measured by successful requests over eligible requests and independent synthetic probes. Target 99% of eligible scheduled jobs beginning within two minutes, measuring queue lag separately from provider response time. Alert after five minutes of worker heartbeat loss, any duplicate receipt, cross-tenant event or unresolved entitlement conflict. Hold work over fifteen minutes late for review. These are proposed targets. No always-on host or production measurements exist.

Before opening enrollment, establish encrypted off-host PostgreSQL base backups and continuous WAL archiving, versioned object storage and controlled deletion. Proposed recovery point is 15 minutes and service recovery target four hours. Rehearse on an empty isolated host monthly and before migrations. Restore to a chosen timestamp, compare inventory, verify media digests, replay deletion records, validate tenant access, then check Redis and Temporal state against the durable ledger. Keep provider egress off until unsettled jobs are reconciled. Do not roll an old binary onto incompatible triggers. Recover the last tested application and matching database together or deploy a verified forward correction. Test restoration after loss of the primary host and measure the outage before claiming the targets.

For deletion or export requests verify identity, workspace scope, linked media, billing retention exceptions and outstanding jobs. Require a private, time-limited export and an access revocation record. Verify object deletion and backup expiry separately. Automated cross-store deletion, export and support staffing still require qualification.

## Operator usage report

A platform operator opens `/admin/operations`. Each successful report read records one platform inspection. Revoke the platform grant to deny the next read. Organization ownership alone grants no platform access.

| Counter | What to investigate |
| --- | --- |
| Workspace images and bytes | Retained WebP payloads in the Cloud database. Compare growth with database size, available backup space and retention policy. Database indexes, shared media, WAL and replicas are outside this total. |
| Studio requests | Reservations during the preceding 24 hours. Completed and failed counts describe that same cohort. A gap means work has no recorded outcome. Investigate stuck attempts before resubmitting. These counts do not measure tokens or cost. |
| Enabled channels | Active integration rows across organizations, excluding deleted and disabled rows. A reconnect flag on an enabled row identifies an access problem. It does not prove a provider outage. |

The report contains counts only. Do not attach customer text, keys or media to a support request. Use the [private incident procedure](support.md) for a specific failed attempt.

### قراءة مؤشرات الاستخدام

يفتح مشغّل المنصة صفحة `/admin/operations`. يسجّل النظام كل قراءة ناجحة، ويمنع الوصول بعد سحب الصلاحية. لا تمنح ملكية مساحة العمل صلاحية مراقبة المنصة. يعرض التقرير حجم صور مساحات العمل المحتفظ بها بالبايت، وطلبات الاستوديو خلال آخر ٢٤ ساعة، والقنوات المفعّلة التي تحتاج إلى إعادة الربط. لا تشمل الأرقام نفقات النماذج أو حجم النسخ الاحتياطية. راجع الطلبات غير المكتملة قبل إعادة إرسالها، ولا تشارك محتوى العميل أو مفاتيح الدخول.
