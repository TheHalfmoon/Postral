import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import pages from './pages.mjs';

const read = (name) => readFileSync(new URL(name, import.meta.url));
const catalog = JSON.parse(
  read('../libraries/helpers/src/commercial/catalog.json')
);
const assets = new Map([
  ['/style.css', ['text/css', read('style.css')]],
  ['/poster.svg', ['image/svg+xml', read('poster.svg')]],
  ['/icon.svg', ['image/svg+xml', read('../prototype/icon.svg')]],
  ...['en', 'ar'].map((lang) => [
    `/review-${lang}.png`,
    ['image/png', read(`../evidence/P05/preview-${lang}.png`)],
  ]),
]);
const groups = [
  [
    'Product',
    'المنتج',
    'home features integrations social-channels ai-studio ai-agents analytics collaboration',
  ],
  [
    'Solutions',
    'الحلول',
    'pricing agencies enterprise self-hosting desktop mobile sign-in sign-up',
  ],
  [
    'Resources',
    'الموارد',
    'developers api-docs mcp-docs help blog changelog status',
  ],
  ['Company', 'الشركة', 'about contact privacy terms cookies data-processing'],
];
const source = 'https://github.com/TheHalfmoon/Postral';
const pathFor = (locale, key) =>
  '/' + locale + '/' + (key === 'home' ? '' : key);
