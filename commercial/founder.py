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
assert len(actions) == 10
brief = """# Founder action center

[Offline bilingual dashboard](founder-actions.html) · [Channel setup](provider-setup.md) · [Gates](readiness.md)

Each decision below is mandatory only for the indicated launch scope. Development with local fixtures may continue. No provider or payment write is authorized. Keep proof of authority, identity documents and settlement details in a restricted company record. Share only a redacted decision, scope and expiry with engineering. Use a secret manager and short-lived test grants. Never put secrets in GitHub issues, commits, dashboard fields or screenshots. Rotate test credentials after the exercise.

| Dependency | Required before | Founder decision and purpose | Remaining engineering | Cost and alternative |
| --- | --- | --- | --- | --- |
"""
for r in actions:
    brief += f"| [{r[0]}]({r[10]}) | {r[2]} | {r[4]} | {r[6]} | {r[8]} |\n"
brief += """
See [provider eligibility and request boundaries](../../commercial/payment/eligibility.md). For Saudi merchant evaluation, check [Moyasar test support](https://docs.moyasar.com/) and obtain a written eligibility decision. Confirm the actual contracting country against each provider's onboarding rules. A supported currency alone cannot establish eligibility. Also check [Android distribution](https://support.google.com/googleplay/android-developer/answer/6112435) and [Apple signing](https://developer.apple.com/support/certificates/). Support and release decisions are internal. See the [official repository](https://github.com/TheHalfmoon/Postral) for evidence only.
"""
emit("founder-actions.md", brief)

portal = {key: row for key,*row in table('providers/portals.psv',4)}
channels = json.loads((docs/'channels.json').read_bytes())['channels']
assert len(channels) == len(portal) == 36 and {c['id'] for c in channels} == portal.keys()
guide = """# Channel setup for authorized test accounts

[Founder actions](founder-actions.md) · [Interactive setup](founder-actions.html) · [Operation evidence](channels.json)

No live qualification or provider sandbox run is recorded. Each section lists the intended account, developer application, review and business checks, then the adapter's static declarations. Verify actual consent scopes and tenant eligibility at the linked portal before granting access. Conditional and dynamically requested permissions may differ. No webhook is authorized by these instructions. Configure none for the outbound test until a receiver, signature verification, replay policy and event requirements have been reviewed. Replace the origin placeholder with the exact HTTPS frontend origin. Verify callback variants for mobile and custom deployments. Leave unneeded optional keys unset. Never source this list wholesale.

Review of public documentation found [metered X access](https://docs.x.com/x-api/getting-started/pricing), [Google Business Profile prerequisites](https://developers.google.com/my-business/content/prereqs), [restricted unaudited YouTube uploads](https://developers.google.com/youtube/v3/docs/videos/insert), [TikTok posting review](https://developers.tiktok.com/doc/content-posting-api-get-started/), [Whop sandbox keys](https://dev.whop.com/) and [legacy Medium limitations](https://github.com/Medium/medium-api-docs). Other links include dynamic consoles and service entry points. Hashnode and VK portal access could not be verified. Review and fees marked unknown require first-party confirmation. Do not assume a free tier.
"""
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
    setup.append([key, url, callback, keys, channel['registered'], perms, hints])
    config = ', '.join(keys) or 'No direct adapter environment keys'
    target = '{FRONTEND_URL}'+callback if callback else 'Verify connection method before registration'
    guide += f"""
## {key}

[{account}]({url}) · [{active} adapter](../../{channel['file']}) · Live unqualified

- {channel['prerequisites']} {review}.
- Method **{method}**. {perms or hints}.
- Callback **{target}**. Follow the common webhook policy above.
- Configuration **{config}**.
- Sandbox **{sandbox}**. Cost **{cost}**.
"""
emit('provider-setup.md',guide)
template = (source/'founder.html').read_text('utf8')
emit('founder-actions.html', template.replace('/*DATA*/',json.dumps([actions,setup],ensure_ascii=False).replace('<',r'\u003c')))
