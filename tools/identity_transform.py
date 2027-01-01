"""Replay P03 and P04 on the exact, unmodified application tree at S01."""
from __future__ import annotations

import hashlib
import json
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory

S01 = '6f77abbb596cc4581063bd4926987b94f358d8b0'
ROOTS = ('apps', 'libraries', 'package.json', 'tsconfig.base.json', '.env.example',
         'docker-compose.dev.yaml', 'docker-compose.yaml', '.dockerignore', 'Dockerfile.dev')
WEB = 'apps/frontend/src/'
ASSETS = 'apps/frontend/public/'
NEST = 'libraries/nestjs-libraries/src/'
SKIP = ('apps/extension/',)
REMOVED = {
    ASSETS + 'postiz.svg', ASSETS + 'postiz-text.svg', ASSETS + 'postiz-fav.png',
    WEB + 'components/auth/testimonial.tsx',
    WEB + 'components/auth/testimonial.component.tsx',
    'libraries/react-shared-libraries/src/helpers/testomonials.tsx',
}


def git(*args):
    return subprocess.check_output(['git', *args])


def pinned():
    if git('rev-parse', 'postral-plan-public-v1~1^{tree}').decode().strip() != S01:
        raise RuntimeError('S01 source tree mismatch')
    files = git('ls-tree', '-r', '-z', S01, '--', *ROOTS).split(b'\0')[:-1]
    with subprocess.Popen(['git', 'cat-file', '--batch'], stdout=subprocess.PIPE,
                          stdin=subprocess.PIPE) as proc:
        for row in files:
            info, raw = row.split(b'\t', 1)
            name = raw.decode()
            if name.startswith(SKIP):
                continue
            proc.stdin.write(info.split()[2] + b'\n')
            proc.stdin.flush()
            n = int(proc.stdout.readline().split()[2])
            data = proc.stdout.read(n)
            if proc.stdout.read(1) != b'\n':
                raise RuntimeError('Interrupted Git read')
            yield name, data
        proc.stdin.close()
        if proc.wait():
            raise RuntimeError('Git read failed')


def brand(s):
    for old, new in [('Postiz', 'Postral'), ('GitRoom', 'Postral'),
                     ('Gitroom', 'Postral'), ('POSTIZ_', 'POSTRAL_')]:
        s = s.replace(old, new)
    return s


def translation(s):
    # Keep keys and interpolation intact and explicitly discard unverified claims.
    items = json.loads(s)
    edits = {}
    for key, value in items.items():
        if not isinstance(value, str):
            continue
        if key in ('faq_postiz_gitroom_is_proudly_open_source',
                   'join_10000_entrepreneurs_who_use_postiz',
                   'billing_entrepreneurs_count', 'chat_onboarding_description'):
            edits[key] = None
            continue
        replacement = brand(value)
        if key == 'gitroom':
            replacement = 'Postral'
        if replacement != value:
            edits[key] = replacement

    def edit(match):
        key = match.group(1)
        if key not in edits:
            return match.group(0)
        if edits[key] is None:
            return ''
        return f'{match.group(0).split(chr(34))[0]}"{key}": {json.dumps(edits[key], ensure_ascii=False)}' + match.group(2)

    result = re.sub(r'^ +"([^"]+)": .*?(,?\n)', edit, s, flags=re.M)
    expected = {k: edits.get(k, v) for k, v in items.items() if k not in edits or edits[k] is not None}
    if json.loads(result) != expected:
        raise ValueError('Locale formatting drifted')
    return result


