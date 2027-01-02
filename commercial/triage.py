"""Source triage for the RC3 incomplete cohort. Decisions are always registry-owned.

Tags identify the next review to perform, not a finding of equivalence or absence.
An anchor is an existing file to inspect, not proof the requested behavior exists.
Join by ID to execution.jsonl for full tests, acceptance wording and dependencies.
"""
from collections import Counter, defaultdict
from functools import lru_cache
from hashlib import sha256
from pathlib import Path, PurePosixPath
import re
import json

ROOT = Path(__file__).resolve().parents[1]
BASE = '3046cc3fae269cc3089ee6aa9562052589b76ee2'
SCREENS = json.loads((ROOT/'commercial/screen-review.json').read_bytes())
# Frozen baseline decisions in sorted ID order. The digest binds every ID and
# decision. A new checkout needs neither Git history nor prior generated files.
STATES = dict(V='VERIFIED', B='BLOCKED_EXTERNAL', P='PARTIAL', O='OPEN', N='NOT_STARTED')
BASE_DECISIONS = (
    'PPPPPOOOBOOOVVVPVVVPVVVOVOVVVVVVVVVVVVVVVVVVVVVVVVVVVVVPPPVOPOVVPVVVVVVPPPOPPPPP'
    'PPPPPPPPPPOOOOPPPPPPOPPPPVVPPPPPPPVVPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPP'
    'PPPPOOOPPPPPPPPPPPPPPPPPVVVOOPOVVOPOPOVOOOOOPVVPPVPVVPOOVOVPOOVPPPVPPPPPPPPOPPOO'
    'OPOOOVPVOOPOOVPOVPOPOPPPOOOOOPVVVVVPOVPVVOPOOOOOVVOVVVOVVVVOVOPPPPPPPPPPPOPOPPPP'
    'BPPPPPPOPPVVOOOOOOOOOOOVOOOOOVOVOOOOOOVOOVOOOOOOOOOOOOOOVOOVOOOOOOOOOOVVOOOOOOOO'
    'OOVOOOOOVOOPOVVOOOOOVOOOOOOOOOVOOOOOOOOOOOVOOOOOOOOOOOVOOOOOVOVOOOOOOOOOVOOPOOOO'
    'VVOOOOOOOPOOOOOOOOOVOOOOOOOOOOOPOOOVPPPNNNNNNNNPNNNNNNPPPNNPPPPPNPPPPPPPPNPPPPNP'
    'PNNNNNNNPNNNNNNPNNNNNPPPPPPPPPPNNNNPPPPPPPPNNPNNNNNPPPPPPPPPPPPBPPPPPPPPPPBBPPPP'
    'PPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPNNNNPNPNPPPNPNPNNNNPPVVVVVVVVVVV'
    'VVVVVVVVPNNPPPPNNPNNPPPPNNPPPPNPVVPPPPPPNPPPPPPPPPPPPNPPPPPPPPPPPPPPPPVVVVVPPBPP'
    'PPPPPPPPPPPPPPPPVVVPNPNPPPPPPPPPNPPPNPVPPVVVVPPNNPPPPPNPPPPNNNNNNNNNNPPVPVVPVPVP'
    'PNNNNNPVVPNPPPVPPVPPVPNNNNNNNNNNPPPNPNNNNNNNNNNNNNNNNNNNNNNNNNNNNPPPPPPPPPPNPBBB'
    'NNNNNNNNNNN'
)
BASE_DIGEST = 'cfc387f48506790607d0c08bfe1114a9fe5a6a1579d9c776073f26975ca269e2'
RC4_BASE = '2c11d6348537d4370a912ab2c8b74d8ca7f16f77'
RC4_QUEUE_SHA256 = '2e039717f5152d80eef563b8cb9de780b9f820a83ce51228f576d9c97d130e2c'
RC4_DECISIONS = (
    'PPPPPOOOBOOOVVVPVVVPVVVOVOVVVVVVVVVVVVVVVVVVVVVVVVVVVVVPPPVOPOVVPVVVVVVPPPPPPPPP'
    'PPPPPPPPPPPPOOPPPPPPOPPPPVVPPPPPPPVVPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPP'
    'PPPPPPPPPPPPPPPPPPPPPPPPVVVOPPOVVPPOPOVOOOPOPVVPPVPVVPOOVOVPOOVPPPVPPPPPPPPPPPOO'
    'OPPOOVPVVOPOOVPOVPOPOPPPOOOOOPVVVVVPOVPVVOPOOOOOVVOVVVOVVVVOVOPPPPPPPPPPPOPOPPPP'
    'BPPPPPPOPPVVOOOOOOOOPOOVPOOVOVPVOVOOOOVOVVOOOOVVVVOOOOVVVOOVVOVVOOOOOOVVOOOOOOOO'
    'OPVVPOOOVOOPOVVOPOVOVVOOOVOVOOVOVOOVVOOOOOVVOPVOOOOOVOVOVVVOVOVOOVOVOOPOVVOPVOPV'
    'VVVVPVOOPPVOVOOVOOOVOVOPVOOOOOOPVOOVPPPPPPPPPPPPPNPPPPPPPNNPPPPPPPPPPPPPPNPPPPPP'
    'PNNNNPNNPNNNNNNPNNNNNPPPPPPPPPPNNNNPPPPPPPPNNPNPNPNPPPPPPPPPPPPBPPPPPPPPPPBBPPPP'
    'PPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPNNNNPNPNPPPNPPPNPNNPPVVVVVVVVVVV'
    'VVVVVVVVPNNPPPPNNPNNPPPPNNPPPPPPVVPPPPPPNPPPPPPPPPPPPNPPPPPPPPPPPPPPPPVVVVVVPBPP'
    'PPPPPPPPPPPPPPPPVVVPNPNPPPPPPPPPNPPPNPVPPVVVVPPPNPPPPPNPPPPPPPNNNNPNNPPVPVVPVPVP'
    'PNNNNNPVVPNPPPVPPVPPVPPPPPPPPPPPPPPPPPPPPNNNNPPPPPPPPNPPPNPPNPPPPPPPPPPPPPPNPBBB'
    'NNNNNNNNNNN'
)
RC4_DIGEST = 'b1fbb5604d6ec7e65d726122d79a7117a8f147678b2935af60bac8e7fd1a77ae'

