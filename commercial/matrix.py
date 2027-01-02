"""Regenerate the additive commercial scope. Run from a full Postral checkout."""
from pathlib import Path as P
from hashlib import sha256
import json, sys, re

base=P('docs/commercial')
def read(path):
    return json.loads(P(path).read_bytes())
def write(name,data):
    dest=base/name
    encoded=(json.dumps(data,ensure_ascii=False,indent=2)+'\n').encode()
    if '--check' in sys.argv:
        assert dest.read_bytes()==encoded, dest
    else: dest.write_bytes(encoded)
old=read('docs/master-plan-v1/register.json')
assert len(old['requirements'])==455 and len(old['parity'])==68
scope=read(base/'scope.json')
paired_support=read('evidence/P05/paired.json')['supporting']
up=read(base/'upstream.json')
docs=read(base/'public-index.json')['pages']
assert len(docs)==len(set(x['path'] for x in docs))==176
providers=read('docs/master-plan-v1/providers.json')['providers']
assert len(providers)==36 and sum(p['registered'] for p in providers)==35
snapshot={r[0] for r in read('docs/master-plan-v1/tree.json')}
site='https://postiz.com/'
manual='https://docs.postiz.com/'
origin='https://github.com/gitroomhq/postiz-app/tree/'+up['base']+'/'
nest='libraries/nestjs-libraries/src/'
db=nest+'database/prisma/'
ui='apps/frontend/src/components/'
routes='apps/backend/src/api/routes/'
v1='apps/backend/src/public-api/routes/v1/public.integrations.controller.ts'
pub='docs/commercial/market.md'
ops=['connect','authorize','select','renew','disconnect','text','image','video','carousel','thread','schedule','analytics','errors','limits','reconcile']
source_docs={x['path'].split('/')[-1][:-3]:manual+x['path'] for x in docs if x['path'].startswith('self-host/providers/')}
documentation_alias={'x':'x-twitter','gmb':'google-my-business','wrapcast':'farcaster',
                     'mastodon-custom':'mastodon','instagram-standalone':'instagram','tiktok-business':'tiktok'}
def docs_slug(key):return documentation_alias.get(key,key)
priorities='linkedin linkedin-page facebook instagram threads x tiktok youtube pinterest reddit bluesky mastodon discord telegram gmb wordpress medium hashnode devto'.split()
targets={
    'linkedin':'Confirm the member author URN and record the Rest.li post identifier.',
    'linkedin-page':'Select a managed organization, confirm its author URN and keep page insights separate from personal posts.',
    'facebook':'Select the authorized Page and verify that the returned object belongs to that Page.',
    'instagram':'Resolve the professional account, wait for media processing and confirm the published media ID.',
    'threads':'Create a container, track readiness and use its published ID for the permalink and insights.',
    'x':'Validate weighted text length, media identifiers and the parent post of each reply.',
    'tiktok':'Check creator privacy options, authorize the upload and poll its final publishing status.',
    'youtube':'Validate the upload, respect the selected visibility and distinguish processing from a playable video.',
    'pinterest':'Bind the selected board to the authorized account and retain the returned pin identifier.',
    'reddit':'Check community submission rules and record the returned post and permalink.',
    'bluesky':'Verify actor identity, record URI and CID. Compare reply root and parent after recovery.',
    'mastodon':'Resolve the instance, wait for attachments, use a stable request key and record the status ID.',
    'discord':'Verify the selected channel and bot permissions, then retain the channel and message identifiers.',
    'telegram':'Distinguish public and private chat receipts and verify ordering for grouped media.',
    'gmb':'Select an authorized location and confirm the business update belongs to the same location.',
    'wordpress':'Bind the selected site, author and publication state to the returned article.',
    'medium':'Check the author or publication destination and permitted publishing status.',
    'hashnode':'Verify the publication identifier, article slug, cover and returned canonical URL.',
    'devto':'Confirm article visibility, tags, canonical link and the resulting article identifier.',
}
assert set(targets)==set(priorities)
adapters={p['id']:p for p in providers}
# Destination prerequisites derived from each retained connection path.
# A declared field or scope is not evidence of current vendor eligibility.
prerequisites={
    'bluesky':'Dedicated test handle, permitted PDS service and app password. Confirm actor DID and AppView visibility.',
    'devto':'Authorized test author API key and rights to the selected organization if publishing there.',
    'discord':'Registered OAuth application and bot installed in a test server with access to the selected channel and attachment permissions.',
    'dribbble':'Approved OAuth upload client and test designer with shot upload rights. Verify the credentials used on the authorization and exchange paths agree.',
    'facebook':'Registered Meta app, authorized Page manager and selected Page token. Verify Page discovery, post management, engagement and insights permissions separately.',
    'gmb':'Enabled Business Profile API project, OAuth client and a managed test location eligible for local posts.',
    'hashnode':'Authorized test author API key and writable publication ID. Check cover image reachability.',
    'instagram':'Meta app with Instagram publishing access, a professional account linked to an authorized Page and externally retrievable test media.',
    'instagram-standalone':'Instagram login app, eligible professional account, business publishing grant and retrievable test media.',
    'kick':'Registered application and a permitted broadcaster or chat identity on a controlled channel.',
    'lemmy':'Approved instance, dedicated account and a test community accepting the requested submission type.',
    'linkedin':'Registered OAuth app, test member and member post grant. Confirm member identity and separate analytics access.',
    'linkedin-page':'Registered OAuth app with organization posting entitlement and a test Page administrator. Verify the managed organization URN and statistics grant.',
    'listmonk':'Authorized test server, scoped user and isolated list. Block mail transport during qualification.',
    'mastodon':'Authorized test account on mastodon.social and a registered app granting profile and write:statuses. Obtain separate publication approval.',
    'mastodon-custom':'Adapter is unregistered. Review instance origin and egress controls before registration. Requires its own app and instance test user.',
    'medium':'Existing authorized integration token and author or publication rights. Verify current token availability before relying on this path.',
    'mewe':'Authorized application, confirmed API host and test identity permitted to post at the chosen destination.',
    'moltbook':'Authorized agent API key, confirmed claim status and access to the chosen community.',
    'nostr':'Disposable test signer and an isolated authorized relay. Do not import a personal signing key.',
    'pinterest':'OAuth app with board and pin grants, controlled writable board and authorized media.',
    'reddit':'Registered OAuth client, dedicated account with submit access and a permitted test community. Verify flair rules.',
    'skool':'Compatible browser extension, signed-in test member and a controlled community with posting rights.',
    'slack':'Registered OAuth app installed on a test workspace with channel discovery and chat grants. Confirm bot membership.',
    'telegram':'Authorized bot and a dedicated chat or channel accepting bot messages. Confirm channel administrator and media permissions.',
    'threads':'Registered Threads app, test profile and content publishing grant. Insights access and test media reachability require separate checks.',
    'tiktok':'Approved Content Posting API client, creator grant, current privacy options and upload rights. Check test visibility restrictions.',
    'tiktok-business':'Separate business API application, eligible business identity and approved posting and reporting access.',
    'tumblr':'Registered OAuth client and a test blog writable by the selected identity.',
    'twitch':'Registered application and test chat identity authorized for the selected broadcaster and requested moderation action.',
    'vk':'Registered VK ID application, authorized test wall and granted wall posting permissions.',
    'whop':'Registered app and authorized test experience with writable forum access.',
    'wordpress':'Dedicated test site with REST enabled and an application password for a scoped author. Confirm media and post permissions.',
    'wrapcast':'Approved Farcaster test identity, configured Neynar app and authorized signer. Leave paid sponsorship disabled.',
    'x':'Registered developer app and test user with write access for the selected OAuth version. Check media, analytics and no-cost API availability independently.',
    'youtube':'Google OAuth project with Data API enabled, owned test channel and upload scope. Confirm processing quota and separate Analytics API access.',
}
assert set(prerequisites)==set(adapters)

provider_test='commercial/providers/evidence.json'
tested=read(provider_test)
isolated={
    'dribbble':'authorize renew image errors reconcile',
    'facebook':'text image video carousel errors limits analytics reconcile',
    'threads':'text carousel errors analytics reconcile',
    'instagram':'image video carousel errors analytics reconcile',
    'reddit':'text errors analytics limits reconcile',
    'x':'text image video thread errors analytics limits reconcile',
    'youtube':'video errors analytics limits reconcile',
    'tiktok':'renew image video errors analytics limits reconcile',
    'pinterest':'image video errors analytics limits reconcile',
    'discord':'select text image video thread errors limits',
    'slack':'select text thread errors limits',
    'devto':'text analytics errors',
    'gmb':'select text image errors limits analytics',
    'linkedin':'text errors',
    'linkedin-page':'text select errors analytics',
    'mastodon':'text errors analytics',
    'bluesky':'text thread errors analytics reconcile',
    'telegram':'text image video carousel errors',
}
assert tested['scenarioCount']==sum(len(x['checks']) for x in tested['providers'].values())==439
assert set(isolated)==set(tested['providers'])
provider_rows=[]
for p in providers:
    ident=p['id']
    body=P(p['file']).read_text('utf8')
    methods={k:bool(re.search(r'\b'+k+r'\s*\(',body)) for k in ['post','refreshToken','authenticate','postAnalytics','analytics','postPending','checkValidity','handleErrors']}
    rows=[]
    for n,op in enumerate(ops):
        key=['authenticate','authenticate',None,'refreshToken',None,'post','checkValidity','checkValidity',None,None,None,'analytics','handleErrors','checkValidity',None][n]
        available=bool(key and (methods[key] or op=='analytics' and methods['postAnalytics']))
        proof=[]
        if ident=='mastodon' and op in ['text','analytics','errors','limits']:proof=['evidence/P17/provider-delivery.json']
        if ident=='youtube' and op=='video':proof=['evidence/P05/parity.json']
        contract=op in isolated.get(ident,'').split()
        if contract: proof.append(provider_test)
        worker=ident=='mastodon' and op in ('authorize','text','schedule','analytics','errors','limits','reconcile')
        if worker:
            proof+=['commercial/db/delivery-test.cjs','commercial/db/worker-test.cjs','docs/commercial/verification.md']
        rows.append(dict(id=f'CHANNEL-{ident}-{op}',operation=op,
            implementation='REGISTERED_SOURCE_CANDIDATE' if available and p['registered'] else 'NEEDS_REVIEW',
            offline=proof,offlineScope=('Cloud text path, synthetic grants, in-memory HTTP, real PostgreSQL and isolated restart. OAuth exchange and provider receipts remain unverified.' if worker
                else 'Isolated adapter methods with in-memory responses. See scenario list under providers.'+ident if contract
                else 'Standalone TypeScript adapter, local transport only. Acquired Nest path unqualified.' if proof and ident=='mastodon'
                else 'TypeScript filename validator only. No media transfer.' if proof else 'No operation-level proof recorded.'),
            sandbox='NOT_RUN',live='NOT_RUN',external=prerequisites[ident],
            acceptance=f'Run {op} on {ident} with an authorized test account, then deny a revoked account. Compare receipt, stored state and errors with the acquired adapter.'))
    provider_rows.append(dict(id=ident,registered=p['registered'],file=p['file'],methodHints=methods,
      reference=source_docs.get(docs_slug(ident),origin+p['file']),configuration='docs/master-plan-v1/providers.json#'+ident,
      prerequisites=prerequisites[ident],connection=p['authentication']['entry']['value'],
      fields=[f['value'] for f in p['authentication']['fields']],
      fees=p['paidApiRequirements'],approval=p['approvalRequirements'],operations=rows))