# Reviewed spans in immutable S01 blobs, inclusive. These cannot run on other revisions.
# Use private configuration for optional services and keep licensing/billing checks.
PANELS = {
    'app/(app)/(preview)/p/[id]/page.tsx': [
        (73, 98, '            <span dir="ltr" className="text-2xl font-bold tracking-tight">Postral</span>'),
    ],
    'app/(app)/auth/layout.tsx': [
        (6, 6, ''),
        (32, 40, '''        <aside className="hidden lg:flex flex-1 items-center justify-center rounded-xl bg-[#123435]">
          <img src="/logo.svg" width={192} height={192} alt="Postral" />
        </aside>'''),
    ],
    'app/(app)/layout.tsx': [
        (13, 13, ''),
        (33, 35, '''  const analyticsDomain = process.env.POSTRAL_ANALYTICS_DOMAIN;
  const Plausible = analyticsDomain
    ? PlausibleProvider
    : ({ children }: { children: ReactNode; domain: string }) => <>{children}</>;'''),
        (39, 39, '''        {process.env.POSTRAL_CLOUD_PREVIEW === '1' && (
          <link rel="manifest" href="/postral.webmanifest" />
        )}
        <link rel="icon" href="/favicon.ico" sizes="any" />'''),
        (40, 40, '        {!!analyticsDomain && !!process.env.DATAFAST_WEBSITE_ID && ('),
        (43, 43, '            data-domain={analyticsDomain}'),
        (73, 73, '          dub={!!process.env.NEXT_PUBLIC_POSTRAL_DUB_DOMAIN}'),
        (107, 109, "            <Plausible domain={analyticsDomain || ''}>"),
    ],
    'components/auth/register.tsx': [
        (261, 261, '''              {process.env.NEXT_PUBLIC_POSTRAL_TERMS_URL && process.env.NEXT_PUBLIC_POSTRAL_PRIVACY_URL && (
              <div className="text-[12px]">'''),
        (268, 268, '                  href={process.env.NEXT_PUBLIC_POSTRAL_TERMS_URL}'),
        (277, 277, '                  href={process.env.NEXT_PUBLIC_POSTRAL_PRIVACY_URL}'),
        (284, 284, '              </div>)}'),
    ],
    'components/billing/faq.component.tsx': [
        (33, 40, """      description: t('postral_source',
        'Postral is open source. Ask your administrator for the source and build instructions for this installation.'
      ),"""),
    ],
    'components/billing/first.billing.component.tsx': [
        (120, 134, ''),
        (162, 178, '''          Postral
        </div>'''),
    ],
    'components/new-layout/billing.after.tsx': [(24, 28, '          Postral<br />')],
    'components/layout/chrome.extension.component.tsx': [
        (4, 4, '  if (!billingEnabled || !process.env.NEXT_PUBLIC_POSTRAL_EXTENSION_URL) {'),
        (9, 9, '      href={process.env.NEXT_PUBLIC_POSTRAL_EXTENSION_URL}'),
    ],
    'components/launches/add.provider.component.tsx': [
        (290, 290, '        {process.env.NEXT_PUBLIC_POSTRAL_EXTENSION_URL && <Button'),
        (295, 295, '              process.env.NEXT_PUBLIC_POSTRAL_EXTENSION_URL,'),
        (302, 302, '        </Button>}'),
    ],
    'components/layout/dubAnalytics.tsx': [
        (9, 9, '  if (!dub || !process.env.NEXT_PUBLIC_POSTRAL_DUB_DOMAIN) return null;'),
        (13, 13, '        refer: process.env.NEXT_PUBLIC_POSTRAL_DUB_DOMAIN,'),
    ],
    'components/public-api/public.component.tsx': [
        (23, 39, """// Directory entries require separate registration by the installer.
export const mcpConnectorUrls = {
  Claude: process.env.NEXT_PUBLIC_POSTRAL_CLAUDE_URL,
  ChatGPT: process.env.NEXT_PUBLIC_POSTRAL_CHATGPT_URL,
  Cursor: process.env.NEXT_PUBLIC_POSTRAL_CURSOR_URL,
  'Grok Bot': process.env.NEXT_PUBLIC_POSTRAL_GROK_URL,
} as const;

export const chatOnlyMcpClients = {
  'Grok Bot': 'Use a client that supports a custom MCP server URL.',
} as const;"""),
        (94, 94, "      hint: 'Keep your API key private.',"),
        (319, 319, '  const officialConnectors = Object.values(mcpConnectorUrls).every(Boolean);'),
        (575, 603, """// No third-party install command is shipped as a Postral package.
export const localCliSteps: { label: string; code: string }[] = [];
const ciCliSteps = localCliSteps;"""),
        (808, 815, ''),
        (917, 917, '          {localCliSteps.length > 0 && <CliSection apiKey={user.publicApi} />}'),
    ],
    'components/onboarding/onboarding.modal.tsx': [
        (313, 314, '  const officialConnectors = Object.values(mcpConnectorUrls).every(Boolean);'),
        (361, 361, "              'Use a client that supports a custom MCP server URL.'"),
        (639, 639, '            {cliCommands.length > 0 && cliSection}'),
        (716, 739, '''      <div className="flex flex-1 flex-col items-center justify-center gap-6">
        <img src="/logo.svg" width={96} height={96} alt="Postral" />
        <h2 className="text-2xl font-semibold">Postral</h2>
      </div>'''),
    ],
}