RC5_CLASSES = (
    'IMPLEMENTED_NEEDS_VERIFICATION',
    'PARTIALLY_IMPLEMENTED',
    'MISSING_IMPLEMENTATION',
    'MISSING_INTEGRATION',
    'MISSING_RUNTIME_TEST',
    'MISSING_OPERATIONAL_EVIDENCE',
    'REFERENCE_DEFECT',
    'INTENTIONAL_DIVERGENCE',
    'EXTERNAL_DEPENDENCY',
)

TEAM_MAP = {
    'planning': 'Team A — Original partial requirements (EGM04)',
    'acquisition': 'Team K — Operations and reliability (EGM01)',
    'identity': 'Team E — Integrated customer application (EGM15)',
    'security': 'Team K — Operations and reliability (EGM17)',
    'parity': 'Team A — Original partial requirements (EGM02)',
    'core': 'Team H — Native engineering (EGM13)',
    'scheduler': 'Team H — Native engineering (EGM09)',
    'migration': 'Team H — Native engineering (EGM08)',
    'media': 'Team I — AI and media (EGM12)',
    'providers': 'Team F — Provider workflows (EGM10)',
    'desktop': 'Team H — Native engineering (EGM13)',
    'server': 'Team K — Operations and reliability (EGM18)',
    'experience': 'Team J — Customer experience (EGM15)',
    'brands': 'Team E — Integrated customer application (EGM06)',
    'composer': 'Team E — Integrated customer application (EGM06)',
    'ai': 'Team I — AI and media (EGM12)',
    'developer': 'Team D — Commercial open requirements (EGM07)',
    'locale': 'Team J — Customer experience (EGM16)',
    'mobile': 'Team B — Original unstarted requirements (EGM14)',
    'operations': 'Team K — Operations and reliability (EGM18)',
    'release': 'Team K — Operations and reliability (EGM18)',
    'accounts': 'Team E — Integrated customer application (EGM07)',
    'billing': 'Team G — Billing and entitlements (EGM11)',
    'marketing': 'Team J — Customer experience (EGM15)',
    'support': 'Team C — Commercial partial requirements (EGM03)',
    'storage': 'Team I — AI and media (EGM12)',
    'analytics': 'Team C — Commercial partial requirements (EGM05)',
    'team': 'Team E — Integrated customer application (EGM06)',
    'economics': 'Team K — Operations and reliability (EGM18)',
    'extension': 'Team E — Integrated customer application (EGM06)',
}

