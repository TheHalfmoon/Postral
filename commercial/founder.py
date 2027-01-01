"""Render the offline founder console from public source declarations only."""
import json
from pathlib import Path
import re
import sys

docs = Path("docs/commercial")
source = Path("commercial")


def emit(name, body):
    path = docs/name
    if '--check' in sys.argv:
        if path.read_text('utf8') != body:
            raise SystemExit(f"Regenerate {path} with python commercial/founder.py")
    else:
        path.write_text(body, 'utf8', newline='\n')


def table(file, fields):
    rows = [line.split('|') for line in (source/file).read_text('utf8').splitlines()]
    assert all(len(row) == fields and all(row) for row in rows)
    assert len({r[0] for r in rows}) == len(rows)
    return rows


actions = table('founder.psv', 11)
# Ordered by what unlocks account, payment and deployment qualification first.
links = {
    'Social accounts':'PR-FUNC-1608 PR-REL-3417 CP-12-21 CG10 CG14 CG15',
    'Legal entity':'CP-09-X01 CP-19-17 CP-19-18 CG27 CG31',
    'Payment eligibility':'CP-09-X01 CP-09-21 CG07 CG08',
    'Domain':'CP-05-X01 CP-12-22 CG10 CG30',
    'Hosting':'CP-19-X01 CP-19-X02 CG26 CG28',
    'Transactional email':'CP-08-02 CP-08-04 CG04 CG30',
    'Support':'CP-18-12 CP-18-13 CG29',
    'Release authorization':'CP-05-X01 CG27 CG30 CG31',
    'Mobile distribution':'CP-05-X04 PR-UX-3100 PR-UX-3101 PR-UX-3102 CG24',
    'Application signing':'CP-05-X03 CP-05-X04 CG23 CG24 CG30',
}
assert len(actions)==len(links)==10 and set(links)=={r[0] for r in actions}
actions.sort(key=lambda r:list(links).index(r[0]))
for rank,action in enumerate(actions,1):
    action.extend([links[action[0]],str(rank)])
matrix=json.loads((docs/'matrix.json').read_bytes())
ids={r['id'] for r in matrix['rows']+matrix['gates']}
ids.update(r['id'] for r in json.loads(Path(matrix['baseline']).read_bytes())['requirements'])
assert all(set(v.split())<=ids for v in links.values())
brief = """# Founder action center

[Offline bilingual dashboard](founder-actions.html) · [Channel setup](provider-setup.md) · [Gates](readiness.md)

Each decision below is mandatory only for the indicated launch scope. Development with local fixtures may continue. No provider or payment write is authorized. Keep proof of authority, identity documents and settlement details in a restricted company record. Share only a redacted decision, scope and expiry with engineering. Use a secret manager and short-lived test grants. Never put secrets in GitHub issues, commits, dashboard fields or screenshots. Rotate test credentials after the exercise.

Start with a single approved private channel and the entity decision. Payment tests depend on merchant acceptance. Domain, hosting, mail, support and release authorization apply to the hosted launch. Mobile enrollment and binary signing can wait until those distributions are selected. Optional providers can remain disabled. The numbers give an order of work, not permission to spend.

For identity and payout review use the selected processor's private application. No universal entity registration portal exists. For hosting use an infrastructure administrator restricted to the test project. Use [ICANN's registrar directory](https://www.icann.org/en/accredited-registrars) to choose a registrar and delegate DNS editing for the chosen zone only. For [email enrollment](https://aws.amazon.com/ses/), authorize a verified test sender and restrict trial recipients. For internal support and release decisions record the accountable owner privately. No vendor account is required for either decision.

| Dependency | Required before | Founder decision and purpose | Remaining engineering | Cost and alternative |
| --- | --- | --- | --- | --- |
"""
for r in actions:
    brief += f"| {r[12]}. [{r[0]}]({r[10]}) · {r[11]} | {r[2]} | {r[4]} | {r[6]} | {r[8]} |\n"
brief += """
See [provider eligibility and request boundaries](../../commercial/payment/eligibility.md). For Saudi merchant evaluation, check [Moyasar test support](https://docs.moyasar.com/) and obtain a written eligibility decision. Confirm the actual contracting country against each provider's onboarding rules. A supported currency alone cannot establish eligibility. Also check [Android distribution](https://support.google.com/googleplay/android-developer/answer/6112435) and [Apple signing](https://developer.apple.com/support/certificates/). Support and release decisions are internal. See the [official repository](https://github.com/TheHalfmoon/Postral) for evidence only.
"""
emit("founder-actions.md", brief)

portal = {key: row for key,*row in table('providers/portals.psv',4)}
paired = json.loads(Path('evidence/P05/paired.json').read_bytes())
batch = paired['supporting']['controlledChannels']
threads = paired['supporting']['controlledDelivery']
assert batch['grants']=='synthetic' and threads['provider']=='threads'
assert threads['states']==['QUEUE','PUBLISHED'] and threads['receipt'] and threads['url']
assert set(batch['results'])==set(batch['requests']) and 'threads' not in batch['results']
for proof in (threads,batch):
    assert proof['foreign']==404 and proof['transport']=='offline' and proof['workerRetries']==0