PANELS.update({
    'components/layout/top.menu.tsx': [
        (184, 184, """      path: process.env.NEXT_PUBLIC_POSTRAL_AFFILIATE_URL || '',
      hide: !process.env.NEXT_PUBLIC_POSTRAL_AFFILIATE_URL,"""),
    ],
    'components/layout/chatbase.component.tsx': [
        (78, 78, '''      if (!process.env.NEXT_PUBLIC_POSTRAL_CHATBASE_ID) return;
      script.id = process.env.NEXT_PUBLIC_POSTRAL_CHATBASE_ID;'''),
    ],
})


def draft_guard(name, text):
    """Apply the opt-in draft protocol to reviewed spans after namespace rewriting."""
    def edit(old, new):
        nonlocal text
        if text.count(old) != 1:
            raise RuntimeError('Draft guard overlay drift in ' + name)
        text = text.replace(old, new)

    base = 'libraries/nestjs-libraries/src/'
    if name == base + 'dtos/posts/create.post.dto.ts':
        edit('export class CreatePostDto {', '''export class CreatePostDto {
  // Echo the editor's posts[0].updatedAt together with posts[0].group.
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  expectedVersion?: string;
''')
    elif name == base + 'database/prisma/posts/posts.service.ts':
        edit('    const postList = [];\n    const batchId = uuidv4();', '''    if (body.expectedVersion !== undefined) {
      const input = body.posts?.[0];
      if (
        body.type !== 'draft' ||
        body.shortLink ||
        body.posts?.length !== 1 ||
        input?.value?.length !== 1 ||
        !input.value[0]?.id ||
        !input.group ||
        !input.integration?.id ||
        typeof body.expectedVersion !== 'string' ||
        !Number.isFinite(Date.parse(body.expectedVersion)) ||
        new Date(body.expectedVersion).toISOString() !== body.expectedVersion
      ) {
        throw new BadRequestException(
          'Provide one existing draft, its group and ISO version with short links disabled.'
        );
      }
    }
    const postList = [];
    const batchId = uuidv4();''')
        edit('        keepGroup,\n        batchId\n', '''        keepGroup,
        batchId,
        body.expectedVersion
''')
        edit("      if (body.type !== 'update') {\n        this.startWorkflow(", """      // A guarded edit only changes an existing DRAFT. Workflow cleanup
      // here could terminate a newer schedule committed after the edit.
      if (body.expectedVersion === undefined && body.type !== 'update') {
        this.startWorkflow(""")
        edit('        postId: posts[0].id,\n        integration: post.integration.id,', '''        postId: posts[0].id,
        integration: post.integration.id,
        ...(body.expectedVersion !== undefined
          ? { version: posts[0].updatedAt.toISOString(), group: posts[0].group }
          : {}),''')
    elif name == base + 'database/prisma/posts/posts.repository.ts':
        edit("import { Injectable } from '@nestjs/common';", """import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';""")
        edit("_post: PrismaRepository<'post'>", "_post: PrismaRepository<'post' | '$transaction'>")
        method = Path(__file__).with_name('draft-guard.txt').read_text('utf8')
        edit('  async createOrUpdatePost(', method.rstrip() + '\n\n  async createOrUpdatePost(')
        edit('    batchId?: string\n  ) {\n    const posts: Post[] = [];', '''    batchId?: string,
    expectedVersion?: string
  ) {
    if (expectedVersion !== undefined) {
      if (
        state !== 'draft' ||
        !orgId ||
        !body.integration?.id ||
        !body.group ||
        body.value?.length !== 1 ||
        !body.value[0]?.id
      ) {
        throw new BadRequestException('A guarded edit requires one existing draft.');
      }
      return this.editDraft(orgId, date, body, tags, inter, keepGroup, expectedVersion);
    }
    const posts: Post[] = [];''')
    return text