CLASSES = {
    'A': 'implemented path needs acceptance',
    'B': 'partial implementation',
    'C': 'missing implementation or unlocated behavior',
    'D': 'component integration',
    'E': 'customer experience',
    'F': 'operational qualification',
    'G': 'external prerequisite',
    'H': 'intentional divergence',
}
# The owner designations describe roles, not claims of completed review.
UI = 'apps/frontend/src/components/commercial/'
STACK = 'commercial/stack/'
WEB = 'commercial/browser/journeys.cjs'
API = 'apps/backend/src/api/routes/commercial.routes.ts'
PAIR = STACK+'paired.py'
TOOLS = 'tools/test-agents.mjs'
# Area, implementation anchor, acceptance harness, boundary to exercise.
AREAS = {
    'planning': ('Engineering management','tools/plan.py','tools/check_start.py','Registry to source and acceptance trace'),
    'acquisition': ('Source stewardship','tools/discover.py','tools/check-extraction.py','Source manifest to restored tree and licensing record'),
    'identity': ('Identity','tools/identity_transform.py','tools/identity_test.py','Transformed code to rendered application and package'),
    'security': ('Platform security',API,'commercial/db/closure-test.cjs','Session, authorization, data retention and recovery'),
    'parity': ('Runtime compatibility', API, PAIR,'Original and retained customer workflows'),
    'core': ('Native runtime','native/src/lib.rs',TOOLS,'Retained TypeScript to local Rust behavior'),
    'scheduler': ('Job delivery','native/src/workspace.rs',PAIR,'Scheduled draft to worker to one durable receipt'),
    'migration': ('Data migration','tools/import.py','tools/check-migration.cjs','Source data to restored native store and rollback'),
    'media': ('Native media','native/src/media.rs',TOOLS,'Decoded derivative to media library and publication'),
    'providers': ('Social integrations','libraries/nestjs-libraries/src/integrations/integration.manager.ts',STACK+'channel_pair.py','Consent to worker request to receipt and metrics'),
    'desktop': ('Desktop','native/src/bin/desktop.rs','tools/desktop-check.cjs','Installed client to persistent workspace after restart'),
    'server': ('Server operations',API,'commercial/db/restore.sh','Multiple members to isolated restored data'),
    'experience': ('Customer interface','prototype/studio.ts','prototype/journey.cjs','Keyboard and responsive navigation to stored state'),
    'brands': ('Workspace controls',UI+'clients.tsx','commercial/db/clients-test.cjs','Customer access to isolated brand and approval records'),
    'composer': ('Content workflows',UI+'planner.tsx',WEB,'Editor to saved revision to calendar and channel payload'),
    'ai': ('AI integration',UI+'studio.tsx',STACK+'ai_pair.py','Consent to inference to usage ledger and recoverable draft'),
    'developer': ('Developer platform','apps/sdk/src/index.ts',STACK+'developer_pair.py','Grant to API, SDK, CLI and MCP to revocation'),
    'locale': ('Localization',UI+'console.tsx','tools/check-locales.cjs','Language choice to RTL rendering and persisted settings'),
    'mobile': ('Mobile','apps/backend/src/api/routes/auth.controller.ts',PAIR,'Device return to session and revocation'),
    'operations': ('Reliability',STACK+'health.py',STACK+'check.py','Service interruption to independent recovery and reconciliation'),
    'release': ('Release engineering','tools/ci-kit.py','.github/workflows/source-recovery.yml','Distributable source to install, upgrade and restore'),
    'accounts': ('Accounts',UI+'access.tsx',WEB,'Customer session to organization and authorized action'),
    'billing': ('Billing',UI+'subscription.tsx','commercial/payment/issuer-test.cjs','Plan selection to events, ledger and customer-visible entitlements'),
    'marketing': ('Public product','marketing/site.mjs','marketing/test.mjs','Localized public route to correct customer destination'),
    'support': ('Customer support',UI+'history.tsx',WEB,'Customer report to authorized operator and closure'),
    'storage': ('Media library',UI+'media.tsx','commercial/db/media-test.cjs','Upload to owner-scoped storage, quotas and reuse'),
    'analytics': ('Analytics','commercial/analytics/report.ts',STACK+'post_metrics.py','Provider receipt to dated customer report'),
    'team': ('Collaboration',UI+'team.tsx','commercial/db/team-test.cjs','Membership and role change to visible permissions'),
    'economics': ('Commercial operations','commercial/economics/model.py','commercial/economics/test_model.py','Measured usage to cost assumptions and scenario results'),
    'extension': ('Browser integration','extensions/local-draft/popup.js','extensions/local-draft/test.cjs','Explicit handoff to authorized editor without ambient account access'),
}
ORIGINAL = ('planning acquisition acquisition identity security parity core scheduler migration media providers '
            'desktop server experience brands composer ai developer locale mobile operations release parity '
            'parity release release').split()
