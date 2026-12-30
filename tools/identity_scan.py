"""Static audit of the TypeScript fork, with optional checks of built output."""
import argparse
from collections import Counter
import json
import re
from pathlib import Path
from identity_transform import ROOTS, S01, SKIP, git

BRAND = re.compile('postiz|gitroom|جيت روم|بوستيز', re.I)
DESTINATION = re.compile(
    r'(?:postiz|gitroom)\.(?:com|co|pro)\b|github\.com/gitroomhq|'
    r'cidhffagahknaeodkplfbcpfeielnkjl|1zVZuOz0vgFE_NLumfPPj|'
    r'plugin_asdk_app_6aaaf1a529808191a2a15fde824bb013|BdsCVvEYgHU|x\.ai/bot/plugin/58737848',
    re.I,
)
KEYS = {
    'webhooks_are_a_way_to_get_notified_when_something_happens_in_postiz_via_an_http_request',
    'use_postiz_api_to_integrate_with_your_tools',
    'connect_your_mcp_client_to_postiz_to_schedule_your_posts_faster',
    'gitroom', 'faq_am_i_going_to_be_charged_by_postiz',
    'faq_to_confirm_credit_card_information_postiz_will_hold',
    'faq_can_i_trust_postiz', 'faq_can_i_trust_postiz_gitroom', 'faq_postiz_gitroom_allows_you_to_schedule_posts',
    'billing_postiz_grow_social', 'back_to_postiz', 'not_selectable_page_not_granted_to_postiz',
    'you_did_not_grant_postiz_access_to_this_page',
}
# Name, exact path suffix and legacy token. Unknown strings always fail.
CONTRACTS = [
    ('schema_comment', ('schema.prisma',), r'// the Postiz post, empty for a post published outside Postiz'),
    ('vendor', ('package.json', 'wallet.provider.tsx'), r'@postiz/wallets'),
    ('api', ('public.auth.middleware.ts', 'backend/src/main.ts'), r'x-postiz-(?:org|include-deleted)'),
    ('access', ('permissions.service.ts', 'permission.exception.class.ts', 'pricing.ts'),
     r'(?:FEATURED_BY_GITROOM|featured_by_gitroom)'),
    ('billing', ('stripe.service.ts',), r"""'gitroom'"""),
    ('billing', ('revenuecat.provider.ts',), r'com\.postiz\.mob\.pro\.yearly'),
    ('temporal', ('temporal.heartbeat.ts',), r'postiz\.heartbeatDetails'),
    ('copyright', ('agencies.service.ts',), r'Your Gitroom Limited All rights reserved\.'),
    ('vendor', ('processor.interface.ts', 'images.slides.ts', '.env.example'),
     r'postiz[-_]uploader'),
    ('mcp', ('widget.ts',), r'ui://postiz/'),
    ('agent', ('mastra.service.ts', 'mastra.store.ts', 'agent.chat.tsx', 'start.mcp.ts',
               'load.tools.service.ts', 'copilot.controller.ts'),
     r'\b(?:postiz-store|ask_postiz|postiz)\b'),
]
LOC = re.compile(r"""(['"])(?:%s)\1""" % '|'.join(sorted(KEYS)))


def classify(path, data, built=False):
    counts = Counter()
    errors = []
    if BRAND.search(path):
        errors.append((path, 0, 'filename'))
    if b'\0' in data or (not built and path.endswith(('.jpg', '.jpeg', '.png', '.ico', '.woff2'))):
        counts['binary_pending_visual_review'] += 1
        return counts, errors
    text = data.decode('utf8', 'replace')
    if path.endswith('/translation.json'):
        # Only values are display text. Check keys separately to avoid accidentally
        # masking a translated value that happens to equal an identifier.
        locale = json.loads(text)
        text = '\n'.join(
            ('' if key in KEYS else key) + ' ' + str(value)
            for key, value in locale.items()
        )
        counts['translation_keys'] += len(KEYS.intersection(locale))
    elif path.endswith(('.tsx', '.ts')) and '/services/' not in path:
        text, counts['translation_keys'] = LOC.subn('', text)
    for number, line in enumerate(text.splitlines(), 1):
        if DESTINATION.search(line):
            errors.append((path, number, 'operator destination or id'))
            continue
        if not BRAND.search(line):
            continue
        for label, suffixes, regex in CONTRACTS:
            if path.endswith(suffixes):
                line, n = re.subn(regex, '', line)
                counts[label] += n
        if BRAND.search(line):
            errors.append((path, number, 'unclassified identity'))
    return counts, errors


def check(builds):
    counts = Counter()
    errors = []
    names = git('ls-files', '-z', '--cached', '--others', '--exclude-standard',
                '--', *ROOTS).decode().split('\0')[:-1]
    for name in names:
        if name.startswith(SKIP):
            counts['extension_out_of_scope'] += 1
            continue
        path = Path(name)
        if not path.is_file():
            errors.append((name, 0, 'missing file'))
            continue
        counts['sources'] += 1
        totals, issues = classify(name, path.read_bytes())
        counts.update(totals)
        errors.extend(issues)
    for folder in builds:
        if not folder.is_dir():
            raise FileNotFoundError(folder)
        for path in folder.rglob('*'):
            if path.is_file() and not path.is_symlink() and path.suffix in (
                    '.js', '.mjs', '.cjs', '.html', '.css', '.svg', '.json'):
                counts['built_text_files'] += 1
                totals, issues = classify(str(path.relative_to(folder)), path.read_bytes(), True)
                counts.update(totals)
                errors.extend(issues)
    if not counts['sources']:
        raise RuntimeError('No application files found')
    return {'baseline': 'fac8de3eda2c79babfba1e962f0e4730479120e7', 'tree': S01, 'counts': counts, 'issues': errors}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--built', type=Path, action='append', default=[])
    report = check(parser.parse_args().built)
    print(json.dumps(report, indent=2))
    raise SystemExit(1 if report['issues'] else 0)