function loopback(url) {
  const host = url.hostname.replace(/\.$/, '');
  return host === 'localhost' || host.endsWith('.localhost') ||
    host === '[::1]' || /^127(?:\.\d+){3}$/.test(host);
}
function webAddress(value, allowQuery = false) {
  const url = new URL(value);
  if (
    !(url.protocol === 'https:' || (url.protocol === 'http:' && loopback(url))) ||
    url.hostname === '0.0.0.0' || url.hostname === '[::]' ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    (!allowQuery && url.search) ||
    url.hash
  )
    throw Error('Expected an HTTPS origin or loopback HTTP address');
  return url;
}
function render(key, lang, site, app, revision) {
  // Only configured query parameters cross the site boundary. Visitor input
  // cannot supply a target, path or language via the marketing request.
  const authLink = (path) => {
    const target = new URL(app);
    target.pathname = path;
    target.searchParams.set('postralLocale', lang);
    return target.href.replaceAll('&', '&amp;').replaceAll('"', '&quot;');
  };
  const ar = lang === 'ar';
  const index = Number(ar);
  const t = (en, arabic) => (ar ? arabic : en);
  const route = (id) => pathFor(lang, id);
  const title = (id) => pages[id][index][0];
  const link = (id, label = title(id), cls = '') =>
    `<a class="${cls}" href="${route(id)}"${
      key === id ? ' aria-current="page"' : ''
    }>${label}</a>`;
  const [name, intro, sub1, para1, sub2, para2] = pages[key][index];
  const other = t('ar', 'en');
  const menu = ['features', 'pricing', 'agencies', 'developers', 'help']
    .map((id) => link(id))
    .join('');
  const brand = link(
    'home',
    '<img src="/icon.svg" width="37" height="37" alt="">Postral',
    'brand'
  );
  const home = key === 'home';
  const auth = ['sign-in', 'sign-up'].includes(key);
  const next =
    {
      home: 'features',
      features: 'collaboration',
      developers: 'api-docs',
      'api-docs': 'mcp-docs',
      'mcp-docs': 'developers',
      'ai-studio': 'ai-agents',
      agencies: 'enterprise',
      enterprise: 'contact',
      'social-channels': 'integrations',
      integrations: 'developers',
      pricing: 'sign-up',
      contact: 'help',
      help: 'sign-in',
      desktop: 'changelog',
      mobile: 'changelog',
      privacy: 'data-processing',
      'data-processing': 'contact',
      cookies: 'privacy',
      changelog: 'collaboration',
      blog: 'collaboration',
      'self-hosting': 'developers',
    }[key] ?? 'features';
  const samples = ['home', 'collaboration'].includes(key);
  const action = auth
    ? `<a class="cta" href="${authLink(
        key === 'sign-in' ? '/auth/login' : '/auth'
      )}">${t('Continue to', 'متابعة إلى')} <bdi>${app.host}</bdi></a>`
    : link(
        next,
        home ? t('Explore the workspace', 'استكشف مساحة العمل') : title(next),
        'cta'
      );
  const money = new Intl.NumberFormat(ar ? 'ar-EG' : 'en-US', {
    style: 'currency',
    currency: catalog.currency,
    currencyDisplay: ar ? 'code' : 'symbol',
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
  });
  function pricing() {
    const labels = {
      community: 'المجتمع',
      creator: 'صانع المحتوى',
      professional: 'المحترف',
      business: 'الأعمال',
      agency: 'الوكالة',
      enterprise: 'المؤسسات',
    };
    return `<section class="plans"><h2>${t(
      'Monthly plans',
      'الخطط الشهرية'
    )}</h2>
      <p>${t('Proposed trial length', 'مدة التجربة المقترحة')} · <bdi>${
      catalog.trialDays.toLocaleString(ar ? 'ar-EG' : 'en-US')
    }</bdi> ${t('days', 'يومًا')}</p>
      <table><thead><tr><th>${t('Plan', 'الخطة')}</th><th>${t(
      'Monthly price',
      'السعر الشهري'
    )}</th><th>${t('Channels', 'القنوات')}</th></tr></thead><tbody>
      ${Object.entries(catalog.plans)
        .map(
          ([id, plan]) =>
            `<tr data-plan="${id}"><th scope="row">${t(
              id[0].toUpperCase() + id.slice(1),
              labels[id]
            )}</th><td>${
              plan.monthlyCents === null
                ? t('Custom', 'حسب الاتفاق')
                : '<bdi dir="ltr">' + money.format(plan.monthlyCents / 100) + '</bdi>'
            }</td><td>${
              plan.limits.channels?.toLocaleString(ar ? 'ar-EG' : 'en-US') ??
              (id === 'community'
                ? t('Self-hosted', 'استضافة ذاتية')
                : t('By agreement', 'حسب الاتفاق'))
            }</td></tr>`
        )
        .join('')}
      </tbody></table></section>`;
  }
  const article = (
    i,
    heading,
    copy
  ) => `<article><span class="number" dir="ltr">0${i}</span><h2>${heading}</h2><p>${copy}</p>
    ${
      key === 'api-docs'
        ? `<code dir="ltr">GET /public/v1/${
            i === 1 ? 'me' : 'integrations'
          }</code>`
        : ''
    }</article>`;
  return `<!doctype html><html lang="${lang}" dir="${ar ? 'rtl' : 'ltr'}"><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${name} · Postral</title><meta name="description" content="${intro}">
    <meta name="robots" content="noindex"><meta http-equiv="x-dns-prefetch-control" content="off">
    <link rel="canonical" href="${site}${route(key)}">
    ${['en', 'ar']
      .map(
        (l) =>
          `<link rel="alternate" hreflang="${l}" href="${site}${pathFor(
            l,
            key
          )}">`
      )
      .join('')}
    <link rel="stylesheet" href="/style.css"><link rel="icon" href="/icon.svg"></head>
    <body><a class="skip" href="#main">${t(
      'Skip to content',
      'تخطّ إلى المحتوى'
    )}</a>
    <header><div class="wrap bar">${brand}
      <nav aria-label="${t('Main', 'الرئيسية')}">${menu}</nav>
      <div class="actions"><a class="lang" href="${pathFor(
        other,
        key
      )}" lang="${other}" hreflang="${other}">${t('العربية', 'English')}</a>
        ${link('sign-in', title('sign-in'), 'login')}${link(
    'sign-up',
    title('sign-up'),
    'join'
  )}
        <details><summary>${t('Menu', 'القائمة')}</summary><div>${menu}${link(
    'sign-in'
  )}${link('sign-up')}</div></details></div>
    </div></header>
    <main id="main" class="wrap" tabindex="-1">
    <section class="hero ${home ? 'cover' : ''}">
      <div><a class="edition" href="${route('status')}">${t(
    'Engineering preview',
    'معاينة هندسية'
  )}</a>
      <h1>${
        home
          ? t(
              'Plan the post.<br><em>See the story.</em>',
              'خطّط للمنشور.<br><em>وشاهد الحكاية.</em>'
            )
          : name
      }</h1>
      <p>${intro}</p><div class="buttons">${action}${link(
    auth
      ? 'help'
      : next === 'pricing' || key === 'pricing'
      ? 'self-hosting'
      : 'pricing'
  )}</div>
      </div>
      ${
        home
          ? `<figure class="poster"><img src="/poster.svg" width="620" height="564" alt="">
        <figcaption><strong>${t(
          'Morning tide',
          'مدّ الصباح'
        )}</strong><span>${t(
              'Sample campaign',
              'حملة تجريبية'
            )} &nbsp; / &nbsp; 01</span></figcaption></figure>`
          : ''
      }
    </section>
    ${key === 'pricing' ? pricing() : ''}
    <section class="stories">${article(1, sub1, para1)}${article(
    2,
    sub2,
    para2
  )}</section>
    ${
      samples
        ? `<figure class="capture"><figcaption>${t(
            'Inside the review screen',
            'داخل شاشة المراجعة'
          )}<small>${t(
            'Actual engineering preview with sample data',
            'لقطة فعلية من النسخة الهندسية ببيانات تجريبية'
          )}</small></figcaption>
        <a href="/review-${lang}.png"><img src="/review-${lang}.png" alt="${t(
            'Preview a bilingual caption and add a comment. Open full screenshot.',
            'معاينة نص ثنائي اللغة وإضافة تعليق. افتح اللقطة الكاملة.'
          )}"></a></figure>`
        : ''
    }
    ${
      key === 'contact'
        ? `<p><a class="cta" href="${source}/issues">${t(
            'Public issue tracker',
            'سجل المشكلات العام'
          )}</a></p>`
        : ''
    }
    ${
      key === 'sign-in'
        ? `<p><a href="${authLink('/auth/forgot')}">${t(
            'Recover your password',
            'استعادة كلمة المرور'
          )}</a></p>`
        : ''
    }
    </main>
    <footer><div class="wrap"><div class="links">${groups
      .map(
        (g) =>
          `<section><h3>${g[index]}</h3>${g[2]
            .split(' ')
            .map((id) => link(id))
            .join('')}</section>`
      )
      .join('')}</div>
    <div class="base">${brand}<a href="${source}${
    revision ? '/tree/' + revision : ''
  }">${t(
    'Source code',
    'الشيفرة المصدرية'
  )} · AGPL v3</a></div></div></footer></body></html>`;
}

export function createSite(env = process.env) {
  const siteUrl = webAddress(
    env.POSTRAL_SITE_URL || 'http://localhost:4300'
  );
  const site = siteUrl.origin;
  const app = webAddress(
    env.POSTRAL_APP_URL || env.FRONTEND_URL || 'http://localhost:4200',
    true
  );
  if (site === app.origin || (!loopback(siteUrl) && loopback(app)))
    throw Error('Configure a separate application origin reachable by visitors');
  const revision = env.POSTRAL_SOURCE_SHA;
  if (revision && !/^[a-f0-9]{40}$/.test(revision))
    throw Error('Expected a full source commit');
  const files = new Map(assets);
  for (const lang of ['en', 'ar'])
    for (const key of Object.keys(pages)) {
      files.set(pathFor(lang, key), [
        'text/html',
        Buffer.from(render(key, lang, site, app, revision)),
      ]);
    }
  return createServer((req, res) => {
    const path = req.url.split('?')[0];
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; style-src 'self'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    if (!['GET', 'HEAD'].includes(req.method))
      return res.writeHead(405, { Allow: 'GET, HEAD' }).end();
    if (['/', '/en', '/ar'].includes(path))
      return res
        .writeHead(302, { Location: path === '/' ? '/en/' : path + '/' })
        .end();
    const file = files.get(path);
    if (!file)
      return res
        .writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
        .end('404');
    res.writeHead(200, {
      'Content-Type':
        file[0] + (file[0].startsWith('text/') ? '; charset=utf-8' : ''),
      'Content-Length': file[1].length,
    });
    res.end(req.method === 'HEAD' ? undefined : file[1]);
  });
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  createSite().listen(
    Number(process.env.PORT || 4300),
    process.env.HOST || '127.0.0.1'
  );
}