COMMERCIAL = 'acquisition parity accounts billing marketing composer providers developer core operations'.split()
PRODUCT = {1:'acquisition',4:'acquisition',5:'core',6:'parity',7:'marketing',8:'accounts',9:'billing',
           10:'billing',11:'economics',12:'providers',13:'composer',14:'storage',15:'ai',16:'analytics',
           17:'team',18:'support',19:'operations',20:'core',21:'release'}
SPECIAL = {
    'PR-FUNC-1632':'extension','PR-FUNC-1602':'mobile','PR-FUNC-1617':'providers',
    'PR-FUNC-1614':'composer','CP-05-X04':'mobile','CP-05-X03':'desktop','CP-05-X05':'developer',
    'CP-20-02':'media','CP-20-04':'desktop','CP-20-07':'developer','CP-20-08':'developer',
}
EXTERNAL = {
    'PR-FUNC-1608':'Approved provider sandbox grant and consent callback',
    'PR-FUNC-1619':'Approved account and provider video receipt',
    'PR-FUNC-1620':'Approved account and provider image receipt',
    'PR-REL-3417':'Provider sandbox authorization for packaged clients',
    'CP-19-X01':'Independent always-on host with a separate recovery host',
    **{k:'Authorized physical devices, supported accounts and signed builds'
       for k in ('PR-UX-3100','PR-UX-3101','PR-UX-3102','CP-05-X04')},
}


def baseline(rows):
    keys = sorted(r['id'] for r in rows)
    pairs = list(zip(keys, BASE_DECISIONS, strict=True))
    digest = sha256(''.join(k+v+'\n' for k,v in pairs).encode()).hexdigest()
    if digest != BASE_DIGEST:
        raise ValueError('RC3 ID or baseline decision mismatch')
    return {k:STATES[v] for k,v in pairs}


def rc4_baseline(rows):
    keys = sorted(r['id'] for r in rows)
    pairs = list(zip(keys, RC4_DECISIONS, strict=True))
    digest = sha256(''.join(k+v+'\n' for k,v in pairs).encode()).hexdigest()
    if digest != RC4_DIGEST:
        raise ValueError('RC4 ID or baseline decision mismatch')
    return {k:STATES[v] for k,v in pairs}


