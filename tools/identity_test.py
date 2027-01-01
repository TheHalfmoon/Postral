"""Run from the repository root with python -B tools/identity_test.py."""
import json
from pathlib import Path
import re
import unittest

from identity_scan import check, classify
from identity_transform import ASSETS, S01, git, plan


class Identity(unittest.TestCase):
    def test_regressions(self):
        for path, text in [
            ('src/page.tsx', b'Hello, Postiz'),
            ('src/register.tsx', b'https://other.gitroom.com'),
            ('src/new.ts', b"'@postiz/wallets'"),
            ('src/translation.json', b'{"gitroom":"Gitroom"}'),
            ('src/translation.json', b'{"ok":"https://postiz.com"}'),
            ('dist/bundle.js', b'1zVZuOz0vgFE_NLumfPPj'),
            ('public/postiz.svg', b'<svg/>'),
            ('src/stripe.service.ts', b"'gitroom' and 'Postiz'"),
        ]:
            with self.subTest(path=path):
                self.assertTrue(classify(path, text)[1])
        self.assertFalse(classify('src/stripe.service.ts', b"service: 'gitroom'")[1])

    def test_replay(self):
        _, changes = plan()
        for path, expected in changes.items():
            with self.subTest(path=path):
                if expected is None:
                    self.assertFalse(Path(path).exists())
                else:
                    self.assertEqual(Path(path).read_bytes(), expected)

    def test_no_legacy_connections(self):
        report = check([])
        self.assertEqual([], report['issues'])
        self.assertGreater(report['counts']['sources'], 950)

    def test_payment_script_is_lazy(self):
        # The default Stripe entry point injects a script even on import.
        for path in Path('apps/frontend/src').rglob('*.ts*'):
            for line in path.read_text(encoding='utf8').splitlines():
                if "'@stripe/stripe-js'" in line or '"@stripe/stripe-js"' in line:
                    self.assertTrue(line.strip().startswith('import type '), path)

    def test_protected_surfaces(self):
        for path in ['LICENSE', 'ICLA.md', 'CCLA.md', 'pnpm-lock.yaml',
                     'apps/extension']:
            self.assertFalse(git('diff', '--name-only', S01, '--', path), path)
        schema = 'libraries/nestjs-libraries/src/database/prisma/schema.prisma'
        current = Path(schema).read_bytes()
        field = b'  intervalMinutes Int          @default(60)\n'
        self.assertEqual(current.count(field), 1)
        self.assertEqual(current.replace(field, b''), git('show', S01 + ':' + schema))
        for path in ['.github', '.coderabbit.yaml']:
            self.assertEqual(git('rev-parse', S01 + ':' + path),
                             git('rev-parse', 'HEAD:reference/automation/' + path))
        packages = ['package.json', 'apps/backend/package.json', 'apps/frontend/package.json',
                    'apps/sdk/package.json', 'apps/orchestrator/package.json', 'apps/commands/package.json']
        for name in packages:
            before = json.loads(git('show', S01 + ':' + name))
            after = json.loads(Path(name).read_bytes())
            for field in ('dependencies', 'devDependencies', 'peerDependencies', 'license', 'author'):
                self.assertEqual(before.get(field), after.get(field))
        self.assertTrue(json.loads(Path('apps/sdk/package.json').read_bytes())['private'])

    def test_mark(self):
        preview = Path('apps/frontend/src/app/(app)/(preview)/p/[id]/page.tsx').read_text('utf8')
        self.assertIn('>Postral</span>', preview)
        self.assertIn('alt={post[0].integration.name}', preview)
        self.assertIn('<bdi>{post[0].integration.name}</bdi>', preview)
        self.assertIn('<bdi dir="ltr">@{post[0].integration.profile}</bdi>', preview)
        style = Path('apps/frontend/src/app/global.scss').read_text('utf8')
        self.assertIn("[dir='ltr']:not(bdi):not(time)", style)
        self.assertNotIn('M24.9659 30.4263', preview)
        icon = Path(ASSETS + 'logo.svg').read_bytes()
        self.assertEqual(icon, git('show', 'postral-plan-public-v1:prototype/icon.svg'))
        self.assertEqual(Path(ASSETS + 'favicon.ico').read_bytes()[:4], b'\x00\x00\x01\x00')
        self.assertEqual(Path(ASSETS + 'favicon.png').read_bytes()[:4], b'\x89PNG')

    def test_local_defaults(self):
        env = Path('.env.example').read_text('utf8')
        self.assertIn('POSTRAL_GENERIC_OAUTH="false"', env)
        self.assertIn('NEXT_TELEMETRY_DISABLED="1"', env)
        self.assertIn('http://localhost:3000', Path('apps/sdk/src/index.ts').read_text('utf8'))
        for name in ('docker-compose.yaml', 'docker-compose.dev.yaml'):
            data = Path(name).read_text('utf8')
            self.assertNotRegex(data, r'(?im)^\s*-\s*["\x27]?\d+:\d+')
            self.assertNotIn('ghcr.io/gitroomhq/', data)
        self.assertIn('pull_policy: never', Path('docker-compose.yaml').read_text('utf8'))

    def test_locales(self):
        base = 'libraries/react-shared-libraries/src/translation/locales'
        locales = list(Path(base).glob('*/translation.json'))
        self.assertEqual(len(locales), 16)
        for path in locales:
            before = json.loads(git('show', S01 + ':' + path.as_posix()))
            after = json.loads(path.read_bytes())
            self.assertTrue(set(before) - set(after) <= {
                'faq_postiz_gitroom_is_proudly_open_source', 'join_10000_entrepreneurs_who_use_postiz',
                'billing_entrepreneurs_count', 'chat_onboarding_description',
            })
            added = {'webhook_test_accepted', 'webhook_test_unconfirmed', 'feed_interval_minutes', 'feed_change_unconfirmed'} if path.parent.name in ('ar','en') else set()
            self.assertEqual(set(after) - set(before), added)
            for key in added:
                self.assertTrue(after[key].strip())
                self.assertNotIn('{{', after[key])
            for k, v in after.items():
                if k in added:
                    continue
                if isinstance(v, str):
                    self.assertEqual(re.findall(r'{{.*?}}', before[k]), re.findall(r'{{.*?}}', v))


if __name__ == '__main__':
    unittest.main(verbosity=2)