write('channels.json',dict(scope='Source hints only. Offline evidence may cover a validator or standalone adapter. It never credits the full operation. Fees and approvals require current provider checks.',channels=provider_rows))
# Each category points at an integration seam, never automatic proof of implementation.
groups={
1:(1,'general/introduction', ['README.md'],'Inspect a fresh checkout and reconcile licenses with the deployed source.'),
4:(1,'general/introduction',['package.json'],'Compare the pinned tag and current implementation with dated evidence.'),
5:(9,'self-host/architecture',['docker-compose.yaml'],'Pair and revoke a synthetic client, then prove there is only one job owner.'),
6:(2,'general/quickstart',['apps/backend/src/main.ts','apps/frontend/src/app'],'Boot the full stack, persist a customer session and compare after a worker restart.'),
7:(5,'',[],'Load the English and Arabic route on desktop and mobile, follow navigation and reject a missing destination.'),
8:(3,'general/settings/team',[routes+'users.controller.ts',db+'organizations'],'Repeat as owner, disabled member and outsider. Check persisted effects, audit and revocation.'),
9:(4,'cloud/subscription',[routes+'billing.controller.ts',nest+'services/payment'],'Apply valid, duplicate and out-of-order events. Compare entitlement history against a sandbox statement.'),
10:(4,'cloud/limits',[db+'subscriptions/pricing.ts'],'Exhaust a limit concurrently, change plan and verify the authoritative decision after restart.'),
11:(10,'cloud/plans',[],'Recalculate at all five scales. Compare normal demand, heavy use and trial exposure to measured unit prices.'),
12:(7,'general/channels/connect',[nest+'integrations/integration.manager.ts'],'Run connection through receipt and metrics with one approved account and one revoked account. Check disconnection.'),
13:(6,'general/composer/overview',[ui+'new-launch',db+'posts'],'Persist a multilingual two-channel draft, change a revision and verify calendar and history after restart.'),
14:(6,'general/composer/media',[ui+'media',db+'media'],'Decode the processed result, check quota and ownership, then retry a failed conversion without a duplicate.'),
15:(8,'general/agents',[ui+'agents',nest+'chat'],'Require transfer consent, meter a request once and retain the prior draft on failure. Never auto-publish.'),
16:(8,'general/analytics',[ui+'analytics',routes+'analytics.controller.ts'],'Compare totals for a fixed period with provider records, true zero, missing metrics and expired access.'),
17:(3,'general/channels/customers',[db+'organizations',db+'schema.prisma'],'Use two clients in one organization. Revoke one member and prove the other client is unaffected.'),
18:(5,'general/support',[routes+'admin.controller.ts',ui+'admin'],'Deny ordinary users. Verify a scoped operator action leaves a durable record without disclosing customer content.'),
19:(10,'self-host/architecture',['docker-compose.yaml','apps/orchestrator/src'],'Fail a service during a job. Recover on another host with the browser closed and reconcile effects.'),
20:(9,'self-host/architecture',[],'Compare the same request and recovery on original and native implementations before cutover.'),
21:(10,'self-host/installation/development',['package.json'],'Verify a fresh hosted run, immutable artifact identity, expiry and clean recovery.'),
}
deps={1:[],2:[1],3:[2],4:[1],5:[1,3,4],6:[3],7:[3,4,6],8:[4,7],9:[2,6],10:[1],11:list(range(2,11))}
def order(n):return 'CW'+str(n).zfill(2)
def row(key,label,category,link=None,paths=None,work=None,reference=None):
    n,page,sources,test=groups[category]
    n=work or n
    sources=sources if paths is None else paths
    assert all(any(path==f or f.startswith(path+'/') for f in snapshot) for path in sources),sources
    status='OPEN'
    gap='Complete end-to-end verification and close differences for '+label+'.'
    evidence=[]
    implementation='Acquired source candidate. Integrated behavior unverified.' if sources else 'Additional Postral requirement. No acquired implementation assumed.'
    if key.startswith('CP-'):
        if category in (1,4,21):
            implementation='Reviewed acquisition, existing checks and hosted workflow.'
            evidence=[pub,'docs/commercial/review.md'];status='PARTIAL'
        if category==7:
            implementation='Bilingual website source in marketing/.'
            evidence=['marketing/test.mjs','marketing/QA.md'];status='PARTIAL'
            gap='Verify deployment, destinations, accessibility and review content before launch.'
        if category==11:
            evidence=['commercial/economics/scenarios.json'];status='PARTIAL'
            implementation='Five-scale synthetic cost model.'
            gap='Validate assumptions against quotes and operating measurements.'
        if category==10:
            implementation='Versioned experimental limits. Enforcement varies by resource.'
            evidence=['libraries/helpers/src/commercial/catalog.json'];status='PARTIAL'
        if category==9 and not '-X' in key and key[-2:] in ('01','03','04','05','06','07','08','09','10','11','12','20','21','22'):
            status='PARTIAL';evidence=['commercial/db/results.txt']
            implementation='Offline PostgreSQL projection with internal synthetic events.'
        if key in ('CP-09-X01','CP-09-X02','CP-09-X03'):
            evidence=[pub,'commercial/payment/evidence.json'];status='PARTIAL'
            implementation='Provider boundary closed. No approved merchant mapping.'
        if key in ('CP-08-11','CP-08-14','CP-08-17','CP-17-03','CP-17-05','CP-17-06','CP-17-10','CP-17-11'):
            status='PARTIAL'
            implementation='PostgreSQL workspace creation, membership checks, owner review of a specific draft and audit trail. Full client isolation and dispatch approval remain open.'
            evidence=['commercial/db/001.sql','commercial/db/results.txt',routes+'commercial.routes.ts']
        if key=='CP-17-06':
            implementation='Owner console approves or returns the observed single text revision, bound to organization, workspace, brand and channel. Multi-step delegation, attachments and dispatch are open.'
            evidence+=['commercial/db/003.sql','commercial/db/review-test.cjs','commercial/reviews/test.cjs']
        if key in ('CP-18-03','CP-18-04','CP-18-10','CP-18-11','CP-18-15'):
            status='PARTIAL'
            implementation='Audited operator counts for trials, expiry, grace and publishing backlog. Read-only, no customer content.'
            evidence=[routes+'commercial.routes.ts',ui+'commercial/console.tsx','commercial/db/results.txt']
        proof='docs/commercial/verification.md'
        hosted=['commercial/stack/check.py','commercial/stack/journey.py','commercial/browser/journeys.cjs',proof]
        if key in ('CP-06-01','CP-06-02','CP-06-03','CP-06-05','CP-06-06','CP-06-07'):
            status='VERIFIED'
            implementation='The retained production builds, PostgreSQL, Temporal, local mail and both customer sessions passed the worker restart check at d8025392.'
            evidence=hosted
            gap='Registered startup and restart behavior passed. Live services, longevity and release rights are separate gates.'
        if category==7:
            status='VERIFIED'
            evidence+=['marketing/site.mjs',proof]
            implementation='Hosted job 163661118661 at cec89bfa verified this public route in both languages at both widths, keyboard navigation, a missing route and automated accessibility rules.'
            gap='Route only. The capabilities described on the page, external destinations, notices and production approval remain separate.'
        if key in ('CP-06-04','CP-08-01','CP-08-02','CP-08-03','CP-08-06','CP-08-10','CP-08-11'):
            status='PARTIAL'
            implementation='Account, activation, login, session, trial and workspace flow passed with real browser cookies and local mail. Cloud uses its own activation page.'
            evidence=hosted+[ui+'commercial/access.tsx']
            gap='Check disabled membership, outsider cases and revocation across all entry points. Original onboarding still needs its own comparison.'
        if key in ('CP-06-08','CP-13-01','CP-13-03','CP-13-09','CP-13-15','CP-13-22','CP-13-23'):
            status='PARTIAL'
            implementation='One bilingual text draft, scoped approval, exact UTC hold and calendar recovery after restart.'
            gap='Compare an edited two-channel revision and complete history with the acquired app.'
            evidence=hosted+['commercial/db/schedule-test.cjs',ui+'commercial/planner.tsx']
        if key in ('CP-08-X03','CP-14-01','CP-14-02','CP-14-06','CP-14-12','CP-14-16'):
            status='PARTIAL'
            implementation='Workspace owner upload, normalization to WebP, quota and duplicate protection with authenticated byte recovery.'
            gap='Qualify retries following a decoder failure, all supported formats and deletion.'
            evidence=hosted+['commercial/db/media-test.cjs',routes+'commercial-media.routes.ts']
        if key in ('CP-09-02','CP-09-19','CP-09-20','CP-09-21','CP-09-22','CP-08-17'):
            status='PARTIAL'
            implementation='The owner sees catalog quotes, period, usage and redacted event history. A reconciliation check detects missing or inconsistent ledger entries.'
            gap='Compare real sandbox statements and authorized lifecycle changes. Payments are disabled.'
            evidence=hosted+['commercial/db/007.sql','commercial/db/reconciliation.sql',ui+'commercial/subscription.tsx']
        if key in ('CP-09-13','CP-09-14','CP-09-19','CP-09-21','CP-09-22','CP-09-02'):
            status='PARTIAL'
            implementation='Owner downloads original issuer files with amount, currency and digest checks. Internal comparison covers the full event sequence, contract and stored documents. Annual renewal uses a temporary test catalog.'
            evidence=hosted+['commercial/db/007.sql','commercial/db/022.sql','commercial/db/023.sql',
                'commercial/db/annual.sql','commercial/db/documents-test.cjs','commercial/db/results.txt',
                routes+'commercial-billing.routes.ts',ui+'commercial/subscription.tsx','commercial/stack/browser.py']
            gap='No approved merchant, authenticated sandbox statement or external issuer file. Public annual prices remain unset and payments are disabled.'
        if key in ('CP-15-01','CP-15-02','CP-15-03','CP-15-04','CP-15-05','CP-15-06','CP-15-07','CP-15-09','CP-15-10','CP-15-X01','CP-15-X02'):
            status='PARTIAL'
            implementation='Local model task and voice inputs with per-attempt consent, owner authorization and a UTC daily meter. No inference quality or paid service approval.'
            evidence=[routes+'studio.routes.ts','commercial/studio/test.cjs','commercial/db/results.txt']
        if key in ('CP-16-14','CP-16-15','CP-16-X01'):
            status='PARTIAL'
            implementation='Channel data export and printable report from the existing analytics response. Numeric zero and missing values kept distinct.'
            evidence=['commercial/analytics/README.md','commercial/analytics/report.test.mjs']
        if key in ('CP-19-06','CP-19-07','CP-19-15','CP-19-16'):
            status='PARTIAL'
            implementation='Dedicated Cloud schema, tenant fixtures and a 101-table logical restore on the disposable host. Media and cross-host recovery unqualified.'
            evidence=['commercial/db/restore.sh','commercial/db/results.txt']
        if key in ('CP-19-09','CP-19-10','CP-19-11'):
            status='PARTIAL'
            evidence=['commercial/stack/health.py','commercial/stack/health_test.py','commercial/stack/check.py','docs/commercial/operations.md']
            implementation='Loopback probes with bounded status codes, timing and JSON lines. Tests cover partial outages, privacy and recovery. No cross-host failover or production monitoring claim.'
        if key=='CP-19-X02':
            status='PARTIAL';evidence=['docs/commercial/operations.md']
            implementation='Proposed service objectives and rollback procedure. No production measurements.'
        if category==12:
            index=int(key[-2:])-1
            if index<len(priorities):
                ident=priorities[index]
                sources=[adapters[ident]['file']]
                link=source_docs.get(docs_slug(ident),origin+sources[0])
                reference=targets[ident]
                test=reference+' '+test
            evidence=['docs/commercial/channels.json']
            implementation='See the per-operation channel inventory. No provider is qualified.'
            if (index<len(priorities) and ident in isolated) or (20<=index<35 and any(ops[index-20] in value.split() for value in isolated.values())):
                status='PARTIAL'
                evidence.append(provider_test)
                implementation='Selected offline provider methods and synthetic response checks. See channel inventory for the exact scope.'
        if key in ('CP-08-12','CP-08-13','CP-08-14','CP-10-02'):
            status='VERIFIED'
            implementation='Workspace owners reserve an available seat and can withdraw pending or accepted invitations. A contributor signs in separately, sees only the selected image and cannot approve. Disabled and unrelated accounts fail. The audit survives restart.'
            evidence=hosted+[routes+'commercial.routes.ts',ui+'commercial/team.tsx','commercial/db/015.sql','commercial/db/016.sql','commercial/db/team-test.cjs','commercial/db/contribution-test.cjs','commercial/stack/browser.py']
            gap='In-app workspace roles for existing accounts. No mail delivery or organization-level role grant.'
        if key in ('CP-17-02','CP-17-03','CP-17-04','CP-17-05','CP-17-06','CP-17-09','CP-17-11'):
            status='PARTIAL' if key in ('CP-17-06','CP-17-09') else 'VERIFIED'
            implementation='Two activated contributors in separate client workspaces under one organization. Rejected assignment across workspaces, private previews, immutable submissions and ordered actor records. Removing one contributor left the other client able to finish review with its owner.'
            evidence=['commercial/db/clients-test.cjs','commercial/browser/storage.cjs',routes+'commercial.routes.ts',routes+'commercial-media.routes.ts',proof]
            gap='Seeded Agency plan and second workspace. One brand per workspace. No customer-side approval, shared-space media isolation or self-service provisioning credit.'
        if key in ('CP-10-01','CP-10-10'):
            status='VERIFIED'
            implementation=('Two writers contended for channel five. Reconnection failed at the cap after restart. Subscription changes applied limits of 15, 100 and five.' if key=='CP-10-01' else
                'Two approved posts contended for slot 300. After plan changes and PostgreSQL restart the second remained denied until another post left the queue.')
            evidence=hosted+['commercial/db/test.sh','commercial/db/queue-race.sql','commercial/db/events.sql',
                'commercial/db/001.sql','commercial/db/025.sql','commercial/db/delivery-test.cjs','commercial/db/results.txt']
            gap='Cloud admission and reviewed Mastodon worker limits only. Live account qualification and unrelated metering remain separate.'
        if key=='CP-10-02':
            implementation='An ordinary organization join waited for the final invitation to commit and then failed at capacity. After downgrade and database restart, reactivation failed and withdrawing the reservation released one seat.'
            evidence=['commercial/db/017.sql','commercial/db/015.sql','commercial/db/test.sh','commercial/db/results.txt','commercial/db/team-test.cjs',proof]
            gap='Admission for enrolled tenants at the application default isolation. Existing memberships at enrollment or plan downgrade are preserved.'
        if key=='CP-08-11':
            status='VERIFIED'
            implementation='The owner creates one workspace. A suspended session and a different tenant cannot enroll it again. The original workspace and one audit entry survive.'
            evidence=hosted+['commercial/stack/browser.py','commercial/db/console-test.cjs']
            gap='Verified for initial enrollment only. Additional clients and delegated workspace management remain separate.'
        if key in ('CP-13-01','CP-13-02','CP-13-03','CP-13-08','CP-13-09','CP-13-15','CP-13-22','CP-13-23','CP-13-26'):
            status='VERIFIED'
            implementation='Two-channel multilingual text, separate edits, stale decision rejection and independent approvals. The calendar, exact held revisions, dates and decision history survived restart at 2d48c5c0.'
            evidence=hosted+['commercial/db/014.sql','commercial/db/schedule-test.cjs',ui+'commercial/planner.tsx',ui+'commercial/history.tsx']
            gap='Scoped to the text and hold test. No credit for provider delivery, all-channel validation, media variations or full acquired parity.'
        if key in ('CP-14-01','CP-14-02','CP-14-06','CP-14-12','CP-14-16'):
            status='VERIFIED'
            implementation='A 4096×2048 PNG with a broken image stream was refused. After quota recovery the corrected upload yielded one smaller 3072×1536 WebP. The digest survived restart. The shared library excluded its private metadata.'
            evidence+=['commercial/db/legacy-media.cjs','commercial/browser/storage.cjs']
            gap='Bounded still images only. Video, deletion and external object storage require separate testing.'
        if key in ('CP-18-03','CP-18-04','CP-18-10','CP-18-12','CP-18-15'):
            status='VERIFIED'
            implementation='A database platform grant permits inspection of active, expiring, expired and cancelled trials, queue totals and redacted reference lookup. Each operation records its own audit. Owner and revoked requests fail without disclosure or resend.'
            evidence=hosted+[routes+'commercial.routes.ts','commercial/db/console-test.cjs','commercial/db/trace-test.cjs','commercial/db/delivery-test.cjs','commercial/stack/browser.py']
            gap='Aggregate inspection only. Publication case handling is tracked separately under CP-18-12 and CP-18-13.'
        if key in ('CP-12-12','CP-12-21','CP-12-22','CP-12-26','CP-12-31','CP-12-32','CP-12-33','CP-12-34','CP-12-35','CP-13-27','CP-18-11'):
            status='PARTIAL'
            implementation='Mastodon text only. OAuth binding, durable consent, a worker claim, redacted diagnostics, validated receipts, separate public metrics and rate-limit handling are wired. The transport was synthetic.'
            evidence+=['apps/orchestrator/src/cloud-delivery.ts','commercial/db/008.sql','commercial/db/011.sql',
                       'commercial/db/delivery-test.cjs','commercial/db/worker-test.cjs',proof]
            gap='Require approved accounts, revocation and live-service reconciliation before provider credit. Failure disposition and recovery require operator review.'
        if key=='CP-14-17':
            status='PARTIAL'
            implementation='The workspace shows uploading, errors and the stored image. Async processing remains open.'
            evidence=[ui+'commercial/media.tsx',proof]
        if key in ('CP-21-X01','CP-21-X02'):
            status='VERIFIED'
            implementation='Public runners checked the commit, recovered a fresh SQLite backup, verified archive member hashes and produced three expiring unsigned kits. Two separate PostgreSQL restores recovered private images and preserved receipt safety.'
            evidence=['tools/ci-kit.py','.github/workflows/engineering.yml','commercial/db/worker-test.cjs',proof]
            gap='One-day expiration recorded in the GitHub API. No signed install, physical clone test, or claim of observed deletion.'
        if key in ('CP-08-08','CP-08-09'):
            status='VERIFIED'
            implementation=('Four account email preferences on the retained user record.' if key=='CP-08-08' else
                'Account display name and short bio. Current membership, revision, independent account and redacted audit checks.')
            evidence=hosted+[routes+'commercial.routes.ts',ui+'commercial/console.tsx','commercial/db/026.sql',
                'commercial/db/console-test.cjs','commercial/db/results.txt','commercial/stack/browser.py']
            gap='The owner edits survived restart with one audit. An outsider and a disabled membership could not apply the revision. External mail transport and profile images remain separate.'
        if key=='CP-08-04':
            status='VERIFIED'
            implementation='Local password recovery, English and Arabic, single-use mail link, concurrent submission and sign-in with the new credential. The reset advances the session cutoff.'
            gap='One committed reset and audit per profile. Reset preserved suspended membership and an unknown mailbox received the same public response. External mail delivery remains separate.'
            evidence=hosted+['apps/backend/src/services/auth/auth.service.ts','apps/backend/src/services/auth/auth.middleware.ts',
                'libraries/nestjs-libraries/src/database/prisma/users/users.repository.ts',ui+'commercial/access.tsx','commercial/stack/browser.py','commercial/db/024.sql']
        if key in ('CP-08-15','CP-19-18'):
            status='VERIFIED' if key=='CP-08-15' else 'PARTIAL'
            implementation='Single-owner local trial closure under reauthentication. The transaction removes private media, drafts, membership and enrollment. A minimal audit and deleted identity records persist. Old sessions, restored credentials and queued writes are denied.'
            gap='Personal Cloud trials only. Excludes paid, shared, connected or invitation-bearing accounts and workloads with dispatch history. Cross-host erasure and backup expiry remain open.'
            evidence=hosted+[routes+'commercial.routes.ts',ui+'commercial/console.tsx','commercial/db/019.sql',
                'commercial/db/closure-test.cjs','commercial/db/test.sh','commercial/stack/browser.py']
        if key in ('CP-15-10','CP-15-X01','CP-15-X03'):
            status='VERIFIED' if key in ('CP-15-X01','CP-15-X03') else 'PARTIAL'
            implementation='A metered local Studio request creates one editable proposal or three campaign drafts. Explicit transfer saves all three together. Each needs separate approval for its current revision. A failed request preserves the prior edit.'
            gap='Isolated local model protocol and Cloud approval boundary only. Model quality and external provider delivery remain unqualified.'
            evidence=hosted+[routes+'studio.routes.ts',routes+'commercial.routes.ts',ui+'commercial/studio.tsx',
                'commercial/studio/test.cjs','commercial/db/console-test.cjs','commercial/db/clients-test.cjs',
                'commercial/db/ai.sql','commercial/db/restore.sh','commercial/stack/browser.py',
                'commercial/db/020.sql','commercial/db/campaign-test.cjs',ui+'commercial/reviews.tsx']
        if key=='CP-15-X03':
            evidence+=['commercial/db/001.sql','commercial/db/008.sql','commercial/db/011.sql',
                'commercial/db/delivery-test.cjs','commercial/db/worker-test.cjs']
        if key in ('CP-18-12','CP-18-13'):
            status='VERIFIED'
            implementation='A current platform operator records a previously inspected publication failure. Concurrent requests return one incident, with separate creation and read audits. Revocation denies access. The response contains only a reference, opening time and phase. Owners see the support phase on recent attempts. Only blocked and rejected attempts permit closure after review.'
            evidence=hosted+[routes+'commercial.routes.ts',ui+'commercial/console.tsx','commercial/db/027.sql','commercial/db/028.sql',ui+'commercial/history.tsx','commercial/db/trace-test.cjs','docs/commercial/operations.md']
            gap='Publication incident records only. Staffing, direct notifications and provider reconciliation remain separate.'
        if key=='CP-16-12':
            status='PARTIAL'
            implementation='Server ranking across the full seven or thirty day workspace cohort before pagination, with ties by confirmation time and missing counts last. Only matching post revisions supply a text excerpt.'
            evidence=hosted+[routes+'commercial.routes.ts',ui+'commercial/clients.tsx','commercial/db/worker-test.cjs','commercial/console/test.cjs']
            gap='Public Mastodon counters only. A vendor period report and authorized live receipt remain outstanding.'
        if key=='CP-16-10':
            status='PARTIAL'
            implementation='Seven or thirty rolling 24-hour buckets for confirmed Mastodon posts, including inactive days and confirmations beyond the 100-row page. The client displays exact UTC intervals in both languages.'
            gap='Counts use local confirmation timestamps. Vendor period reconciliation and authorized account evidence remain open.'
            evidence=hosted+[routes+'commercial.routes.ts',ui+'commercial/clients.tsx','commercial/console/test.cjs','commercial/db/worker-test.cjs']
        if key in ('CP-16-03','CP-16-07','CP-16-16','CP-16-X01','CP-17-13','CP-08-16','CP-19-17'):
            evidence=hosted+[routes+'commercial.routes.ts',ui+'commercial/clients.tsx','commercial/db/018.sql',
                'commercial/db/clients-test.cjs','commercial/db/worker-test.cjs','commercial/stack/browser.py',
                'commercial/db/021.sql','apps/orchestrator/src/cloud-delivery.ts','commercial/browser/storage.cjs']
            status='PARTIAL'
            implementation='Owner switches between two clients and 7 or 30 days of confirmed posts. Exact engagement totals, measured coverage and unavailable observations survive restore.'
            gap='Latest public counters for the confirmation cohort. No vendor period reconciliation or authorized live receipt.'
            if key=='CP-17-13':
                gap='Client and window selection tested. Custom columns and saved report configurations remain open.'
            if key in ('CP-08-16','CP-19-17'):
                implementation='Scoped Cloud workspace archive with private images, content, activity and receipt metadata. Owner access, revoked contributor, disabled membership, outsiders and manifest audit checked.'
                gap='Same-host restore checked. Cross-host export recovery with a closed browser remains open.'
            if key=='CP-08-16':
                status='VERIFIED'
                gap='Current Cloud workspace scope only. Excludes organization billing and historical posts without a matching channel assignment.'
        if key=='CP-19-X01':
            status='BLOCKED_EXTERNAL';gap='Authorized persistent execution host required for an actual offline-client run.'
        if key.startswith('CP-05-X04'):
            status='BLOCKED_EXTERNAL';gap='Confirm mobile source rights and device testing.'
    delivery_checks={
        'CP-19-01':'A committed Cloud claim survived a restart. Late work returned to draft and a restored pre-send claim required review.',
        'CP-19-02':'The real worker timer processed an authorized test attempt without an open browser. A stalled analytics read did not block the bounded drain.',
        'CP-19-04':'Two claimants produced one winner. The worker did not resubmit an unacknowledged send. Retained Temporal V113 decisions also stop after an ambiguous mutation.',
        'CP-19-05':'The worker compares the verified account and returned status ID. Missing or restored receipts stay fenced for manual review.',
    }
    if key in delivery_checks:
        status='PARTIAL'
        implementation=delivery_checks[key]
        gap='Isolated database and synthetic transport. A live second host, provider lookup and reconciliation drill remain open.'
        evidence=['apps/orchestrator/src/cloud-delivery.ts','commercial/db/worker-test.cjs','commercial/db/held-test.cjs','commercial/db/delivery-test.cjs','docs/commercial/verification.md']
    desktop_checks={
        'CP-20-01':'The installed Rust scheduler processed an approved due job once using a synthetic local outcome.',
        'CP-20-03':'The installed host stayed active after its hidden window closed and processed a later scheduled job.',
        'CP-20-04':'The packaged Windows host started WebView2, survived a forced stop and exited normally after restart.',
        'CP-20-05':'A real SQLite profile retained its Arabic draft after restart. Removal preserved the separate user database and its integrity.',
    }
    if key in desktop_checks:
        status='PARTIAL'
        implementation=desktop_checks[key]
        evidence=['native/src/bin/desktop.rs','native/src/lib.rs','tools/windows-lifecycle.ps1','tools/desktop-check.cjs','docs/desktop.md']
        gap='Paired recovery with the original service, real delivery and cross-platform qualification remain open.'
        if key in ('CP-20-04','CP-20-05'):
            implementation+=' The bundled Mac application and CLI share local SQLite. Clean Intel and Apple Silicon Macs retained the workspace after restart and removal.'
            evidence.extend(['tools/macos-clean.py','evidence/P11/desktop-hosts.json','native/src/workspace.rs'])
    if key in ('CP-20-02','CP-20-07','CP-20-08'):
        status='PARTIAL'
        implementation,evidence={
            'CP-20-02':('Linux Rust and C image conversion exercised pixel values, malformed input, limits and output cleanup. Recovered CLI also probed PNG and MP4 and generated thumbnails with Ubuntu FFmpeg.',
                        ['native/media/bridge.c','native/media/codec.rs','native/media/test.py','native/media/check.sh','native/src/media.rs','tools/test-agents.mjs']),
            'CP-20-07':('Rust CLI and local TypeScript SDK exercised grant checks, bulk rollback, rescheduling and restart.',
                        ['native/src/main.rs','packages/local-sdk/checks.ts','docs/local-api.md']),
            'CP-20-08':('Brand-scoped MCP stdio with explicit draft permission, pagination, revocation and interrupted frame rejection.',
                        ['native/src/agents.rs','tools/test-agents.mjs','docs/local-api.md']),
        }[key]
        evidence.append('docs/commercial/verification.md')
        gap='No original-to-native paired recovery or production cutover. Local engineering evidence only.'
    if key=='CP-19-03':
        status='PARTIAL'
        implementation='The Cloud worker polls in bounded batches, respects a shared per-account pause after HTTP 429, and separates metrics reads. Unconfirmed sends remain fenced. Restored pending claims require review.'
        gap='A standby service on an independent host and production recovery measurements remain open.'
        evidence=['apps/orchestrator/src/cloud-delivery.ts','commercial/db/029.sql','commercial/db/030.sql','commercial/db/worker-test.cjs','docs/commercial/verification.md']
    if key=='DOC-64386047cee3':
        status='PARTIAL'
        implementation='An owner can withdraw a held or authorized Cloud schedule before a worker claim, then review the returned draft. Status and revision checks prevent stale withdrawal.'
        gap='Original drag-and-drop and cross-calendar moves still need paired testing.'
        evidence=[routes+'commercial.routes.ts',ui+'commercial/planner.tsx','commercial/db/delivery-test.cjs','docs/commercial/verification.md']
    if key=='DOC-dcbd68581f7d':
        status='PARTIAL'
        implementation='Test requests await a successful HTTP response. The retained endpoint rejects redirects and reports failed or unconfirmed transport. Both user languages display the result.'
        gap='Subscription management, event delivery and receiver persistence remain unpaired.'
        evidence=[routes+'webhooks.controller.ts',ui+'webhooks/webhooks.tsx','tools/controller-boundaries.cjs','docs/parity.md']
    if key=='DOC-cbc9173cf43d':
        status='PARTIAL'
        implementation='The retained Slack adapter validates message channel and timestamp, rejects ambiguous responses and preserves an acknowledged write if permalink lookup fails.'
        gap='Requires a test workspace, connection, receipt lookup, analytics and grant revocation.'
        evidence=['commercial/providers/slack-devto.cjs',provider_test,'docs/commercial/verification.md']
    if key=='CP-13-06':
        status='PARTIAL'
        implementation='An owner can copy held text to an empty composer for the same workspace, brand and channel. A new time and a separate review are required. Existing edits stay intact.'
        gap='This covers one text draft. Multi-target duplication, media and historical versions remain open.'
        evidence=[ui+'commercial/planner.tsx','commercial/console/test.cjs','commercial/browser/journeys.cjs','docs/commercial/verification.md']
    if key in ('CP-18-06','CP-18-07','CP-18-08'):
        status='VERIFIED'
        implementation={
            'CP-18-06':'Platform totals for enabled channels, reconnect flags, retained images and Studio reservations.',
            'CP-18-07':'Rolling 24-hour Studio reservation cohort including failures and incomplete attempts, without prompt bodies.',
            'CP-18-08':'Retained workspace WebP image count and byte total verified against the database.',
        }[key]
        gap='Ordinary and revoked sessions denied. Successful platform inspections are audited. These counters exclude external provider usage, model token costs, replicas and backups.'
        evidence=['apps/backend/src/api/routes/commercial.routes.ts','apps/frontend/src/components/commercial/console.tsx',
                  'commercial/console/test.cjs','commercial/db/console-test.cjs','commercial/stack/browser.py',
                  'commercial/browser/journeys.cjs','docs/commercial/verification.md']
    if key in ('CP-16-06','CP-16-09'):
        status='VERIFIED'
        implementation=('Google Business Profile website clicks with paginated calendar days, true zero, a missing reading and CSV reconciliation.' if key=='CP-16-06' else
            'Threads current and prior windows. Sparse, zero and complete historical series checked against recorded daily provider values.')
        gap='Controlled provider responses only. Reconnect-required grants return no cached totals. Service tests cover rejected credentials and stale refresh. No production account access.'
        evidence=['commercial/stack/origins.cjs','commercial/stack/browser.py','commercial/browser/journeys.cjs',
                  'commercial/analytics/report.test.mjs','apps/frontend/src/components/platform-analytics/daily.readings.tsx',
                  'docs/commercial/verification.md']
    if key in ('CP-09-23','CP-09-24','CP-09-26'):
        status='PARTIAL'
        gateway={'CP-09-23':'Stripe','CP-09-24':'Paddle','CP-09-26':'Moyasar'}[key]
        implementation=f'{gateway} test request preparation checks catalog and observed price, currency, interval and environment before serialization. No network transport.'
        gap='Confirm merchant and product eligibility. Authenticate the sandbox, verify signed events and reconcile duplicate and out-of-order outcomes with a provider statement.'
        evidence=['commercial/payment/prepare.cjs','commercial/payment/prepare-test.cjs','commercial/payment/eligibility.md']
    if key=='CP-19-13':
        status='PARTIAL'
        implementation='A two-tenant profile read exercise measures latency and resident memory at concurrency one and four. The hosted run also measures sixteen mail workflows, same-host recovery, retained media bytes and a subset of service CPU time.'
        gap='Needs a representative mixed workload and a cross-host service interruption during a job. Loopback timings cannot establish production capacity.'
        evidence=['evidence/P20/cloud-reads.json','commercial/stack/check.py','commercial/economics/README.md']
    if key=='CP-19-08':
        status='PARTIAL'
        implementation='Two logical PostgreSQL restore drills recover the workspace image, digest and publication state.'
        gap='Cross-host recovery during a real job and reconciliation of external side effects remain open.'
        evidence=['commercial/db/restore.sh','commercial/db/worker-test.cjs','docs/commercial/verification.md']
    rc2_clients={
        'DOC-ba9686035963':'Read two dated channel values and an empty window, compare against v1 and reject reads after OAuth withdrawal.',
        'DOC-ea153fee8c79':'Install the packed CLI, read the scoped workspace and reject a revoked grant.',
        'DOC-5933e9d6e8b6':'Use an approved OAuth grant through the environment and verify CLI rejection after withdrawal.',
        'DOC-383ef249201c':'Create and reload a draft by date, verify ID, body and state, deny subsequent reads and creates.',
        'DOC-a12634c55e6b':'Compare empty and populated channel listings with exact name, identifier and disabled state.',
        'DOC-71332b0329ab':'Upload a PNG, check ready status and reject replay after withdrawal without another media row.',
        'DOC-ff3fe2b66612':'Initialize an isolated MCP session and use the scoped integration list before and after revocation.',
        'DOC-c838641fbfa9':'Negotiate protocol and tool capabilities over HTTP, send any returned session ID and require 401 on withdrawal.',
        'DOC-1f4a7738735a':'Compare discovered names and execute integrationList with a known channel and no write.',
        'DOC-0f07d84d89fc':'Run the integrationList read example and repeat with the withdrawn grant.',
    }
    if key in rc2_clients:
        status='VERIFIED'
        implementation=rc2_clients[key]
        gap='Scoped invocation only. Independent desktop, extension, third-party hosts and full cross-client workflows remain separate.'
        evidence=['commercial/stack/developer_pair.py','commercial/stack/paired.py','evidence/P05/paired.json',
                  'commercial/cli/postral.cjs' if 'cli /' in label else 'libraries/nestjs-libraries/src/chat/tools/integration.list.tool.ts']
    if key in ('CP-17-01','CP-17-08'):
        status='VERIFIED'
        implementation='Two clients retain separate access in one organization. The shared calendar is visible to a member before removal. Stale access fails. The owner retains the draft and calendar. The removed member retains an independent home organization with an empty calendar for that day.'
        gap='Scoped membership and client controls. Production invitations and delegated provider access need separate review.'
        evidence=['commercial/db/clients-test.cjs','commercial/stack/paired.py','evidence/P05/paired.json']
    rc2_partial={
        'CP-08-18':'Password replacement and replay. Repeat recovery for disabled members and verify audit visibility.',
        'CP-08-X01':'Organization switching and stale membership denial. Verify the full audit trail.',
        'CP-12-25':'Controlled Threads grant, visible account and disconnection. Verify approved and withdrawn external grants through receipts and insights.',
        'CP-13-11':'Two scheduled items and invalid input. Reconcile multilingual revisions and history after restart.',
        'CP-13-13':'Recurring dates and duplicate checks. Verify full two-channel revision history after restart.',
        'CP-13-21':'Rendered bilingual preview with an attachment. Verify history and calendar after restart.',
        'CP-13-24':'Concurrent edits and review comments. Verify revision history after restart.',
        'CP-13-25':'Resolved and unresolved review behavior. Verify the complete client approval timeline after restart.',
    }
    if key in rc2_partial:
        status='PARTIAL'
        implementation,gap=rc2_partial[key].split('. ',1)
        evidence=['commercial/stack/paired.py','commercial/stack/compare.py','evidence/P05/paired.json']
    if key in ('CP-09-13','CP-09-14','CP-09-21','CP-09-22'):
        implementation+=' Signed internal fixture events generate documents. The owner downloads match a separate signed test statement, and conflicting renewal rolls back.'
        evidence=evidence+['commercial/payment/issuer.cjs','commercial/payment/issuer-test.cjs','docs/commercial/rc3-evidence.md']
    if key in ('CP-19-02','CP-19-09','CP-19-10','CP-19-13'):
        implementation+=' Four clients verified two tenant views over 120 seconds across an orchestrator stop, readiness failure and recovery.'
        gap='Repeat with sustained writes and cross-host recovery during a job. Verify exactly one reconciled outcome.'
        evidence=evidence+['commercial/stack/check.py','docs/commercial/rc3-evidence.md']
    rc3_progress={
        'CP-06-09':'Actual worker and adapter requests with synthetic grants and retained receipts across ten isolated channels.',
        'CP-06-10':'Dated totals and cached per-post readings matched a saved receipt with foreign access refused.',
        'CP-06-13':'Real invitation, change of organization, promotion, removal and denial of stale sessions.',
        'CP-14-03':'Uploaded H.264 bytes rechecked before isolated worker publication, including rejection without a duplicate.',
        'CP-14-14':'Recorded an Arabic alternative text value on the Pinterest request.',
        'CP-14-15':'Uploaded media reused across channels, with existing references inspected after library deletion.',
        'CP-14-09':'Rust CLI produces a private WebM preview from an MP4 video.',
        'CP-06-11':'Requests without a configured AI provider return a bounded service error. Successful answers need separate verification.',
    }
    if key in rc3_progress:
        status='PARTIAL'
        implementation=rc3_progress[key]
        gap='Complete the full registered check. '+test
        evidence=['docs/commercial/rc3-evidence.md','commercial/stack/paired.py','evidence/P05/paired.json']
        if key=='CP-14-09':
            evidence=['docs/commercial/rc3-evidence.md','native/src/media.rs','tools/test-agents.mjs']
    scoped={
        'DOC-652679978a55':'Compare the consenting user and workspace IDs with independent PostgreSQL and grant records.',
        'DOC-bc51f0a42f7d':'Check the connection flag with a current grant and denial with a revoked grant.',
        'DOC-b0694c529b4e':'Compare empty and populated group listings with a deleted group excluded.',
        'DOC-19e77c571afd':'Find the uploaded PNG by ID on page one and compare its path.',
        'DOC-80dea0ebe89d':'Compare ready state, path and ID against the upload response.',
        'DOC-47f228c58794':'Read list and detail through the installed client, verify a pending job is unchanged.',
        'DOC-d2694872abf2':'Read one pending clipping by ID and compare status and empty output.',
        'DOC-d1e83d12a817':'Compare an empty page with the inserted job and check its state after revocation.',
        'DOC-05d31bf7806c':'Compare an empty list then a disabled integration ID, name and provider.',
        'DOC-311812d68ca0':'Read one draft by date and compare the ID, content and state.',
        'DOC-0d19ea45b784':'Create a draft, reload its content and confirm the denied write creates no post.',
        'DOC-69fbf21d27fb':'Compare daily and weekly windows including exact dated view totals from a controlled provider.',
        'DOC-62da0b02d864':'Upload PNG bytes, confirm persisted ready status and verify no additional media after denial.',
    }
    if key in scoped:
        status='VERIFIED'
        implementation=scoped[key]+' Verified response status and 401 after grant withdrawal.'
        evidence=['commercial/stack/developer_pair.py','commercial/stack/cli-status.cjs',
                  'commercial/cli/postral.cjs','evidence/P05/paired.json']
        gap='Only the scoped v1 invocation qualifies. No paid clipping or real publishing.'
    restored={
        'CP-06-09':('delivery_pair','Threads receipt and single provider write'),
        'CP-06-10':('delivery_pair','Dated Threads metrics and denial to another tenant'),
        'CP-06-11':('ai_pair','Saved draft, interrupted chat history and unchanged media credits'),
        'CP-06-13':('paired','Team membership, role, shortlink preference and shared draft'),
    }
    if key in restored:
        source,behavior=restored[key]
        status='VERIFIED'
        implementation=behavior+' checked in the same customer session across an orchestrator restart.'
        evidence=['commercial/stack/'+source+'.py','evidence/P05/paired.json','docs/commercial/rc3-evidence.md']
        gap='Session persistence in the isolated stack only. External provider outcomes require separate qualification.'
    if key in ('DOC-4572c1171dc0','CP-14-08','CP-14-13','CP-15-14','DOC-f97eee6f9087'):
        evidence=['commercial/stack/clip_pair.py','commercial/stack/clip_pair.cjs','commercial/stack/boundaries.py','evidence/P05/paired.json']
        status='VERIFIED' if key in ('DOC-4572c1171dc0','CP-14-08') else 'PARTIAL'
        implementation='The isolated clipping workflow selected a 12-second segment, refused concurrent submission, retried rendering, recorded one minute and saved one decoded output and thumbnail. Synthetic speech and selection.'
        gap={
            'DOC-4572c1171dc0':'Registered conversion and quota check only. Remote speech, model and rendering services remain unqualified.',
            'CP-14-08':'Controlled quota, ownership and FFmpeg trim path only. Customer-facing editing and deployed processors remain separate.',
            'CP-14-13':'One timed transcript word reached the processor. Visible captions and language coverage remain unverified.',
            'CP-15-14':'Verify explicit transfer consent, draft retention on failure and external processing.',
            'DOC-f97eee6f9087':'Retry occurred on one isolated host. Verify independent recovery during processing on another host.',
        }[key]
    if key=='CP-12-20':
        status='PARTIAL'
        implementation='Scheduled worker requests and receipt history with seeded grants including Listmonk and Dev.to.'
        gap='Qualify each account through consent, revocation, disconnection and real provider analytics.'
        evidence=['commercial/stack/channel_pair.py','evidence/P05/paired.json']
    if key in ('CP-16-01','DOC-2ef4a47a6ee8'):
        status='VERIFIED'
        implementation=('Selected account overview, reconnect and expired-access removal of totals.' if key=='CP-16-01' else
                        'Fixed daily analytics windows with CSV reconciliation, measured zero, missing readings and expired access.')
        gap='Google Business Profile and Threads isolated responses only. No live grant or other platform qualification.'
        evidence=['commercial/stack/origins.cjs','commercial/stack/browser.py','commercial/browser/journeys.cjs',
                  'apps/frontend/src/components/platform-analytics/daily.readings.tsx','docs/commercial/rc4-evidence.md']
    if key=='DOC-71de4ba9aff4':
        status='VERIFIED'
        implementation='Owner and member sessions shared a draft and calendar through restart. Removal denied the former member and left the owner calendar, preferences and draft unchanged.'
        evidence=['commercial/stack/paired.py','evidence/P05/paired.json','docs/commercial/rc4-evidence.md']
        gap='Two authenticated clients in the retained organization. Separate commercial client portfolios have their own tests.'
    if key in ('CP-12-16','CP-12-17','CP-12-18','CP-12-20'):
        evidence=['commercial/stack/channel_pair.py','commercial/stack/channel_pair.cjs','evidence/P05/paired.json','docs/commercial/rc4-evidence.md']
        status='PARTIAL'
        implementation='Paired real workers with controlled transport and persisted receipt. '+{
            'CP-12-16':'WordPress type discovery and article submission.',
            'CP-12-17':'Medium author path and article submission.',
            'CP-12-18':'Hashnode GraphQL publication.',
            'CP-12-20':'Thirty-two offline publishing pathways including a 400 by 300 Dribbble image and Wrapcast SDK call.',
        }[key]
        gap='Complete approved and revoked account, authorization, metrics, reconciliation and disconnection checks. Isolated posting is only one operation.'
    if key=='CP-06-08':
        implementation='Two retained post IDs, old timer termination, replacement deadlines, outsider denial, post-restart snapshot and cancellation matched.'
        gap='Full history across revisions and delivery outcomes remains open.'
        evidence=['commercial/stack/paired.py','evidence/P05/paired.json']
    if key in ('DOC-2443666ca576','DOC-3b37d6195f33'):
        status='VERIFIED'
        implementation=('Scoped DELETE returned the draft ID. Only that draft was soft deleted. Withdrawal prevented a second deletion.' if key=='DOC-2443666ca576' else
                        'Scoped POST returned an expiring same-origin Threads URL. The Redis record matched the organization and channel. A revoked grant could not issue a new link.')
        evidence=['commercial/stack/developer_pair.py','evidence/P05/paired.json','docs/commercial/rc4-evidence.md']
        gap='Local scoped API operation only. No external account connection or real publishing.'
    provider_doc=link and link.startswith(manual+'public-api/providers/')
    if provider_doc or key=='DOC-d44055d1c7ba':
        probe=paired_support['scopedSettings']
        assert probe['authorized']==200 and probe['withdrawn']==401 and probe['unchanged']
        schemas=probe['schemas']
        assert len(schemas)==34
        name=P(link).stem if provider_doc else None
        if name=='warpcast':name='wrapcast'
        assert not name or name=='kick' or name in schemas
        status='VERIFIED'
        implementation=(name or '34 channels')+' scoped settings read matched limits, property and required names, tool names and rule presence. Integration rows unchanged. Rejected after withdrawal.'
        gap='Discovery only. Schema values, tool execution and provider delivery require separate tests.'
        if name=='kick':
            delta=read('evidence/P05/paired.json')['differences']['kickDiscovery']
            assert delta['reference']['required']==[] and delta['candidate']['required']==['__type']
            status='PARTIAL'
            implementation='Both installations returned 200 before withdrawal and 401 afterward. Only Postral requires the Kick discriminator.'
            gap='Qualify the required discriminator with client payloads and confirm provider compatibility.'
        evidence=['commercial/stack/developer_pair.py','evidence/P05/paired.json','docs/commercial/rc4-evidence.md']
    scoped_cli={
        'DOC-24bf13d503f7':('VERIFIED','Group deletion returned the draft ID and soft deleted the target. Revocation protected a second draft.','One draft per group. Multi-item cascades untested.'),
        'DOC-c04bf1d35410':('VERIFIED','Read 101 seeded alerts across two pages and checked ordering, preserved count and withdrawn access.','Scoped pagination only. Delivery and retention have separate requirements.'),
        'DOC-0649825c2e74':('PARTIAL','The scoped CLI read empty seven-day metrics for a draft and lost access after withdrawal.','Compare nonempty published metrics with authorized provider data.'),
        'DOC-a3ebd2bc6b8f':('PARTIAL','The scoped CLI received an empty result for a draft and lost access after withdrawal.','Verify populated results and resolution on a nonempty case.'),
    }
    if key in scoped_cli:
        probe=paired_support['scopedReads']
        assert probe==dict(alerts=101,pages=[0,1],threadsLimit=500,draftMetrics=[],draftMissing=[],revoked=401)
        actions=paired_support['scopedMutations']
        assert actions['group']==200 and actions['softDeleted'] and actions['revoked']==[401]*3
        status,implementation,gap=scoped_cli[key]
        evidence=['commercial/cli/postral.cjs','commercial/stack/developer_pair.py','evidence/P05/paired.json']
    rc4_scope={
        'CP-15-08':('commercial/db/writing-test.cjs','Consent-scoped repurposing in Studio','Assess output fidelity across languages with approved models.'),
        'CP-15-15':('commercial/studio/test.cjs','Separate editorial advice preserves the original draft','Evaluate usefulness on representative campaigns.'),
        'DOC-0312406ba168':('commercial/browser/journeys.cjs','Tier reduction, ending, resumption and cancellation','Confirm merchant timing and proration.'),
        'DOC-0e213021fe1f':('commercial/browser/journeys.cjs','Quota changes by contract state and enforced generation limit','Qualify each posted limit and its recovery flow.'),
        'DOC-584bb1eab8b4':('commercial/browser/journeys.cjs','Trial admission and expiry','Confirm conversion against an approved merchant account.'),
        'DOC-6bb670dea9aa':('commercial/browser/journeys.cjs','Signed test refund in customer history','Exercise refund authorization and support escalation.'),
        'DOC-ce3d51367df3':('commercial/browser/journeys.cjs','Offer estimate in two languages','Verify redemption and affiliate settlement.'),
        'DOC-d5bf11a5c9d6':('commercial/browser/journeys.cjs','Plan catalog and current channel allowance','Compare complete entitlements at checkout.'),
        'DOC-daad1f0efaeb':('commercial/browser/journeys.cjs','Hosted customer sign-up, workspace and plan journey in CI','Qualify a continuously hosted service.'),
        'DOC-ee9c76f0f3f7':('commercial/browser/journeys.cjs','Subscription history, tier and grace updates from controlled events','Verify self-service changes against a merchant sandbox.'),
        'CP-08-X02':('commercial/db/clients-test.cjs','Two scoped brands with separate drafts and reports','Audit disabled members across the complete management lifecycle.'),
        'CP-09-15':('commercial/db/console-test.cjs','Time and tier restricted discount code with tamper rejection','Verify actual redemption and the merchant event history.'),
        'CP-09-16':('commercial/browser/journeys.cjs','First-month promotional estimate and full recurring price','Reconcile redemption, eligibility and renewals in an approved merchant sandbox.'),
        'CP-13-05':('commercial/browser/journeys.cjs','Stale revision comparison, keyboard restore and explicit resave','Verify full history, restoration and the two-channel restart workflow.'),
        'CP-13-10':('commercial/stack/calendar_pair.py','Calendar drag and persisted date in two time zones','Verify edited multilingual campaign history and both destinations after restart.'),
        'CP-13-19':('commercial/browser/journeys.cjs','Campaign proposals and saved drafts with individual decisions','Verify campaign scheduling and complete post-restart history.'),
        'DOC-c4fbde47c5f5':('commercial/browser/journeys.cjs','Member contribution with frozen content and owner approval','Complete the documented sharing surface and post-restart history.'),
    }
    if key in rc4_scope:
        source,implementation,gap=rc4_scope[key]
        status='PARTIAL'
        evidence=[source,'docs/commercial/rc4-evidence.md']
    rc_checks={
        'CP-10-X01':('test.sh','Concurrent channel admission, upgrade to a sixth channel and downgrade enforcement after database restart.'),
        'CP-17-10':('clients-test.cjs','Owner exports preserve the correct client invitation and contribution history across peer approval and revocation.'),
        'CP-18-11':('trace-test.cjs','Scoped, redacted failure disposition and audit persist across a database client reconnect. Revoked operators and unrelated organizations lose access.'),
    }
    if key in rc_checks:
        filename,implementation=rc_checks[key]
        status='VERIFIED'
        gap='Controlled PostgreSQL acceptance. Production provider and merchant access are assessed separately.'
        evidence=['commercial/db/'+filename,'docs/commercial/verification.md']
    rc5_v1={
        'DOC-23dd07ff89cc':'GET /public/v1/find-slot/:id returned a valid ISO UTC slot (200) and returned 401 after OAuth grant withdrawal.',
        'DOC-bda44bbbf4b3':'PUT /public/v1/posts/:id/settings merged unpublished draft settings (200) and returned 401 after withdrawal.',
        'DOC-3ffdbd4486f4':'PUT /public/v1/posts/:id/status transitioned draft status (200) and returned 401 after withdrawal.',
        'DOC-7440a206ff2f':'PUT /public/v1/posts/:id/release-id bound rel-rc5-1 on a releaseId=missing post (200) and returned 401 after withdrawal.',
        'DOC-cb9c2113174e':'DELETE /public/v1/integrations/:id soft-deleted a disposable channel (200) and returned 401 protecting active channels after withdrawal.',
        'DOC-d935e822fb1e':'Scoped Public API v1 authentication, JSON envelopes, read/write lifecycles and 401 post-withdrawal denial matched reference and candidate.',
    }
    if key in rc5_v1:
        lc=paired_support['scopedV1Lifecycle']
        assert lc==dict(deleteChannel=200,findSlot=200,reconnectFlag=lc.get('reconnectFlag'),releaseId='rel-rc5-1',revoked=[401]*6,settings=200,status=200,triggerUnknown=404) and isinstance(lc.get('reconnectFlag'),bool)
        status='VERIFIED'
        implementation=rc5_v1[key]
        gap='Scoped Public API v1 invocation and revocation parity verified on isolated stacks. Live external provider actions remain separate.'
        evidence=['commercial/stack/developer_pair.py','evidence/P05/paired.json','docs/commercial/rc5-evidence.md']
    rc5_verified={
        'DELTA-ERASE':('postral.purge_media and CommercialMediaRoutes.remove (DELETE /commercial/media/:id) enforce owner scope, action header and 409 active-contribution refusal, removing media_derivative, media_folder_item, workspace_media WebP payload bytes and public."Media" transactionally across controller tests and 134-table restore.',['commercial/db/033.sql','commercial/db/rc5-contracts.sql','commercial/db/rc5-controller-test.cjs',routes+'commercial-media.routes.ts','docs/commercial/rc5-evidence.md']),
        'DELTA-GRANT':('postral.grant_subscription and CommercialRc5Routes.grantSubscription (POST /commercial/operations/grant-subscription) enforce platform-operator authorization (403 on non-operator/wrong header), activate tier/expiry, reflect in operator_revenue_summary and survive 134-table logical restore.',['commercial/db/034.sql','commercial/db/rc5-contracts.sql','commercial/db/rc5-controller-test.cjs',routes+'commercial-rc5.routes.ts','docs/commercial/rc5-evidence.md']),
        'DELTA-CANCEL':('postral.cancellation_feedback and CommercialRc5Routes.cancellationFeedback (POST /commercial/cancellation-feedback) enforce SUPERADMIN owner and expectedOrg checks (403/409), record structured exit reasons and retention offer states, and survive 134-table logical restore.',['commercial/db/034.sql','commercial/db/rc5-contracts.sql','commercial/db/rc5-controller-test.cjs',routes+'commercial-rc5.routes.ts','docs/commercial/rc5-evidence.md']),
        'CP-05-X06':('postral.client_pairing and CommercialRc5Routes.createPairing/revokePairing pair and revoke synthetic clients with SHA-256 token digests under SUPERADMIN scope (403 outsider, 404 repeat/outsider revoke, replacement pairing), verified in rc5-controller-test.cjs and 134-table logical restore.',['commercial/db/035.sql','commercial/db/rc5-contracts.sql','commercial/db/rc5-controller-test.cjs',routes+'commercial-rc5.routes.ts',ui+'commercial/workspace-tools.tsx','docs/commercial/rc5-evidence.md']),
        'CP-05-X07':('Partial unique index single_local_authority on postral.client_pairing rejects a second active local scheduler authority per organization (409 Conflict in rc5-controller-test.cjs and unique_violation in rc5-contracts.sql), allows replacement after revocation, and restore.sh confirms distinct postral.instance_id() after logical restore.',['commercial/db/035.sql','commercial/db/rc5-contracts.sql','commercial/db/rc5-controller-test.cjs','commercial/db/restore.sh','docs/commercial/rc5-evidence.md']),
    }
    if key in rc5_verified:
        implementation,evidence=rc5_verified[key]
        status='VERIFIED'
        gap='Controlled PostgreSQL, API route and 134-table logical restore acceptance. Live external merchant, object storage or physical device pairing remain separate.'
    rc5_partial={
        'DELTA-RENEW':('GET /public/v1/integrations and MCP integrationList expose boolean reconnectSuggested computed from disabled, refreshNeeded and page-selection state.','Exercise true and false reconnectSuggested states across OAuth token expiry and page-selection workflows.',['commercial/stack/developer_pair.py','evidence/P05/paired.json','docs/commercial/rc5-evidence.md']),
        'DOC-e9339bb3b17e':('POST /public/v1/integration-trigger/:id verified 404 Tool not found and 401 after grant withdrawal in paired.yml.','Execute a live provider tool method against an authorized test account.',['commercial/stack/developer_pair.py','evidence/P05/paired.json','docs/commercial/rc5-evidence.md']),
        'CP-09-17':('postral.enterprise_contract schema and rc5-contracts.sql verify custom limits, invoicing modes and operator revenue counts across 134-table restore.','Qualify legal contract onboarding and external annual invoice settlement.',['commercial/db/034.sql','commercial/db/rc5-contracts.sql','docs/commercial/rc5-evidence.md']),
        'CP-09-18':('postral.tax_profile schema plus commercial/payment/prepare.cjs estimateTax (VAT/ZATCA) verified in prepare-test.cjs and rc5-contracts.sql.','Confirm tax registration, invoice PDF rendering and merchant sandbox reconciliation.',['commercial/db/034.sql','commercial/payment/prepare.cjs','commercial/payment/prepare-test.cjs','docs/commercial/rc5-evidence.md']),
        'CP-09-25':('commercial/payment/prepare.cjs explicitly refuses Lemon Squeezy requests per shutdown eligibility record, verified in prepare-test.cjs.','Retain explicit refusal unless vendor terms change.',['commercial/payment/prepare.cjs','commercial/payment/prepare-test.cjs','commercial/payment/eligibility.md','docs/commercial/rc5-evidence.md']),
        'CP-13-04':('postral.save_draft_revision(..., autosave=true) and apply_retention pruning verified in rc5-contracts.sql and commercial-rc5.routes.ts.','Wire periodic browser autosave timer and full conflict merge UX.',['commercial/db/031.sql','commercial/db/rc5-contracts.sql',routes+'commercial-rc5.routes.ts','docs/commercial/rc5-evidence.md']),
        'CP-13-12':('POST /commercial/imports/csv transactional draft batch route and native CLI tools/import_drafts_test.py verified across Linux, Windows and macOS.','Add browser CSV upload UI and full multi-channel validation roundtrip.',[routes+'commercial-rc5.routes.ts','tools/import_drafts_test.py','docs/commercial/rc5-evidence.md']),
        'CP-13-14':('postral.content_category evergreen and recycle_days constraint checks plus POST /commercial/categories verified in rc5-contracts.sql.','Schedule recurring evergreen queue refill in production worker.',['commercial/db/031.sql','commercial/db/rc5-contracts.sql',routes+'commercial-rc5.routes.ts','docs/commercial/rc5-evidence.md']),
        'CP-13-16':('postral.hashtag_group scoped by (org, space, brand) plus POST /commercial/hashtags verified in rc5-contracts.sql and 134-table restore.','Add composer picker UI and per-channel hashtag limit validation.',['commercial/db/031.sql','commercial/db/rc5-contracts.sql',routes+'commercial-rc5.routes.ts','docs/commercial/rc5-evidence.md']),
        'CP-13-17':('postral.content_template scoped by (org, space, brand) plus POST /commercial/templates verified in rc5-contracts.sql and 134-table restore.','Add composer template insertion UI and two-channel restart test.',['commercial/db/031.sql','commercial/db/rc5-contracts.sql',routes+'commercial-rc5.routes.ts','docs/commercial/rc5-evidence.md']),
        'CP-13-18':('postral.content_category scoped by (org, space, brand) plus GET /commercial/assets and POST /commercial/categories verified in rc5-contracts.sql.','Add calendar category filtering UI and full restart verification.',['commercial/db/031.sql','commercial/db/rc5-contracts.sql',routes+'commercial-rc5.routes.ts','docs/commercial/rc5-evidence.md']),
        'CP-14-04':('postral.media_folder and media_folder_item with case-insensitive uniqueness, cascade purge and POST /commercial/media/folders verified in rc5-contracts.sql.','Add interactive folder tree browser UI and cross-client media move tests.',['commercial/db/033.sql','commercial/db/rc5-contracts.sql',routes+'commercial-media.routes.ts','docs/commercial/rc5-evidence.md']),
        'CP-14-05':('POST /commercial/media/:id/crop sharp aspect-ratio cropping (1080x1080 square_1x1 verified in rc5-controller-test.cjs), postral.media_derivative storage and media.tsx Crop 1:1 action wired and type-checked.','Add interactive crop box UI and browser roundtrip across all aspect presets.',['commercial/db/033.sql','commercial/db/rc5-contracts.sql','commercial/db/rc5-controller-test.cjs',routes+'commercial-media.routes.ts',ui+'commercial/media.tsx','docs/commercial/rc5-evidence.md']),
        'CP-14-11':('postral.media_derivative platform presets (square_1x1, portrait_4x5, landscape_16x9, vertical_9x16) and sharp crop endpoint wired and schema-tested.','Verify per-provider dimension/bitrate validation across all social adapters.',['commercial/db/033.sql','commercial/db/rc5-contracts.sql',routes+'commercial-media.routes.ts','docs/commercial/rc5-evidence.md']),
        'CP-16-17':('postral.utm_campaign and attribution_event schema plus GET/POST /commercial/utm verified in rc5-contracts.sql and 134-table restore.','Verify external landing-page beacon ingestion and multi-touch attribution reports.',['commercial/db/034.sql','commercial/db/rc5-contracts.sql',routes+'commercial-rc5.routes.ts','docs/commercial/rc5-evidence.md']),
        'CP-16-18':('postral.utm_campaign slug uniqueness and attribution_event click/visit/conversion aggregation verified in rc5-contracts.sql.','Compare campaign tracking totals against live destination analytics.',['commercial/db/034.sql','commercial/db/rc5-contracts.sql',routes+'commercial-rc5.routes.ts','docs/commercial/rc5-evidence.md']),
        'CP-16-19':('postral.utm_campaign structured UTM source/medium/campaign/content validation and GET/POST /commercial/utm verified in rc5-contracts.sql.','Connect composer auto-UTM link builder and shortlink roundtrip.',['commercial/db/034.sql','commercial/db/rc5-contracts.sql',routes+'commercial-rc5.routes.ts','docs/commercial/rc5-evidence.md']),
        'CP-16-20':('postral.utm_campaign landing_path validation and visit/conversion rollups verified in rc5-contracts.sql and commercial-rc5.routes.ts.','Qualify real destination traffic telemetry and period exports.',['commercial/db/034.sql','commercial/db/rc5-contracts.sql',routes+'commercial-rc5.routes.ts','docs/commercial/rc5-evidence.md']),
        'CP-16-21':('postral.attribution_event conversion value_cents aggregation verified in rc5-contracts.sql and GET /commercial/utm.','Reconcile conversion totals with external checkout or goal webhooks.',['commercial/db/034.sql','commercial/db/rc5-contracts.sql',routes+'commercial-rc5.routes.ts','docs/commercial/rc5-evidence.md']),
        'CP-17-07':('postral.approval_chain, approval_step and decide_step enforce reviewer-before-owner ordering and commit formal reviews in rc5-contracts.sql.','Exercise two-session browser reviewer-to-owner workflow with attachment digests.',['commercial/db/032.sql','commercial/db/rc5-contracts.sql',routes+'commercial-rc5.routes.ts','docs/commercial/rc5-evidence.md']),
        'CP-17-12':('postral.transfer_space_owner and POST /commercial/spaces/transfer-owner enforce SUPERADMIN recipient checks and audited demotion in 032.sql.','Run two-user HTTP transfer test and verify prior owner revocation.',['commercial/db/032.sql','commercial/db/rc5-contracts.sql',routes+'commercial-rc5.routes.ts','docs/commercial/rc5-evidence.md']),
        'CP-17-14':('postral.brand_profile stores per-brand brand_color, identity_summary, default_locale and regional_format via GET/POST /commercial/brands/:brandId/profile.','Render brand accent tokens and logos across client reports and approval previews.',['commercial/db/031.sql','commercial/db/rc5-contracts.sql',routes+'commercial-rc5.routes.ts','docs/commercial/rc5-evidence.md']),
        'CP-17-15':('postral.enterprise_contract, grant_subscription and paired.py isolated enterprise provisioning (SRC-8b367d888b) verified in CI.','Complete legal onboarding runbook, custom SSO and annual invoice billing.',['commercial/db/034.sql','commercial/db/rc5-contracts.sql','evidence/P05/paired.json','docs/commercial/rc5-evidence.md']),
        'CP-17-16':('Account closure (019.sql), cancellation_feedback (034.sql) and retention_policy/apply_retention (035.sql) verified in test.sh and 134-table restore.','Qualify paid-account offboarding, backup expiry and legal hold exceptions.',['commercial/db/019.sql','commercial/db/034.sql','commercial/db/035.sql','commercial/db/rc5-contracts.sql','docs/commercial/rc5-evidence.md']),
        'CP-18-01':('postral.support_ticket and workspace-tools.tsx support request creation plus operator grant_subscription verified in rc5-contracts.sql.','Build operator ticket triage UI and staffed private support SLA drill.',['commercial/db/035.sql','commercial/db/rc5-contracts.sql',routes+'commercial-rc5.routes.ts',ui+'commercial/workspace-tools.tsx','docs/commercial/rc5-evidence.md']),
        'CP-18-02':('postral.create_space, create_brand, enterprise_contract and grant_subscription verified in rc5-contracts.sql and workspace-tools.tsx.','Add operator organization lifecycle dashboard and suspension controls.',['commercial/db/031.sql','commercial/db/034.sql','commercial/db/rc5-contracts.sql',ui+'commercial/workspace-tools.tsx','docs/commercial/rc5-evidence.md']),
        'CP-18-05':('postral.operator_revenue_summary aggregates contract states, granted subscriptions, enterprise contracts and estimated MRR with non-operator 42501 denial and audit.','Reconcile revenue reporting against live merchant ledger statements.',['commercial/db/034.sql','commercial/db/rc5-contracts.sql',routes+'commercial-rc5.routes.ts','docs/commercial/rc5-evidence.md']),
        'CP-19-14':('operations.md rollback procedure and 9.84s clean 676,793-byte template0 restore with postral.instance_id() fencing verified in cloud.yml and restore.sh.','Rehearse multi-host blue/green deployment rollback under live traffic.',['docs/commercial/operations.md','commercial/db/restore.sh','docs/commercial/rc5-evidence.md']),
        'CP-20-06':('Rust/C image bridge, SQLite FTS5 search, log redaction (redact.rs), startup recovery (recover_now) and 100k-row SQLite benchmarks verified across 4 runner OSes.','Benchmark end-to-end cutover parity against TypeScript workers.',['native/src/lib.rs','native/src/redact.rs','evidence/P20/bench.json','docs/commercial/rc5-evidence.md']),
        'CP-05-X01':('Postral Cloud isolated stack, 134-table migrations, EN/AR WCAG AAA console, soak and 9.84s restore verified in cloud.yml.','Complete live providers, merchant sandbox, public domain and production ops.',['commercial/stack/check.py','docs/commercial/rc5-evidence.md']),
        'CP-05-X02':('Postral Community self-hosted stack, paired parity (56 strict + 7 intentional improvements) and source recovery verified in paired.yml and source-recovery.yml.','Resolve AGPL corresponding-source distribution rights (CG31) and clean VM Compose upgrade.',['evidence/P05/paired.json','docs/source-recovery.md','docs/commercial/rc5-evidence.md']),
        'CP-05-X03':('Postral Desktop Rust/WebView builds, 29 native tests and clean-host installs verified on Windows x64, Intel macOS and Apple Silicon macOS.','Complete code signing, notarization and interactive GUI stress testing.',['docs/desktop.md','docs/commercial/rc5-evidence.md']),
        'CP-05-X05':('Postral Developer Platform verified across Public API v1, TypeScript SDK, Python client, packed CLI and MCP stdio/HTTP with revocation parity in paired.yml.','Publish versioned packages and qualify third-party OAuth apps externally.',['commercial/stack/developer_pair.py','evidence/P05/paired.json','docs/commercial/rc5-evidence.md']),
    }
    if key in rc5_partial:
        implementation,gap,evidence=rc5_partial[key]
        status='PARTIAL'
    return dict(id=key,capability=label,reference=reference or 'Postral target for '+label+'. '+test,
      url=link or (manual+page+'.md' if page else site),source=sources,implementation=implementation,gap=gap,
      dependencies=[order(x) for x in deps[n]],order=order(n),acceptance=label+' — '+test,
      evidence=evidence,readiness=status)