def rc5_classify(key, status, lane, paired, source, prereqs):
    if status == 'BLOCKED_EXTERNAL' or key in EXTERNAL:
        return 'EXTERNAL_DEPENDENCY'
    if key in ('PR-FUNC-1609', 'PR-FUNC-1630'):
        return 'REFERENCE_DEFECT'
    if key in ('PR-FUNC-1627', 'PR-FUNC-1632', 'SRC-89dfffe507', 'SRC-467fddd76c'):
        return 'INTENTIONAL_DIVERGENCE'
    if key in paired['cases']:
        return 'IMPLEMENTED_NEEDS_VERIFICATION'
    if lane in ('acquisition', 'planning', 'release', 'operations', 'economics'):
        return 'MISSING_OPERATIONAL_EVIDENCE'
    if lane == 'mobile' and not (ROOT/'apps/mobile').is_dir():
        return 'MISSING_IMPLEMENTATION'
    if lane in ('providers', 'billing') and prereqs and status == 'PARTIAL':
        return 'EXTERNAL_DEPENDENCY'
    if lane in ('developer', 'brands', 'team', 'extension', 'accounts', 'composer', 'support'):
        return 'MISSING_INTEGRATION' if status in ('OPEN', 'NOT_STARTED') else 'PARTIALLY_IMPLEMENTED'
    if status in ('OPEN', 'NOT_STARTED') and not (source and source['matched']):
        return 'MISSING_IMPLEMENTATION'
    if status == 'PARTIAL' and source and source['matched']:
        return 'MISSING_RUNTIME_TEST'
    return 'PARTIALLY_IMPLEMENTED'