def rewrite(name, s):
    if name == 'libraries/nestjs-libraries/src/integrations/social/youtube.provider.ts':
        legacy = "    if ((firstItems?.[0]?.path?.indexOf?.('mp4') ?? -1) === -1) {"
        if s.count(legacy) != 1:
            raise RuntimeError('Review YouTube media validation before replay')
        guard = Path(__file__).with_name('youtube-validation.txt').read_text('utf8').rstrip()
        s = s.replace(legacy, guard)
    if name == 'apps/frontend/next.config.js':
        s = s.replace('const nextConfig = {', "const nextConfig = {\n  // The Node entry point loads jsdom's stylesheet relative to its own installation.\n  serverExternalPackages: ['isomorphic-dompurify'],")
        s = s.replace('productionBrowserSourceMaps: true,', "productionBrowserSourceMaps: process.env.POSTRAL_ENABLE_SENTRY_BUILD === '1',")
        s = s.replace('    if (!dev) {', "    if (process.env.POSTRAL_LOW_MEMORY === '1') {\n      config.parallelism = 12;\n      config.cache = false;\n    }\n    if (!dev && process.env.POSTRAL_ENABLE_SENTRY_BUILD === '1') {")
        s = s.replace('export default withSentryConfig(', "export default process.env.POSTRAL_ENABLE_SENTRY_BUILD !== '1' ? nextConfig : withSentryConfig(")
        s = s.replace("    proxyTimeout: 90_000,", "    ...(process.env.POSTRAL_LOW_MEMORY === '1' ? { cpus: 1, webpackMemoryOptimizations: true } : {}),\n    proxyTimeout: 90_000,")
    if name == 'apps/commands/src/tasks/agent.run.ts':
        # Apply the approved baseline repair after the operator rename.
        assert ".createGraph('hello', true)" in s
        return Path(__file__).with_name('command-repair.txt').read_text('utf8')
    if name.endswith('/translation.json'):
        return translation(s)
    if name.endswith('package.json'):
        old = json.loads(s)['name']
        new = old.replace('gitroom', 'postral').replace('postiz', 'postral')
        s = s.replace(f'"name": "{old}"', f'"name": "{new}"', 1)
        if name == 'package.json':
            s = s.replace('"publish-sdk": "pnpm run --filter ./apps/sdk publish"',
                          '"build:sdk": "pnpm --dir apps/sdk run build"')
            s = s.replace(' --filter ./apps/extension --filter ./apps/orchestrator',
                          ' --filter ./apps/orchestrator')
        if name == 'apps/sdk/package.json':
            s = s.replace('"version":', '"private": true,\n  "version":', 1)
            s = s.replace('"publish": "tsup && pnpm publish --access public"', '"build": "tsup"')
        return s
    if name == 'apps/sdk/README.md':
        return """# Postral Node SDK

Build the private workspace package with `pnpm --dir apps/sdk run build`.
The default API origin is `http://localhost:3000`. Pass the origin of your own
backend as the second argument when deployed elsewhere.

```typescript
import Postral from '@postral/node';
const client = new Postral(apiKey, apiOrigin);
```

""" + brand('\n'.join(s.splitlines()[17:22])) + '\n'
    if name == '.env.example':
        s = s[s.index('# === Required Settings'):]
        s = s.replace('postiz-user:postiz-password', 'postral-local:postral-local-pwd')
        s = s.replace('postiz-db-local', 'postral-db-local')
        s = re.sub(r'^NEXT_PUBLIC_POSTIZ_OAUTH_LOGO_URL=.*$', 'NEXT_PUBLIC_POSTRAL_OAUTH_LOGO_URL=""', s, flags=re.M)
        s = re.sub(r'^POSTIZ_OAUTH_([A-Z_]*URL)=.*$', r'POSTRAL_OAUTH_\1=""', s, flags=re.M)
        return brand(s) + """
# Optional Postral services. Leave empty to disable. Rebuild for NEXT_PUBLIC values.
POSTRAL_ANALYTICS_DOMAIN=""
POSTRAL_AGENCY_ADMIN_EMAIL=""
POSTRAL_REVIEW_URL=""
NEXT_PUBLIC_POSTRAL_DUB_DOMAIN=""
NEXT_PUBLIC_POSTRAL_CHATBASE_ID=""
NEXT_PUBLIC_POSTRAL_TERMS_URL=""
NEXT_PUBLIC_POSTRAL_PRIVACY_URL=""
NEXT_PUBLIC_POSTRAL_AFFILIATE_URL=""
NEXT_PUBLIC_POSTRAL_EXTENSION_URL=""
NEXT_PUBLIC_POSTRAL_CLAUDE_URL=""
NEXT_PUBLIC_POSTRAL_CHATGPT_URL=""
NEXT_PUBLIC_POSTRAL_CURSOR_URL=""
NEXT_PUBLIC_POSTRAL_GROK_URL=""
NEXT_TELEMETRY_DISABLED="1"
"""
    if name == 'docker-compose.dev.yaml':
        s = brand(s).replace('postiz-', 'postral-')
        return s.replace('admin@admin.com', 'admin@postral.invalid')
    if name == '.dockerignore':
        return s.replace('**/LICENSE', '!LICENSE\n!ICLA.md\n!CCLA.md') + """
**/.env
**/.env.*
**/uploads
**/*.pem
**/*.key
**/*.log
**/*.db
**/*.sqlite*
**/__pycache__
native
apps/extension
tools
prototype
docs
evidence
"""
    if name == 'Dockerfile.dev':
        s = s.replace('ENV NEXT_PUBLIC_VERSION=', 'ENV NEXT_TELEMETRY_DISABLED=1\nENV NEXT_PUBLIC_VERSION=')
        return s.replace('RUN pnpm install\n', '''RUN pnpm install --frozen-lockfile --ignore-scripts
RUN pnpm exec prisma generate --schema libraries/nestjs-libraries/src/database/prisma/schema.prisma
''')
    if name == 'docker-compose.yaml':
        s = brand(s).replace('postiz', 'postral')
        s = s.replace('    image: ghcr.io/gitroomhq/postral-app:latest',
                      '''    image: localhost/postral:engineering
    pull_policy: never
    build:
      context: .
      dockerfile: Dockerfile.dev''')
        s = s.replace("      JWT_SECRET: 'random string that is unique to every install - just type random characters here!'",
                      '''      JWT_SECRET: "${JWT_SECRET:?Set a unique JWT_SECRET in your private environment}"
      NEXT_TELEMETRY_DISABLED: "1"''')
        s = s.replace("'4007:5000'", "'127.0.0.1:4007:5000'")
        s = s.replace("NEXT_PUBLIC_UPLOAD_DIRECTORY:", "NEXT_PUBLIC_UPLOAD_STATIC_DIRECTORY:")
        s = s.replace('  spotlight:\n', '  spotlight:\n    profiles: ["diagnostics"]\n')
        s = re.sub(r'^      # NEXT_PUBLIC_POSTRAL_OAUTH_LOGO_URL: .*$', "      # NEXT_PUBLIC_POSTRAL_OAUTH_LOGO_URL: ''", s, flags=re.M)
        return s.replace('    name: temporal-network', '    name: postral-temporal-network')
    if name.endswith('new-layout/logo.tsx'):
        return """'use client';

export const Logo = () => (
  <img src="/logo.svg" alt="Postral" width={60} height={60} className="mt-[8px] min-w-[60px] min-h-[60px]" />
);
"""
    if name.endswith('ui/logo-text.component.tsx'):
        return """export const LogoTextComponent = () => (
  <span className="inline-flex items-center gap-2 text-2xl font-bold tracking-tight" dir="ltr">
    <img src="/logo.svg" alt="" width={33} height={33} />
    Postral
  </span>
);
"""
    if name.endswith(('.swcrc', 'tsconfig.base.json')):
        return s.replace('"@gitroom/', '"@postral/').replace('/Users/nevodavid/Projects/gitroom', '../..')
    if not name.endswith(('.ts', '.tsx', '.js', '.mjs')):
        return s
    if name.startswith(WEB):
        lines = s.splitlines(keepends=True)
        for start, end, replacement in reversed(PANELS.get(name[len(WEB):], [])):
            lines[start-1:end] = [replacement + '\n'] if replacement else []
        s = ''.join(lines)
        if name == WEB + 'app/global.scss':
            s = s.replace("html[dir='rtl'] [dir='ltr'] {", "html[dir='rtl'] [dir='ltr']:not(bdi):not(time) {")
        if name.endswith('/preview/comments.components.tsx'):
            s = s.replace("t('post', 'Post')", "t('add_comment', 'Add comment')")
        if name.endswith('/(preview)/p/[id]/page.tsx'):
            s = s.replace('@{post[0].integration.profile}', '<bdi dir="ltr">@{post[0].integration.profile}</bdi>')
            s = re.sub(r'(?m)^(\s+)\{post\[0\]\.integration\.name\}$', r'\1<bdi>{post[0].integration.name}</bdi>', s)
            s = re.sub(r"import \{ getT \} from [^;]+;", """import { cookies } from 'next/headers';
import { cookieName, fallbackLng, languages } from '@postral/react/translation/i18n.config';
import { PreviewLocale } from '@postral/frontend/components/preview/preview.comments.context';""",s)
            s = s.replace('  const t = await getT();', """  const selected = (await cookies()).get(cookieName)?.value;
  const language = selected && languages.includes(selected) ? selected : fallbackLng;
  const messages: Record<string, string> = (
    await import(`@postral/react/translation/locales/${language}/translation.json`)
  ).default;
  const t = (key: string, fallback: string) => messages[key] || fallback;""")
            s = s.replace('    <PreviewCommentsProvider', '    <PreviewLocale language={language} messages={messages}>\n    <PreviewCommentsProvider')
            s = s.replace('    </PreviewCommentsProvider>', '    </PreviewCommentsProvider>\n    </PreviewLocale>')
        if name.endswith('/preview/preview.comments.context.tsx'):
            s = s.replace('  useContext,', '  useContext,\n  useMemo,')
            s = s.replace('export interface PreviewComment {', """import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';

// Each preview gets its own synchronous catalog during SSR and browser hydration.
export const PreviewLocale: FC<{
  language: string;
  messages: Record<string, string>;
  children: ReactNode;
}> = ({ language, messages, children }) => {
  const instance = useMemo(() => {
    const local = createInstance();
    void local.init({
      initAsync: false, lng: language, fallbackLng: false,
      resources: { [language]: { translation: messages } },
      interpolation: { escapeValue: false },
    });
    return local;
  }, [language, messages]);
  return <I18nextProvider i18n={instance}>{children}</I18nextProvider>;
};

export interface PreviewComment {""")
        if name.endswith('/preview/render.preview.date.tsx'):
            s = """'use client';

import { FC } from 'react';
import { useTranslation } from 'react-i18next';
import { fromUtc, getTimezone, isTimezone } from '@postral/frontend/components/layout/set.timezone';
import { useUser } from '@postral/frontend/components/layout/user.context';

export const RenderPreviewDate: FC<{ date: string }> = ({ date }) => {
  const { i18n } = useTranslation();
  const profileZone = useUser()?.timezoneName;
  const instant = fromUtc(date);
  if (!instant.isValid()) return <span>—</span>;
  const formatted = new Intl.DateTimeFormat(i18n.resolvedLanguage || 'en', {
    calendar: 'gregory', dateStyle: 'long', timeStyle: 'short',
    timeZone: profileZone && isTimezone(profileZone) ? profileZone : getTimezone(),
  }).format(instant.valueOf());
  return <bdi>{formatted}</bdi>;
};
"""
    # Only quoted workspace module prefixes, never external vendor packages.
    s = re.sub(r"""(?<=['"])@gitroom/""", '@postral/', s)
    s = s.replace("isGeneralServerSide() ? 'Postiz' : 'Gitroom'", "'Postral'")
    s = s.replace("isGeneral ? 'Postiz' : 'Gitroom'", "'Postral'")
    s = s.replace('!!process.env.POSTIZ_GENERIC_OAUTH', "process.env.POSTRAL_GENERIC_OAUTH === 'true'")
    s = s.replace('? process.env.POSTIZ_GENERIC_OAUTH', "? process.env.POSTRAL_GENERIC_OAUTH === 'true'")
    s = s.replace('!!process.env.CHATBASE_TOKEN}', '!!process.env.CHATBASE_TOKEN && !!process.env.NEXT_PUBLIC_POSTRAL_CHATBASE_ID}')
    s = s.replace('/postiz.svg', '/logo.svg')
    s = s.replace('https://uploads.gitroom.com/F6LSCD8wrrQ.jpeg', '/no-picture.jpg')
    s = s.replace('https://www.linkedin.com/company/gitroom', 'https://www.linkedin.com/company/example')
    s = s.replace('https://postiz.example.com', 'https://social.example.com')
    s = s.replace('https://api.postiz.com', 'http://localhost:3000')
    s = s.replace('Postiz/1.0 (+https://postiz.com)', 'Postral/1.0')
    s = s.replace("frame-ancestors 'self' https://docs.postiz.com", "frame-ancestors 'self'")
    s = s.replace("utm_source: 'gitroom_platform'", "utm_source: 'postral_platform'")
    s = s.replace('the Postiz CLI (postiz upload, https://docs.postiz.com/cli/introduction) or ', '')
    s = s.replace('the Postiz CLI (postiz upload) or ', '')
    s = s.replace(' or the Postiz CLI (postiz upload)', '')
    s = s.replace(', https://docs.postiz.com/public-api/introduction', '')
    s = re.sub(r'https://docs\.postiz\.com/[a-z0-9/-]+', '/postral-help.html', s)
    if name.endswith('public-api/public.component.tsx'):
        s = re.sub(r'\bpostiz\b', 'postral', s)
    if name.endswith('agencies.service.ts'):
        s = s.replace('https://postiz.com/agencies/', "${process.env.FRONTEND_URL}/agencies/")
        s = s.replace("    await this._notificationService.sendEmail(\n      'nevo@postiz.com',",
                      """    const admin = process.env.POSTRAL_AGENCY_ADMIN_EMAIL;
    if (!admin || !process.env.FRONTEND_URL) return agency;
    await this._notificationService.sendEmail(
      admin,""")
        s = s.replace('Your Gitroom Limited', 'Your __RIGHTSHOLDER__ Limited')
    if name.endswith('users.service.ts'):
        s = s.replace("'https://www.trustpilot.com/evaluate/postiz.com'", "process.env.POSTRAL_REVIEW_URL || ''")
    s = s.replace('@postiz.com', '@postral.invalid')
    if name.endswith(('track.cookies.ts', 'pixel.component.tsx', 'strip.links.ts')):
        s = re.sub(r'postiz\.(com|co)\b', 'example.invalid', s)
        s = s.replace('postiz-app', 'example-app')
    if name.endswith('.widget.ts'):
        s = s.replace("name: 'postiz-", "name: 'postral-")
    # Mobile callback defaults must never route users to another application.
    s = s.replace('postiz://', 'postral://')
    return draft_guard(name, brand(s).replace('__RIGHTSHOLDER__', 'Gitroom'))


