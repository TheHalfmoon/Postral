import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { compileFunction } from 'node:vm';
import { createSite } from './site.mjs';

const config = {
  POSTRAL_SITE_URL: 'https://site.example',
  POSTRAL_APP_URL: 'https://app.example',
  POSTRAL_SOURCE_SHA: 'a'.repeat(40),
};
const routes =
  'home features pricing integrations social-channels ai-studio ai-agents analytics collaboration agencies enterprise developers api-docs mcp-docs self-hosting desktop mobile help blog changelog about contact privacy terms cookies data-processing status sign-in sign-up'.split(
    ' '
  );
const paths = ['en', 'ar'].flatMap((lang) =>
  routes.map((slug) => '/' + lang + '/' + (slug === 'home' ? '' : slug))
);
const catalog = JSON.parse(
  readFileSync(
    new URL('../libraries/helpers/src/commercial/catalog.json', import.meta.url)
  )
);
async function start(t, overrides = {}) {
  const site = createSite({ ...config, ...overrides });
  site.listen(0, '127.0.0.1');
  await once(site, 'listening');
  t.after(
    () =>
      new Promise((resolve) => {
        site.close(resolve);
        site.closeAllConnections();
      })
  );
  return 'http://127.0.0.1:' + site.address().port;
}

test('Every required route, bilingual switch, referenced asset and account handoff', async (t) => {
  assert.equal(paths.length, 58);
  const origin = await start(t);
  const assets = new Set();
  const titles = new Set();
  for (const path of paths) {
    const response = await fetch(origin + path);
    assert.equal(response.status, 200, path);
    assert.equal(response.headers.get('set-cookie'), null);
    assert.match(
      response.headers.get('content-security-policy'),
      /default-src 'none'/
    );
    const html = await response.text();
    const ar = path.startsWith('/ar/');
    assert.ok(
      html.includes(
        ar ? '<html lang="ar" dir="rtl">' : '<html lang="en" dir="ltr">'
      )
    );
    assert.ok(
      html.includes(
        'href="' + path.replace(/^\/(en|ar)\//, ar ? '/en/' : '/ar/') + '"'
      )
    );
    assert.ok(html.includes('href="' + config.POSTRAL_SITE_URL + path + '"'));
    assert.ok(html.includes('/tree/' + config.POSTRAL_SOURCE_SHA));
    assert.doesNotMatch(html, /<script|<iframe|<form|undefined|NaN/);
    titles.add(html.match(/<title>(.+?)<\/title>/)[1]);
    const links = [...html.matchAll(/(?:href|src)="(\/[^"]+)"/g)].map(
      (match) => match[1]
    );
    for (const link of links) if (!paths.includes(link)) assets.add(link);
    for (const expected of paths.filter(
      (p) => p.slice(0, 4) === path.slice(0, 4)
    ))
      assert.ok(links.includes(expected), expected);
    const localeQuery = '?postralLocale=' + (ar ? 'ar' : 'en');
    if (path.endsWith('/sign-in')) {
      assert.ok(
        html.includes(
          'href="https://app.example/auth/login' + localeQuery + '"'
        )
      );
      assert.ok(
        html.includes(
          'href="https://app.example/auth/forgot' + localeQuery + '"'
        )
      );
    }
    if (path.endsWith('/sign-up'))
      assert.ok(
        html.includes('href="https://app.example/auth' + localeQuery + '"')
      );
    if (path.endsWith('/pricing')) {
      assert.ok(html.includes('<bdi>' + catalog.trialDays + '</bdi>'));
      for (const [id, plan] of Object.entries(catalog.plans)) {
        const row = html.split('data-plan="' + id + '"')[1].split('</tr>')[0];
        if (plan.monthlyCents !== null)
          assert.ok(
            row.includes(
              new Intl.NumberFormat(ar ? 'ar-EG' : 'en-US', {
                style: 'currency',
                currency: catalog.currency,
                minimumFractionDigits: 0,
              }).format(plan.monthlyCents / 100)
            )
          );
        if (plan.limits.channels !== null)
          assert.ok(row.includes('<td>' + plan.limits.channels + '</td>'));
      }
    }
  }
  assert.equal(titles.size, 58);
  assert.equal(assets.size, 5);
  for (const asset of assets)
    assert.equal((await fetch(origin + asset)).status, 200, asset);
  assert.equal((await fetch(origin + '/en/not-a-page')).status, 404);
  assert.equal((await fetch(origin + '/ar/', { method: 'POST' })).status, 405);
  assert.equal((await fetch(origin + '/')).url, origin + '/en/');
  assert.equal((await fetch(origin + '/ar')).url, origin + '/ar/');
  assert.throws(() => createSite({ POSTRAL_APP_URL: 'file:///' }));
  assert.throws(() =>
    createSite({ POSTRAL_SITE_URL: 'https://site.example/path' })
  );
  assert.throws(() =>
    createSite({ POSTRAL_APP_URL: 'https://user@app.example/' })
  );
  assert.throws(() =>
    createSite({ POSTRAL_APP_URL: 'https://app.example/path' })
  );
  assert.throws(() =>
    createSite({ POSTRAL_APP_URL: 'https://app.example/#fragment' })
  );
});