def review_rc5(rows, original, commercial, paired):
    prior = rc4_baseline(rows)
    titles = {item['id']:item['behavior'] for item in original['requirements']}
    titles.update({item['id']:item['capability'] for item in commercial['rows']})
    lanes = {r['id']:area(r, titles[r['id']]) for r in rows}
    token = {key:words(name) for key, name in titles.items()}
    lookup = defaultdict(set)
    for key, tokens in token.items():
        for term in tokens:
            lookup[term].add(key)
    supplements = {
        'developer': ['commercial/cli/postral.cjs','native/src/agents.rs','apps/sdk/src'],
        'billing': ['commercial/payment/prepare.cjs','commercial/payment/issuer.cjs'],
        'marketing': ['marketing/pages.mjs'],
        'experience': [UI.rstrip('/')],
        'composer': [UI+'reviews.tsx','apps/frontend/src/components/new-launch'],
        'scheduler': ['native/src/lib.rs'],
        'accounts': [UI+'team.tsx','apps/backend/src/api/routes/auth.controller.ts'],
        'operations': ['tools/bench.py'],
        'providers': ['commercial/providers/adapters.cjs'],
    }
    priority_order = {
        ('original', 'PARTIAL'): 1,
        ('commercial', 'PARTIAL'): 2,
        ('original', 'NOT_STARTED'): 3,
        ('commercial', 'OPEN'): 4,
    }
    result = []
    for r in rows:
        key = r['id']
        rc4_state = prior[key]
        if rc4_state in ('VERIFIED', 'BLOCKED_EXTERNAL'):
            continue
        title = titles[key]
        lane = lanes[key]
        _, entry, harness, boundary = AREAS[lane]
        paths = r['component']
        source = anchor([*paths, *supplements.get(lane, []), entry], title)
        if key in SCREENS:
            screen = SCREENS[key]
            source = dict(file=screen['file'], confidence='manual source review', matched=[])
            harness = screen['test']
        relevant = []
        for p in [*paths, source['file'] if source else entry]:
            if p and p not in relevant and inspect(p)[0] != 'absent':
                relevant.append(p)
        if not relevant:
            relevant = [entry]
        prereqs = prerequisites(r, lane, title)
        done = r['decision'] == 'VERIFIED'
        cls = None if done else rc5_classify(key, r['decision'], lane, paired, source, prereqs)
        if cls is not None and cls not in RC5_CLASSES:
            raise ValueError('Unknown RC5 classification ' + str(cls))
        related_orig = sorted(
            k for k in (set().union(*(lookup[t] for t in token[key])) - {key})
            if k.startswith('PR-')
        )[:4]
        owner = TEAM_MAP.get(lane, 'Team A — Original partial requirements (EGM04)')
        if r['registry'] == 'original' and rc4_state == 'NOT_STARTED' and lane not in ('core','scheduler','migration','desktop','media','ai','providers','billing','operations','release','security','server'):
            owner = 'Team B — Original unstarted requirements (EGM04)'
        elif r['registry'] == 'commercial' and rc4_state == 'OPEN' and lane not in ('providers','billing','media','ai','operations','release','core','scheduler','desktop'):
            owner = 'Team D — Commercial open requirements (EGM05)'
        result.append(dict(
            id=key,
            registry=r['registry'],
            originalRequirementIds=[key] if r['registry'] == 'original' else related_orig,
            rc4Baseline=rc4_state,
            status=r['decision'],
            priorityRank=priority_order[(r['registry'], rc4_state)],
            order=r['order'],
            layer=r['layer'],
            title=title,
            rc5Classification=cls,
            relevantSourceFiles=relevant,
            existingTestCoverage='Verified' if done else f'Harness: {harness}',
            missingBehavior=None if done else r['missingFunctionality'],
            missingIntegration=None if done else f'Verify {boundary} for {title}',
            missingVerification=None if done else r['missingEvidence'],
            dependencyChain=r['dependencies'],
            expectedCustomerResult=r['behavior'],
            acceptanceProcedure=r['tests'],
            externalPrerequisites=[] if done else prereqs,
            implementationOwner=owner,
            independentVerificationOwner='Team L — Independent verification (EGM19)',
            remoteEvidenceLocation=r['verification'] or r['record'],
            evidence=r['evidence'],
            baselineCommit=RC4_BASE,
            pairedRun=r['pairedRun'],
        ))
    if len(result) != 761:
        raise ValueError(f'Expected 761 RC5 engineering records, got {len(result)}')
    result.sort(key=lambda x: (x['priorityRank'], x['layer'], x['order'], x['id']))
    return result


def area(r, title):
    key,order = r['id'],r['order']
    if key in SPECIAL:
        return SPECIAL[key]
    if r['registry']=='original':
        return ORIGINAL[int(order[1:])]
    if key.startswith('CP-'):
        return PRODUCT[int(key[3:5])]
    if title.startswith(('public-api /','cli /','mcp /')):
        return 'developer'
    if title.startswith('self-host /') and 'provider' in title.lower():
        return 'providers'
    if key in ('DELTA-GRANT','DELTA-CANCEL'):
        return 'billing'
    if key in ('DELTA-META','DELTA-RENEW','DELTA-MOLT'):
        return 'providers'
    if key=='DELTA-ERASE':
        return 'storage'
    return COMMERCIAL[int(order[2:])-1]


@lru_cache(maxsize=2048)
def inspect(path):
    relative = PurePosixPath(path)
    if not path or relative.is_absolute() or '..' in relative.parts or '\\' in path or ':' in path:
        raise ValueError('Unsafe component path')
    item = ROOT / path
    if ROOT not in item.resolve().parents:
        raise ValueError('Component escapes project')
    if item.is_dir():
        return 'directory', ''
    if not item.is_file():
        return 'absent', ''
    content = item.read_bytes()
    if not content:
        return 'empty', ''
    if item.suffix not in {'.ts','.tsx','.cjs','.js','.mjs','.rs','.py','.sql','.html','.css'}:
        return 'metadata', ''
    return 'source', content.decode('utf8', errors='replace')