def artwork(*, render=False):
    icon = git('show', 'postral-plan-public-v1:prototype/icon.svg')
    if hashlib.sha256(icon).hexdigest() != '6235faa96f764bbaca7c904f9301de5db000b79f9545cb1d793af16e6be6db2e':
        raise ValueError('Design source mismatch')
    with TemporaryDirectory() as temp:
        svg = Path(temp, 'mark.svg')
        svg.write_bytes(icon)
        yield 'logo.svg', icon
        mark = icon.decode().replace('width="96" height="96" viewBox="0 0 96 96"',
                                     'width="354" height="96" viewBox="0 0 354 96"')
        yield 'logo-text.svg', mark.replace('</svg>', '''<text x="110" y="73" font-size="70" font-family="sans-serif" font-weight="bold" fill="#123435">Postral</text>
</svg>''').encode()
        for ext in ('png', 'ico'):
            # Rendering is platform dependent. Replay the exact accepted raster
            # objects on hosts without ImageMagick, including Linux CI.
            if not render:
                oid = {'png':'cd25f26f136ae298f5b76c07ef2480022ed44163',
                       'ico':'72b7e180e10f55b77ceb4477e6f63acfe4f98ba0'}[ext]
                yield 'favicon.' + ext, git('cat-file', 'blob', oid)
                continue
            outfile = Path(temp, 'favicon.' + ext)
            sizes = ['-define', 'icon:auto-resize=64,48,32,16'] if ext == 'ico' else []
            subprocess.run(['magick', '-background', 'none', '-density', '384',
                            str(svg), '-resize', '192x192', '-strip', '+set', 'date:create',
                            '+set', 'date:modify', '-define', 'png:exclude-chunk=time',
                            *sizes, str(outfile)], check=True)
            yield outfile.name, outfile.read_bytes()