function loadAppProxy() {
  const require = createRequire(import.meta.url);
  const ts = require('typescript');
  const next = require('next/server');
  function load(file, imports) {
    const compiled = ts.transpileModule(read(file), {
      fileName: file,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
        esModuleInterop: true,
      },
      reportDiagnostics: true,
    });
    assert.equal(compiled.diagnostics.length, 0);
    const exports = {};
    compileFunction(compiled.outputText, ['exports', 'require', 'process'], {
      filename: file,
    })(
      exports,
      (name) => {
        assert.ok(
          Object.hasOwn(imports, name),
          'Unexpected proxy import ' + name
        );
        return imports[name];
      },
      { env: {} }
    );
    return exports;
  }
  function read(file) {
    return readFileSync(new URL('../' + file, import.meta.url), 'utf8');
  }
  const i18n = load(
    'libraries/react-shared-libraries/src/translation/i18n.config.ts',
    {}
  );
  const { proxy } = load('apps/frontend/src/proxy.ts', {
    'next/server': next,
    'accept-language': require('accept-language'),
    '@postral/react/translation/i18n.config': i18n,
    '@postral/helpers/subdomain/subdomain.management': {},
    '@postral/helpers/utils/internal.fetch': {
      internalFetch: () => assert.fail('No upstream requests expected'),
    },
  });
  return { proxy, NextRequest: next.NextRequest, ...i18n };
}

test('the actual app proxy honors a one-time language choice across all account links', async (t) => {
  const app = 'https://app.example:8443';
  const origin = await start(t, {
    POSTRAL_APP_URL:
      app + '/?source=work%20list&tag=one&tag=two&postralLocale=fr',
  });
  const { proxy, NextRequest, cookieName, headerName } = loadAppProxy();
  const languageHeader = 'x-middleware-request-' + headerName;
  for (const lang of ['en', 'ar']) {
    const other = lang === 'ar' ? 'en' : 'ar';
    for (const page of ['sign-in', 'sign-up']) {
      const html = await (
        await fetch(
          origin +
            '/' +
            lang +
            '/' +
            page +
            '?postralLocale=' +
            other +
            '&target=elsewhere'
        )
      ).text();
      const links = [...html.matchAll(/<a\b[^>]*href="([^"]+)"/g)]
        .map((match) => match[1].replaceAll('&amp;', '&'))
        .filter((href) => href.startsWith(app + '/'))
        .map((href) => new URL(href));
      assert.deepEqual(
        links.map((link) => link.pathname),
        page === 'sign-in' ? ['/auth/login', '/auth/forgot'] : ['/auth']
      );
      for (const link of links) {
        assert.deepEqual(link.searchParams.getAll('postralLocale'), [lang]);
        assert.equal(link.searchParams.has('target'), false);
        for (const previous of ['', other]) {
          const headers = { 'accept-language': other };
          if (previous) headers.cookie = cookieName + '=' + previous;
          const first = await proxy(new NextRequest(link, { headers }));
          assert.equal(first.status, 307);
          const chosen = first.cookies.get(cookieName);
          assert.equal(chosen.value, lang);
          assert.equal(chosen.secure, true);
          assert.equal(chosen.path, '/');
          assert.match(first.headers.get('cache-control'), /no-store/);
          const destination = new URL(first.headers.get('location'));
          assert.equal(destination.origin, app);
          assert.equal(destination.pathname, link.pathname);
          assert.deepEqual(
            [...destination.searchParams],
            [
              ['source', 'work list'],
              ['tag', 'one'],
              ['tag', 'two'],
            ]
          );
          headers.cookie = cookieName + '=' + chosen.value;
          const next = await proxy(new NextRequest(destination, { headers }));
          assert.equal(next.status, 200);
          assert.equal(next.headers.get('location'), null);
          assert.equal(next.headers.get(languageHeader), lang);
        }
      }
    }
  }
  const normal = async (path, method = 'GET', expected = 'fr') => {
    const response = await proxy(
      new NextRequest(app + path, {
        method,
        headers: { 'accept-language': 'fr' },
      })
    );
    assert.equal(response.headers.get(languageHeader), expected);
    assert.equal(response.headers.get('location'), null);
    assert.equal(response.cookies.get(cookieName), undefined);
  };
  for (const bad of [
    '',
    'fr',
    'ar-EG',
    'AR',
    'ar&postralLocale=en',
    'https%3A%2F%2Fother.example',
  ]) {
    await normal('/auth/login?postralLocale=' + bad);
  }
  await normal('/auth/activate?postralLocale=ar');
  await normal('/auth/login?postralLocale=ar', 'POST');
  const local = await proxy(
    new NextRequest('http://localhost:4200/auth?postralLocale=ar')
  );
  assert.equal(local.cookies.get(cookieName).value, 'ar');
  assert.ok(!local.cookies.get(cookieName).secure);
});