rows=[row(k,v,int(k[3:5])) for k,v in scope['features'].items()]
for topic in docs:
    path=topic['path']; section=path.split('/')[0]
    category={'general':13,'cloud':9,'self-host':19,'cli':20,'mcp':20,'public-api':20,'oauth.md':8,'contributing':1}.get(section,4)
    paths={'cli':['apps/commands/src'],'mcp':[nest+'chat/start.mcp.ts'],'public-api':[v1]}.get(section)
    work=8 if paths else None
    if section=='general':
        for word,group in [('analytic',16),('media',14),('clip',14),('agent',15),('channel',12),('team',17),('setting',8),('support',18),('troubleshooting',18),('quickstart',6)]:
            if word in path:category=group;break
    if path.startswith('self-host/providers/'):
        category=12
        paths=[p['file'] for p in providers if docs_slug(p['id'])==path.split('/')[-1][:-3]] or None
    label=path.split('/')[0]+' / '+topic['topic']
    item=row('DOC-'+sha256(path.encode()).hexdigest()[:12],label,category,manual+path,paths,work,
        'Current public documentation topic. Compare the published '+topic['topic']+' flow with the acquired revision.')
    if section in ('public-api','mcp','cli'):
        item['acceptance']=label+' — invoke a scoped client, compare status, returned fields and persisted effects, then revoke the grant and require rejection.'
    rows.append(item)