def words(value):
    return set(re.findall('[a-z][a-z0-9]{2,}', value.lower())) - {
        'the','and','for','with','support','current','original','postral','postiz','new',
        'general','public','api','cli','self','host','user','from','all','tests','other',
    }


@lru_cache(maxsize=2048)
def terms(path):
    return words(path+' '+inspect(path)[1])


@lru_cache(maxsize=128)
def expand(path):
    # Only inspect explicit application source roots. Ignore generated and
    # local build outputs so the public runner and a working checkout agree.
    if inspect(path)[0]!='directory':
        return (path,)
    if '/src/' not in path and not path.endswith('/src'):
        return ()
    return tuple(sorted(child.relative_to(ROOT).as_posix()
                        for child in (ROOT/path).rglob('*')
                        if child.suffix in ('.ts','.tsx','.rs') and child.is_file()
                        and not any(part in {'generated','dist','node_modules','target','.next'}
                                    for part in child.relative_to(ROOT).parts)))


def anchor(paths, title):
    # Prefer a named source match over shared entry points. Never infer code
    # completion from a filename, symbol occurrence, test or documentation.
    tokens = words(title)
    candidates = [p for path in paths for p in expand(path) if inspect(p)[0]=='source']
    if not candidates:
        return None
    def score(p):
        return (len(words(Path(p).stem) & tokens),len(terms(p) & tokens))
    chosen = max(candidates,key=score)
    matches=sorted(terms(chosen) & tokens)
    if not matches:
        chosen=paths[-1]
    return dict(file=chosen,matched=matches,confidence='term match' if matches else 'area fallback')


def category(key, status, lane, paired, source):
    if status=='BLOCKED_EXTERNAL':
        return 'G'
    if key=='PR-FUNC-1627':
        return 'H'
    if key in paired['cases']:
        return 'A'
    if lane in ('acquisition','planning','release','operations','economics'):
        return 'F'
    if lane in ('experience','locale','marketing'):
        return 'E'
    if lane=='mobile' and not (ROOT/'apps/mobile').is_dir():
        return 'C'
    if lane in ('migration','developer','providers','brands','billing','team','extension'):
        return 'D'
    if status in ('OPEN','NOT_STARTED') and not (source and source['matched']):
        return 'C'
    return 'B'



def prerequisites(r, lane, title):
    key = r['id']
    if key in EXTERNAL:
        return [EXTERNAL[key]]
    if lane=='providers' and (key.startswith(('PR-FUNC-23','CP-12-')) or 'sandbox' in r['behavior'].lower()):
        return ['Approved provider grant for sandbox confirmation only']
    if lane=='billing' and re.search('checkout|merchant|sandbox|payment|settlement|invoice|tax',title,re.I):
        return ['Eligible merchant sandbox for processor-specific confirmation only']
    if lane=='mobile':
        return ['Device access for platform qualification only']
    if lane=='release' and 'signing' in title.lower():
        return ['Signing authority for trusted distribution only']
    return []


