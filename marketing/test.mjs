import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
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
async function start(t) {
  const site = createSite(config);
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
    if (path.endsWith('/sign-in'))
      assert.ok(html.includes('href="https://app.example/auth/login"'));
    if (path.endsWith('/sign-up'))
      assert.ok(html.includes('href="https://app.example/auth"'));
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
});

test(
  'Headless Edge renders each route at desktop and phone sizes',
  { skip: !process.env.POSTRAL_PLAYWRIGHT },
  async (t) => {
    const origin = await start(t);
    const { chromium } = createRequire(import.meta.url)(
      process.env.POSTRAL_PLAYWRIGHT
    );
    const owned = await chromium.launchServer({
      host: '127.0.0.1',
      channel: 'msedge',
      headless: true,
      args: ['--disk-cache-size=1048576', '--disable-background-networking'],
    });
    // Bound shutdown even when Edge background tasks keep the test profile open.
    t.after(async () => {
      const child = owned.process();
      const timer = setTimeout(() => {
        if (child.exitCode === null && child.signalCode === null) child.kill();
      }, 5000);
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
      }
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
        config.POSTRAL_APP_URL + '/auth'
      );
      assert.deepEqual(await page.context().cookies(), []);
    }
    assert.deepEqual(errors, []);
    t.diagnostic('116 rendered route/viewport pairs and both navigation layouts passed');
    await page.context().close();
  }
);