test(
  'Chromium checks both languages, navigation, accessibility and missing routes on desktop and phone',
  { skip: !process.env.POSTRAL_PLAYWRIGHT },
  async (t) => {
    const origin = await start(t);
    const { chromium } = createRequire(import.meta.url)(
      process.env.POSTRAL_PLAYWRIGHT
    );
    const owned = await chromium.launchServer({
      host: '127.0.0.1',
      channel: process.platform === 'win32' ? 'msedge' : 'chrome',
      headless: true,
      args: ['--disk-cache-size=1048576', '--disable-background-networking'],
    });
    // Request shutdown only for the test-owned browser and its temporary profile.
    t.after(async () => {
      const timer = setTimeout(() => owned.kill().catch(() => {}), 5000);
      try {
        await owned.close();
      } finally {
        clearTimeout(timer);
      }
    });
    const browser = await chromium.connect(owned.wsEndpoint());
    const page = await browser.newPage();
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('response', (response) => {
      if (response.status() >= 400) errors.push(response.url());
    });
    await page.route('**/*', (route) => {
      if (new URL(route.request().url()).origin === origin)
        return route.continue();
      errors.push('External request');
      return route.abort();
    });
    for (const [width, height] of [
      [1440, 900],
      [360, 800],
    ]) {
      await page.setViewportSize({ width, height });
      const audits = [];
      const axe = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
      for (const path of paths) {
        await page.goto(origin + path);
        const result = await page.evaluate(() => ({
          overflow: document.documentElement.scrollWidth > window.innerWidth,
          images: [...document.images].every(
            (img) => img.complete && img.naturalWidth > 0
          ),
          direction: getComputedStyle(document.body).direction,
          heading: !!document.querySelector('h1')?.innerText.trim(),
        }));
        assert.deepEqual(
          result,
          {
            overflow: false,
            images: true,
            direction: path.startsWith('/ar/') ? 'rtl' : 'ltr',
            heading: true,
          },
          width + path + JSON.stringify(result)
        );
        await page.evaluate(axe);
        const issues = await page.evaluate(async () => {
          const results = await window.axe.run(document, {
            runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
          });
          return results.violations.map(v => [v.id, v.nodes.slice(0, 3).map(n=>n.target)]);
        });
        if (issues.length) audits.push({path,width,issues});
        if (
          process.env.POSTRAL_CAPTURE &&
          ['/en/', '/ar/', '/ar/pricing'].includes(path)
        ) {
          await page.screenshot({
            path:
              process.env.POSTRAL_CAPTURE +
              '-' +
              width +
              path.replaceAll('/', '-') +
              '.png',
          });
        }
        const alternate = path.replace(/^\/(en|ar)\//, path.startsWith('/en/') ? '/ar/' : '/en/');
        const language = page.locator('.lang');
        await language.focus();
        await language.press('Enter');
        await page.waitForURL(origin + alternate);
        assert.equal(await page.locator('html').getAttribute('lang'), alternate.slice(1,3));
        const missing = await page.request.get(origin + path.replace(/\/$/, '') + '/missing-destination');
        assert.equal(missing.status(),404);
      }
      if (audits.length) console.log('Accessibility issues', JSON.stringify(audits.slice(0, 3)));
      assert.equal(audits.length, 0);
      console.log('PASS 58 public pages with keyboard navigation, missing targets and axe WCAG 2.1 A/AA rules at', width);
      await page.goto(origin + '/en/');
      await page.locator('.lang').click();
      assert.equal(page.url(), origin + '/ar/');
      if (width < 800) await page.locator('summary').click();
      await page.locator('header a[href="/ar/pricing"]:visible').click();
      assert.equal(page.url(), origin + '/ar/pricing');
      assert.equal(
        await page.locator('[data-plan]').count(),
        Object.keys(catalog.plans).length
      );
      await page.locator('footer a[href="/ar/sign-up"]').click();
      assert.equal(
        await page.locator('.cta').getAttribute('href'),
        config.POSTRAL_APP_URL + '/auth?postralLocale=ar'
      );
      assert.deepEqual(await page.context().cookies(), []);
    }
    assert.deepEqual(errors, []);
    await page.context().close();
    await browser.close();
  }
);