def review(rows, original, commercial, paired):
    prior = baseline(rows)
    titles = {item['id']:item['behavior'] for item in original['requirements']}
    titles.update({item['id']:item['capability'] for item in commercial['rows']})
    lanes = {r['id']:area(r,titles[r['id']]) for r in rows}
    token = {key:words(name) for key,name in titles.items()}
    lookup = defaultdict(set)
    for key,tokens in token.items():
        for term in tokens:
            lookup[term].add(key)
    audit = Counter()
    result = []
    for r in rows:
        key = r['id']
        title = titles[key]
        lane = lanes[key]
        owner,entry,harness,boundary = AREAS[lane]
        if not (ROOT/harness).is_file() or inspect(entry)[0]!='source':
            raise ValueError('Review area missing source or harness for '+key)
        # Inspect every registry, including already approved and external rows.
        paths = r['component']
        stats = Counter(inspect(p)[0] for p in paths)
        if any(inspect(p)[0]=='empty' and not p.endswith(('.woff2','.ttf')) for p in paths):
            raise ValueError('Empty declared component for '+key)
        if stats['absent'] and key!='PR-FUNC-1602':
            raise ValueError('Stale component for '+key)
        if key=='PR-FUNC-1602' and any(inspect(p)[0]=='absent' and not
            p.startswith(('apps/frontend/public/auth/','apps/frontend/src/components/auth/testimonial'))
            for p in paths):
            raise ValueError('New missing authentication source')
        supplements = {
            'developer': ['commercial/cli/postral.cjs','native/src/agents.rs','apps/sdk/src'],
            'billing': ['commercial/payment/prepare.cjs','commercial/payment/issuer.cjs'],
            'marketing': ['marketing/pages.mjs'],
            'experience': [UI.rstrip('/')],
            'composer': [UI+'reviews.tsx','apps/frontend/src/components/new-launch'],
            'scheduler': ['native/src/lib.rs'],
            'accounts': [UI+'team.tsx','apps/backend/src/api/routes/auth.controller.ts'],
            'operations': ['tools/bench.py'],
            'providers': ['commercial/providers/adapters.cjs'],
        }
        source = anchor([*paths,*supplements.get(lane,[]),entry],title)
        if key in SCREENS:
            screen=SCREENS[key]
            if any(inspect(screen[k])[0]!='source' for k in ('file','test')):
                raise ValueError('Stale screen review '+key)
            source=dict(file=screen['file'],confidence='manual source review',matched=[])
            harness=screen['test']
        audit[source['confidence']]+=1
        audit['checked']+=1
        audit['emptyFontReferences']+=stats['empty']
        audit['noDeclaredComponents']+=int(not paths)
        audit['absentDeclaredPaths']+=stats['absent']
        if prior[key] in ('VERIFIED','BLOCKED_EXTERNAL'):
            continue
        tag = category(key,r['decision'],lane,paired,source)
        related = set().union(*(lookup[t] for t in token[key])) - {key}
        # Suggestions use shared topic terms. They never imply dependency or
        # transfer of credit. Prefer the matching work in the other register.
        def rank(k):
            return (-len(token[k] & token[key]), lanes[k]!=lane, k.startswith('PR-')==key.startswith('PR-'),k)
        done = r['decision']=='VERIFIED'
        original_row = r['registry']=='original'
        hint = r['implementation']
        if original_row:
            hint = 'Registered target '+hint
        elif hint.startswith('Acquired source candidate'):
            hint = 'No admitted implementation description'
        if lane=='mobile' and not (ROOT/'apps/mobile').is_dir():
            hint = 'No apps/mobile directory. Check the retained callback and device pairing separately.'
        if key in SCREENS:
            hint=SCREENS[key]['observed']
        if source['confidence']=='area fallback':
            hint+=' (manual source mapping required)'
        result.append(dict(
            id=key,registry=r['registry'],baseline=prior[key],status=r['decision'],
            order=r['order'],title=title,layer=r['layer'],
            classification=None if done else tag,triage=None if done else CLASSES[tag],
            implementation=hint,sourceAnchor=source,declaredPaths=dict(stats),
            missingBehavior=r['missingFunctionality'],
            missingIntegration=None if done else 'Confirm '+boundary+' for '+title,
            testCoverage='Check against harness before adding missing cases' if not done else 'Admitted',
            testsToVerify=[] if done else r['tests'],testEntry=harness,
            missingEvidence=r['missingEvidence'],dependencies=r['dependencies'],
            related=sorted(related,key=rank)[:4],
            externalPrerequisites=[] if done else prerequisites(r,lane,title),
            acceptance=r['behavior'],implementationOwner=owner,verificationOwner='Independent acceptance',
            evidence=r['evidence'],baselineCommit=BASE,pairedRun=r['pairedRun'],
        ))
    if len(result)!=803 or audit['checked']!=971:
        raise ValueError('Incomplete source audit or baseline cohort')
    return result,audit