HELP = """<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Postral developer help</title>
<style>body{font:1.1rem/1.6 system-ui;max-width:42rem;margin:6vh auto;padding:1rem;color:#123435}code{overflow-wrap:anywhere}</style>
<h1>Postral developer help</h1>
<p>This installation uses its own API and MCP service. Ask your administrator for their
addresses. The development API defaults to <code>http://localhost:3000</code>.</p>
<h2>API</h2>
<p>Send requests to the backend at <code>/public/v1</code>. Use the workspace API key
in the Authorization header. Keep it server-side and out of logs and chats.</p>
<h2>OAuth and MCP</h2>
<p>Register your own OAuth application with the exact callback URL required by your client.
In the developer settings, choose your MCP client, select OAuth and copy its configuration.
Confirm that the sign-in address belongs to your installation before authorizing access.</p>
<p>No external connector or CLI package is required to use the web application.</p>
</html>
"""


def commercial_overlays():
    """Replay reviewed commerce edits after the original Postral transformation."""
    overlays = {}
    for file in sorted(Path(__file__).with_name('commercial-overlays').glob('*.json')):
        for name, edits in json.loads(file.read_bytes()).items():
            if name in overlays or not edits:
                raise ValueError('Duplicate or empty overlay: ' + name)
            overlays[name] = edits
    return overlays