isolated = dict(batch['requests'],threads=threads['calls'])
assert all(r['receipt'] and r['url'] for r in batch['results'].values())
qualification = []
channels = json.loads((docs/'channels.json').read_bytes())['channels']
assert len(channels) == len(portal) == 36 and {c['id'] for c in channels} == portal.keys()
guide = """# Channel setup for authorized test accounts

[Founder actions](founder-actions.md) · [Interactive setup](founder-actions.html) · [Operation evidence](channels.json)

No live qualification or provider sandbox run is recorded. Each section lists the intended account, developer application, review and business checks, then the adapter's static declarations. Verify actual consent scopes and tenant eligibility at the linked portal before granting access. Conditional and dynamically requested permissions may differ. No webhook is authorized by these instructions. Configure none for the outbound test until a receiver, signature verification, replay policy and event requirements have been reviewed. Replace the origin placeholder with the exact HTTPS frontend origin. Verify callback variants for mobile and custom deployments. Leave unneeded optional keys unset. Never source this list wholesale.

Review of public documentation found [metered X access](https://docs.x.com/x-api/getting-started/pricing), [Google Business Profile prerequisites](https://developers.google.com/my-business/content/prereqs), [restricted unaudited YouTube uploads](https://developers.google.com/youtube/v3/docs/videos/insert), [TikTok posting review](https://developers.tiktok.com/doc/content-posting-api-get-started/), [Whop sandbox keys](https://dev.whop.com/) and [legacy Medium limitations](https://github.com/Medium/medium-api-docs). Other links include dynamic consoles and service entry points. Hashnode and VK portal access could not be verified. Review and fees marked unknown require first-party confirmation. Do not assume a free tier.
"""
targets = {key:'CP-12-'+str(n).zfill(2) for n,key in enumerate(
    'linkedin linkedin-page facebook instagram threads x tiktok youtube pinterest reddit bluesky mastodon discord telegram gmb wordpress medium hashnode devto'.split(),1)}
targets.update({'instagram-standalone':'CP-12-04','tiktok-business':'CP-12-07','mastodon-custom':'CP-12-12'})
setup = []
for channel in channels:
    key = channel['id']
    url, account, review = portal[key]
    assert url.startswith("https://")
    code = Path(channel['file']).read_text('utf8')
    keys = sorted(set(re.findall(r"process\??\.env\??\.([A-Z][A-Z_0-9]+)", code))
                  - {'FRONTEND_URL','DISABLE_SSRF_PROTECTION','STORAGE_PROVIDER','NODE_ENV',
                     'NEXT_PUBLIC_BACKEND_URL','NEXT_PUBLIC_UPLOAD_STATIC_DIRECTORY'})
    method = channel['connection']
    oauth = method == 'generateAuthUrl'
    scope = re.search(r'(?:OAUTH2_SCOPES|\bscopes)\s*=\s*\[([^]]*)\]', code)
    perms = ', '.join(re.findall(r"['\"]([^'\"]+)['\"]",scope[1])) if oauth and scope else ''
    callback = '/integrations/social/'+key+('/' if key=='tiktok-business' else '')
    if not oauth or callback not in code:
        callback = ''
    active = "Registered" if channel['registered'] else "Unregistered"
    sandbox = {'whop':'Sandbox documented', 'medium':'No sandbox documented by provider'}.get(key,'Unconfirmed')
    cost = 'Metered credits' if key=='x' else 'Confirm price and quota'
    hints = ", ".join(channel['fields']) or method
    calls = isolated.get(key, [])
    assert not calls or channel['registered']
    qualification.append(dict(id=key,registered=channel['registered'],source=channel['file'],
        IMPLEMENTED=channel['methodHints']['post'],ISOLATED_VERIFIED=bool(calls),
        SANDBOX_VERIFIED=False,LIVE_VERIFIED=False,offlineRequests=calls,
        evidence=('controlledDelivery' if key=='threads' else 'controlledChannels') if calls else None))
    setup.append([key, url, callback, keys, channel['registered'], perms, hints, bool(calls)])
    config = ', '.join(keys) or 'No direct adapter environment keys'
    target = '{FRONTEND_URL}'+callback if callback else 'Verify connection method before registration'
    guide += f"""
## {key}

[{account}]({url}) · [{active} adapter](../../{channel['file']}) · {"Worker receipt verified offline" if calls else "No paired worker receipt"} · Sandbox and live unqualified

- {targets.get(key,'CP-12-20')} · CP-12-21 · CP-12-25 · CG10 · CG14 · CG15. Required only to offer this channel.
- {channel['prerequisites']} {review}.
- Approve one disposable account for consent and revocation. Grant only the permissions being tested. Verify expiration, reconnection, isolated delivery, receipt ownership and dated metrics before requesting any live write. Keep credentials in the test host's secret manager. Use the offline harness until account and cost eligibility are confirmed.
- Method **{method}**. {perms or hints}.
- Callback **{target}**. Follow the common webhook policy above.
- Configuration **{config}**.
- Sandbox **{sandbox}**. Cost **{cost}**.
"""
assert {item['id'] for item in qualification if item['ISOLATED_VERIFIED']}==set(isolated)
assert len(qualification)==len({item['id'] for item in qualification})==36
emit('rc4-providers.json',json.dumps(dict(
    scope='Publishing only. IMPLEMENTED indicates a source post method. ISOLATED_VERIFIED requires an offline paired worker receipt. No end-to-end customer, consent or vendor acceptance is implied.',
    operations='channels.json',run=paired['url'],candidate=paired['candidate'],
    proof='evidence/P05/paired.json',providers=qualification),indent=2)+'\n')
emit('provider-setup.md',guide)
template = (source/'founder.html').read_text('utf8')
emit('founder-actions.html', template.replace('/*DATA*/',json.dumps([actions,setup],ensure_ascii=False).replace('<',r'\u003c')))