for key,name,section in [
    ('MCP','Single-platform agent endpoints',15),('INSTA','Instagram freshness after reconnect',16),
    ('GRANT','Granted subscription handling',9),('RENEW','Expose channel refresh requirements',12),
    ('MOLT','Reconnect existing Moltbook accounts',12),('ERASE','Purge stored media on deletion',14),
    ('CANCEL','Cancellation and discount feedback',9),('META','Handle provider-requested disconnection',12)]:
    rows.append(row('DELTA-'+key,name,section,up['compare'],reference='Observed post-tag change requiring separate source and regression review.'))
assert len(rows)==len({r['id'] for r in rows})
assert all(P(f).is_file() for r in rows for f in r['evidence'])
gate_proofs=['Verify provenance and redistribution rights for every imported component','Capture browser, API and worker origins on clean profiles','Run the complete web stack on a fresh host','Activate two distinct customers and reject replay','Resume onboarding without duplicate trials','Isolate two brands and revoke a member','Reconcile full event history against provider state','Use approved sandbox accounts with no real charges','Deny over-quota writes across UI, API and workers','Revoke and reconnect every supported provider','Persist multilingual content and per-channel overrides','Verify media, ownership, failure and quotas','Recover schedules without duplicate dispatch','Match receipts to provider objects and history','Review operation-specific provider evidence','Reconcile totals and unavailable metrics','Prove consent, metering and human approval','Revoke roles and verify revision decisions','Prevent cross-client publication and export','Independently audit redacted operator actions','Test every page in two languages, accessibility and destination configuration','Round-trip each authorized client and revoke access','Install, upgrade and remove on clean Windows and macOS hosts','Test signed builds, revocation and pairing on both mobile OS families','Restore data and media with receipt fencing','Measure incident drills, latency and always-on delivery','Review notices, export, purge and retention policy','Replace cost assumptions with quotes and measured demand','Rehearse escalation, incident communication and resolution','Require every dependency and explicit launch authorization','Inspect matching corresponding source for a deployed revision','Simulate lost acknowledgement and prove zero unsafe replays']
journey_proofs=['Follow a working public link in both languages','Compare plan prices and limits with server catalog','Activate a new account and reject a duplicate','Claim exactly one trial and verify expiry','Reload and isolate the new workspace','Verify callback, selection, revocation and refresh','Recover a saved bilingual draft','Confirm upload, processing and retained bytes','Inspect the persisted instant and channel','Observe the worker with the browser offline','Compare actual delivery ID and operation identity','Verify durable status and no duplicated attempt','Compare provider period and totals including missing values','Accept once and reject a revoked invitation','Freeze the submitted revision and its attachments','Reject stale approval after an edit','Reconcile a sandbox receipt with the owner contract','Change tier and observe effective limits','Compare invoice amount, currency and ownership','Check access before and after cancellation','Validate complete scoped export and media','Verify removal, retention exceptions and session revocation','Switch clients and prove no draft or metric crosses scope','Audit redacted diagnosis without a second send','Reject unauthorized transfer and prevent publication before approval']
# Independent dispositions apply only to the registered test and the cited revision.
accepted={
 'CG22':'The same OAuth grant read the same revision through API, SDK, installed CLI and MCP. Cloud approval survived restart. All clients saw QUEUE and then 401 on revocation. One held dispatch, no live publishing.',
 'CG23':'Windows x64, Intel Mac and Apple Silicon clean hosts installed 0.1.0, upgraded to 0.1.1 and removed it. Separate SQLite restores and post-commit restarts retained the bilingual workspace.',
 'CJ13':'Google Business Profile and Threads contract reads in four browser profiles. Daily page boundaries, missing versus zero, prior windows, exports, tenant exclusion and replacement account totals matched.',
 'CJ22':'Deleted a local personal trial, verified retained audit and identity records, removal of draft and media, and refusal of the original session after restart.',
 'CJ21':'Downloaded both Cloud workspace archives and verified scoped records, image bytes and access denials.',
 'CJ23':'Switched between two clients in one organization, including separate drafts and measured, missing and zero counts.',
 'CG17':'Local model protocol, per-request consent and metering, atomic campaign transfer and per-revision approval. No inference quality claim.',
 'CG16':'Reconciled the confirmed-post cohort with seeded receipts and isolated worker observations. No vendor period attestation.',
 'CG02':'Four clean Cloud profiles traversed site, Next and API. No disallowed browser requests or external Node destinations were observed. Separate provider, mobile and desktop qualification remains open.',
 'CG09':'Browser and API rejected a full queue without losing the approval. Worker checks blocked claims over either channel or scheduled capacity. Applies to enforced Cloud resources only.',
 'CG03':'All three builds and services started on a clean hosted runner.',
 'CG04':'Two verified owners, single-use activation and duplicate registration denial.',
 'CG05':'Reload before enrollment, replay, returning login and one durable workspace.',
 'CG12':'PNG, JPEG and WebP input checks, image ownership, bad input, quota denial and recovery. Still images only.',
 'CJ01':'Both localized sites, actual navigation and the application handoff.',
 'CJ02':'Localized tables, trial terms and plan limits compared with the catalog and Nest quotes.',
 'CJ03':'Duplicate rejected, early login refused, activation and returning login succeeded.',
 'CJ04':'One enrollment despite replay, expired capacity denied.',
 'CJ05':'One workspace after reload and no access through the second organization.',
 'CJ07':'Saved bilingual draft recovered by identity and content after reload.',
 'CJ08':'Decoded WebP, binary digest and scoped download after restart.',
 'CJ09':'One approved instant and channel in the held queue after restart. No dispatch credit.',
 'CJ10':'Actual worker timer with no browser, a restarted database and an isolated transport. No provider delivery credit.',
 'CJ12':'Scoped history persisted across restart with no second attempt after acknowledgement loss.',
 'CJ14':'Two activated accounts, last-seat denial, single acceptance, wrong recipient and stale acceptance denial. A refreshed inbox lost brand access on revocation.',
 'CJ15':'The contributor submitted one text with an explicitly shared image. Neither the image digest nor the submitted copy could change before or after the decision.',
 'CG19':'Two workspaces owned by one account. Foreign destinations failed at creation, approval, scheduling and final consent. Archive content and download access remained scoped. No live publication.',
 'CG18':'The owner approved only the submitted text and WebP digest. Revocation cut off the contributor. The frozen submission and audit survived a database restart. No publishing authority granted.',
 'CJ16':'A second tab edited the text. The prior approval failed with conflict and the owner approved the new revision.',
 'CJ25':'Three proposals from the isolated model protocol were edited and saved together. Foreign workspace transfers and unapproved scheduling failed. Approving one draft did not approve its siblings, and editing revoked that approval.',
 'CJ24':'One redacted, audited operator lookup of a synthetic archived rejection. No new delivery and access denied after revocation.',
 'CG06':'Two brands in separate workspaces of one organization. The first contributor lost access while the other submission and audit remained independent.',
 'CG11':'Edited the Threads copy while preserving the Mastodon text and reviewed each revision separately.',
 'CG13':'A restarted worker picked up a due job. Interrupted claims and lost acknowledgements were never reclaimed.',
 'CG20':'An independent audit checked role denial, exact response fields, successful lookup count and revocation.',
 'CG21':'All 116 renders, keyboard, automated accessibility and origin configuration checks passed at 32620f82.',
 'CG25':'Two clean logical restores recovered scoped media, including the digest, and fenced stale consent or preserved a confirmed test receipt.',
 'CG32':'A restored pre-send backup after a lost acknowledgement refused reconsent, withdrawal and competing claims. Zero repeat requests. Different database identity required.',
}
def track(names,proofs,blocks):
    result=[]
    for (k,v),p in zip(names.items(),proofs,strict=True):
        state='BLOCKED_EXTERNAL' if int(k[2:]) in blocks else 'OPEN'
        item=dict(id=k,name=v,status=state,proof=p)
        if k in accepted:
            assert state=='OPEN'
            item.update(status='VERIFIED',acceptance=p,evidence=['docs/commercial/verification.md'],
                        proof=p+' · '+accepted[k]+' See the linked run records in verification.md.')
        result.append(item)
    return result
assert len(rows)==len({x['id'] for x in rows})==516
assert all(P(file).exists() for item in rows for file in item['evidence'])
assert len(set(op['id'] for a in provider_rows for op in a['operations']))==540
assert all(r['url'][len(manual):] in {p['path'] for p in docs} for r in rows if r['url'].startswith(manual)),{r['url'] for r in rows if r['url'].startswith(manual) and r['url'][len(manual):] not in {p['path'] for p in docs}}
write('matrix.json',dict(baseline='docs/master-plan-v1/register.json',rows=rows,
    gates=track(scope['gates'],gate_proofs,{8,15,24,30}),journeys=track(scope['journeys'],journey_proofs,{6,11,17,18,19,20})))
print(len(rows),'commercial rows, 32 gates, 25 journeys and',len(providers)*len(ops),'provider operation assessments')