def plan():
    overlays = commercial_overlays()
    source = dict(pinned())
    changes = {}
    for name, data in source.items():
        if name in REMOVED or name.startswith(ASSETS + 'auth/'):
            changes[name] = None
        elif name == NEST + 'database/prisma/schema.prisma':
            # Preserve the acquisition byte for byte apart from the additive feed setting.
            anchor = b'  syncLast        Boolean\n'
            if data.count(anchor) != 1:
                raise ValueError('Unexpected AutoPost schema')
            changes[name] = data.replace(anchor, anchor + b'  intervalMinutes Int          @default(60)\n')
        elif name in ROOTS or name == WEB + 'app/global.scss' or name.endswith(('.ts', '.tsx', '.json', '.md', '.js', '.mjs', '.swcrc', '.example', '.yaml')):
            after = rewrite(name, data.decode()).encode()
            for change in overlays.pop(name, []):
                old, new = change['old'].encode(), change['new'].encode()
                if not old or after.count(old) != 1:
                    raise ValueError('Commercial source drift: ' + name)
                after = after.replace(old, new)
            if data != after:
                changes[name] = after
    if overlays:
        raise ValueError('Unapplied commercial overlays: ' + ', '.join(overlays))
    for path, data in artwork():
        changes[ASSETS + path] = data
    changes[ASSETS + 'postral-help.html'] = HELP.encode()
    return source, changes


def main():
    source, changes = plan()
    pending = {}
    for name, result in changes.items():
        path = Path(name)
        if path.is_symlink() or Path.cwd() not in path.resolve().parents:
            raise RuntimeError('Unsafe target ' + name)
        current = path.read_bytes() if path.exists() else None
        if current == result:
            continue
        if current != source.get(name):
            raise RuntimeError('Refusing to overwrite changes in ' + name)
        pending[path] = result
    for path, result in pending.items():
        if result is None:
            path.unlink()
        else:
            path.write_bytes(result)
    print(f'{len(changes)} planned, {len(pending)} applied')


if __name__ == '__main__':
    main()
