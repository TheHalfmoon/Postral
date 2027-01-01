// Offline P05 evidence. Read Git objects directly. Never import application entry points.
'use strict';
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const { isDeepStrictEqual: same } = require('node:util');
const { runInNewContext } = require('node:vm');
const ts = require('typescript');
const twitterText = require('twitter-text');

const referenceTree = '6f77abbb596cc4581063bd4926987b94f358d8b0';
const destination = 'evidence/P05/parity.json';
const read = file => JSON.parse(fs.readFileSync('docs/master-plan-v1/' + file + '.json'));
const { parity } = read('register');
const { providers } = read('providers');
const digest = value => createHash('sha256').update(value).digest('hex');
const text = bytes => bytes.toString('utf8').replace(/\r\n/g, '\n');
const git = (args, input) => execFileSync('git', args, {
  input, windowsHide: true, maxBuffer: 64 * 1024 * 1024,
});
assert.equal(git(['cat-file', '-t', referenceTree]).toString().trim(), 'tree');
assert.equal(parity.length, 68);
assert.equal(new Set(parity.map(r => r.id)).size, parity.length);
assert.equal(providers.length, 36);
assert.equal(new Set(providers.map(p => p.id)).size, providers.length);

const route = name => 'apps/backend/src/api/routes/' + name + '.controller.ts';
const utils = name => 'libraries/helpers/src/utils/' + name + '.ts';
const counter = utils('count.length');
const minify = utils('posts.list.minify');
const links = utils('strip.links');
const sdk = 'apps/sdk/src/index.ts';
const postDto = 'libraries/nestjs-libraries/src/dtos/posts/create.post.dto.ts';
const publicV1 = 'apps/backend/src/public-api/routes/v1/public.integrations.controller.ts';
const controllers = parity.filter(r => r.id.startsWith('SRC-')).map(r => r.source[0]).sort();
const controllerPaths = buf => buf.toString().split('\0').filter(x => x.endsWith('.controller.ts')).sort();
assert.deepEqual(controllerPaths(git(['ls-tree', '-rz', '--name-only', referenceTree])), controllers);
assert.deepEqual(controllerPaths(git(['ls-files', '-z', '--', 'apps', 'libraries'])), controllers);
assert.equal(controllers.length, 33);

// Register paths are search hits. Add specific implementation paths separately.
const extra = {
  2: [route('auth')], 3: [route('users')], 4: [route('users')], 5: [route('settings'), route('admin')],
  6: [route('settings')], 7: [route('integrations')],
  9: [counter, links, route('posts')], 10: [route('posts'), postDto], 11: [route('posts'), postDto],
  14: [minify, route('posts')], 15: [route('posts')], 16: [minify, route('posts')],
  17: [counter, ...providers.map(p => p.file)], 18: [route('media')],
  19: [route('media'), providers.find(p => p.file.endsWith('/youtube.provider.ts')).file],
  20: providers.filter(p => ['wordpress', 'listmonk', 'x'].includes(p.id)).map(p => p.file),
  21: [route('posts')], 24: [route('posts')], 25: [route('public')], 26: [route('posts'), route('settings')],
  28: [publicV1], 32: ['apps/extension/custom-vite-plugins.ts'], 34: [route('posts'), route('third-party')],
};
const files = [...new Set([...parity.flatMap(r => r.source), ...Object.values(extra).flat()])].sort();
const input = files.map(f => referenceTree + ':' + f + '\n').join('');
const batch = git(['cat-file', '--batch'], input);
const before = new Map(), after = new Map();
const sources = {};
let offset = 0;
for (const path of files) {
  const end = batch.indexOf(10, offset);
  const header = batch.toString('utf8', offset, end).match(/^([a-f0-9]+) blob (\d+)$/);
  assert(header, 'Not in pinned tree: ' + path);
  const original = batch.subarray(end + 1, end + 1 + Number(header[2]));
  offset = end + 2 + original.length;
  assert.equal(batch[offset - 1], 10);
  const current = fs.existsSync(path) ? fs.readFileSync(path) : null;
  const binary = /\.(png|jpe?g|webp|gif|ico)$/i.test(path);
  const normalize = b => binary ? b : text(b);
  const oldHash = digest(normalize(original));
  const newHash = current && digest(normalize(current));
  let result = !current ? 'missing' : newHash === oldHash ? 'same' : 'changed';
  if (!binary) {
    before.set(path, text(original));
    if (current) after.set(path, text(current));
    if (result === 'changed' && text(original).replace(/(['"])@gitroom\//g, '$1@postral/') === text(current)) {
      result = 'namespaceOnly';
    }
  }
  sources[path] = { result, reference: oldHash, ...(newHash !== oldHash && { current: newHash }) };
}
assert.equal(offset, batch.length);

const parsed = new Map();
function ast(side, path) {
  const key = (side === before ? 'ref:' : 'app:') + path;
  if (!parsed.has(key)) {
    assert(side.has(path), 'Missing input: ' + path);
    const file = ts.createSourceFile(path, side.get(path), ts.ScriptTarget.Latest, true);
    assert.equal(file.parseDiagnostics.length, 0, path);
    parsed.set(key, file);
  }
  return parsed.get(key);
}
const classes = (side, path) => ast(side, path).statements.filter(ts.isClassDeclaration);
const decorators = node => ts.getDecorators(node) || [];
const nameOf = d => d.expression.expression?.getText();
const verbs = new Set(['Get', 'Post', 'Put', 'Delete', 'Patch', 'Head', 'Options', 'All', 'Search', 'Sse']);
function url(d) {
  const [value] = d.expression.arguments;
  if (!value) return '';
  assert(ts.isStringLiteralLike(value), 'Review dynamic path ' + d.getText());
  return value.text;
}
function contracts(side, path) {
  const entries = [];
  for (const cls of classes(side, path)) {
    const base = decorators(cls).find(d => nameOf(d) === 'Controller');
    if (!base) continue;
    for (const method of cls.members.filter(ts.isMethodDeclaration)) {
      const routes = decorators(method).filter(d => verbs.has(nameOf(d)));
      if (decorators(method).length) assert(routes.length, 'Review decorator ' + method.name.getText());
      for (const d of routes) {
        const endpoint = (nameOf(d).toUpperCase() + ' /' + url(base) + '/' + url(d)).replace(/\/+/g, '/');
        entries.push({
          endpoint, handler: cls.name.text + '.' + method.name.getText(),
          classDecorators: decorators(cls).map(x => x.getText()),
          signature: method.getSourceFile().text.slice(method.getStart(), method.body.getStart()).trim(),
          body: method.body.getText(),
        });
      }
    }
  }
  assert(entries.length, path);
  return entries;
}
const routes = {};
const invoked = [new Set(), new Set()];
const withoutBody = entries => entries.map(({ body, ...signature }) => signature);
for (const path of controllers) {
  const a = contracts(before, path), b = contracts(after, path);
  const ref = withoutBody(a), app = withoutBody(b);
  const match = same(ref, app);
  const changedBodies = a.filter(x => b.find(y => y.handler === x.handler)?.body !== x.body).map(x => x.handler);
  routes[path] = {
    result: match ? 'MATCH' : 'DIFFERENT',
    endpoints: a.map(x => x.endpoint + ' ' + x.handler),
    signatureSha256: digest(JSON.stringify(ref)), changedBodies,
    ...(!match && { referenceDeclarations: ref, currentDeclarations: app }),
  };
}

// Extract only reviewed, pinned bodies. Keep constructors, imports, decorators,
// environment access and service clients outside the execution context.
const transpile = source => ts.transpileModule(source, { compilerOptions: {
  target: ts.ScriptTarget.ES2021, module: ts.ModuleKind.CommonJS, esModuleInterop: true, removeComments: true,
} }).outputText;
const evaluate = (source, context) => runInNewContext(transpile(source), context, { timeout: 2000 });
function helper(path) {
  assert.equal(transpile(before.get(path)), transpile(after.get(path)), 'Review changed helper before execution: ' + path);
  return [before, after].map(side => {
    const exports = {};
    evaluate(side.get(path), { exports, require: name => {
      assert.equal(name, 'twitter-text');
      return twitterText;
    } });
    return exports;
  });
}
function methodSource(side, path, cls, name, depth = 0) {
  assert(depth < 4);
  const target = classes(side, path).find(c => c.name?.text === cls);
  assert(target, cls);
  const method = target.members.find(m => ts.isMethodDeclaration(m) && m.name.getText() === name);
  if (!method) {
    const parent = target.heritageClauses?.find(h => h.token === ts.SyntaxKind.ExtendsKeyword);
    const p = providers.find(p => p.name === parent?.types[0].expression.getText());
    assert(p, cls + '.' + name);
    return methodSource(side, p.file, p.name, name, depth + 1);
  }
  const params = method.parameters.map(p => p.name.getText()).join(',');
  return { path, code: (method.modifiers?.some(m => m.kind === ts.SyntaxKind.AsyncKeyword) ? 'async ' : '') +
    'function invoke(' + params + ') ' + method.body.getText() + '\ninvoke' };
}
function methods(path, cls, name, environment = {}, approve = s => s) {
  const [a, b] = [before, after].map(side => methodSource(side, path, cls, name));
  assert.equal(a.path, b.path);
  assert.equal(approve(a.code), b.code, 'Review changed method before execution: ' + cls + '.' + name);
  const handler = cls + '.' + name;
  return { source: a.path, pair: [a, b].map((m, index) => {
    const fn = evaluate(m.code, environment);
    // Count actual calls to decorated handlers only. A private helper or
    // another example calling the same method adds no endpoint coverage.
    if (!routes[path]?.endpoints.some(e => e.endsWith(' ' + handler))) return fn;
    return function (...args) {
      invoked[index].add(path + '#' + handler);
      return fn.apply(this, args);
    };
  }) };
}
const fixtures = [];
const json = value => JSON.parse(JSON.stringify(value));
function record(group, path, input, results, expectedChange = false) {
  const [reference, current] = json(results);
  const result = same(reference, current) ? 'MATCH' : 'DIFFERENT';
  assert.equal(result === 'DIFFERENT', expectedChange, group);
  fixtures.push({ group, path, input, reference, current, result });
}
async function exercise() {
  const counters = helper(counter);
  for (const [account, limit, unit, repeat, suffix = ''] of [
    ['x', 280, 'م', 280], ['x', 280, 'م', 281], ['x', 280, '👋🏽', 140],
    ['x', 280, '👋🏽', 141], ['x', 280, 'e\u0301', 281], ['x', 280, 'x', 256, ' https://example.com/article'],
    ['x', 280, 'عربي English 👋🏽', 1], ['threads', 500, '👋🏽', 250],
    ['threads', 500, '👋🏽', 250, 'م'], ['other', 500, '👋🏽', 1],
  ]) {
    const value = unit.repeat(repeat) + suffix;
    record('length', counter, { account, limit, unit, repeat, suffix }, counters.map(c => ({
      length: c.countLength(account, value), range: c.textSlicer(account, limit, value),
    })));
  }
  const linkFns = helper(links);
  for (const value of ['see https://example.com/Foo_(bar).', 'مرحبا https://example.com/x?a=1&amp;b=2', 'example.com', null]) {
    record('links', links, value, linkFns.map(m => [m.firstLink(value), m.hasLinks(value), m.stripLinks(value)]));
  }
  const codec = helper(minify);
  const post = { id: 'post1', content: 'مرحبا 👋🏽', state: 'QUEUE', publishDate: '2026-02-03T01:00:00Z',
    integration: { id: 'a', providerIdentifier: 'x' }, tags: [{ tag: { name: 'blue', orgId: 'o' } }] };
  for (const posts of [[], [post, { id: 'post2', state: 'DRAFT', integration: null, tags: [] }]]) {
    for (const view of ['calendar', 'history']) {
      const list = view === 'history';
      const input = list ? { posts, total: posts.length, page: 1, limit: 5, hasMore: false } : { posts };
      record(view, minify, input, codec.map(c => {
        const encoded = list ? c.minifyPostsList(input) : c.minifyPosts(input);
        const decoded = list ? c.expandPostsList(encoded) : c.expandPosts(encoded);
        assert.deepEqual(json(decoded), input);
        return encoded;
      }));
    }
  }
  for (const p of providers) {
    const { source, pair } = methods(p.file, p.name, 'maxLength');
    const argsList = p.id === 'x' ? [[], [true], [false], [[{ title: 'Verified', value: true }]],
      [[{ title: 'Verified', value: false }]], [false, { post_type: 'article' }], [true, { post_type: 'article' }]] : [[]];
    for (const args of argsList) {
      const values = pair.map(fn => fn(...args));
      assert(Number.isFinite(values[0]));
      record('limit', source, { adapter: p.id, args }, values);
    }
    if (['listmonk', 'wordpress', 'x'].includes(p.id)) {
      const inline = methods(p.file, p.name, 'inlineImages');
      for (const settings of [{}, { post_type: 'article' }]) {
        record('inlineImages', inline.source, { adapter: p.id, settings }, inline.pair.map(fn => fn(settings)));
      }
    }
  }
  const org = { id: 'org-1' }, user = { id: 'user-2' };
  const req = { clippingId: 'clip-3', uploadSession: 'upload-4' };
  // A recording double returns its arguments so a change in delegation is visible.
  for (const [key, cls, action, params, service, operation] of [
    ['root', 'RootController', 'getRoot', []],
    ['monitor', 'MonitorController', 'getMessagesGroup', ['drafts']],
    ['analytics', 'AnalyticsController', 'getPostAnalytics', [org, 'p', '7'], '_postsService', 'checkPostAnalytics'],
    ['notifications', 'NotificationsController', 'notifications', [user, org], '_notificationsService', 'getNotifications'],
    ['approved-apps', 'ApprovedAppsController', 'list', [user], '_oauthService', 'getApprovedApps'],
    ['settings', 'SettingsController', 'getTeam', [org], '_organizationService', 'getTeam'],
    ['sets', 'SetsController', 'getSets', [org], '_setsService', 'getSets'],
    ['webhooks', 'WebhookController', 'getStatistics', [org], '_webhooksService', 'getWebhooks'],
    ['signature', 'SignatureController', 'getSignatures', [org], '_signatureService', 'getSignaturesByOrgId'],
    ['clipping.widget', 'ClippingWidgetController', 'status', [org, req, '1'], '_clippingService', 'getWidgetProgress'],
    ['media.widget', 'MediaWidgetController', 'status', [org, req], '_mediaService', 'getUploadSession'],
    ['autopost', 'AutopostController', 'getAutoposts', [org], '_autopostsService', 'getAutoposts'],
    ['announcements', 'AnnouncementsController', 'getAnnouncements', [], '_announcementsService', 'getAnnouncements'],
    ['automations', 'AutomationsController', 'getAutomations', [org], '_automationService', 'getAutomations'],
    ['billing', 'BillingController', 'isTrialFinished', [{ isTrailing: true }]],
    ['billing', 'BillingController', 'isTrialFinished', [{ isTrailing: false }]],
    ['clipping', 'ClippingController', 'getClippings', [org, 2], '_clippingService', 'getClippings'],
    ['integrations', 'IntegrationsController', 'updateIntegrationGroup', [org, 'channel-2', { group: 'studio' }], '_integrationService', 'updateIntegrationGroup'],
    ['media', 'MediaController', 'getMedia', [org, 3, 'صورة'], '_mediaService', 'getMedia'],
    ['no.auth.integrations', 'NoAuthIntegrationsController', 'getIntegrations', [], '_integrationManager', 'getAllIntegrations'],
    ['oauth-app', 'OAuthAppController', 'getApp', [org], '_oauthService', 'getApp'],
    ['oauth', 'OAuthController', 'userinfoPost', ['fixture'], '_oauthService', 'getUserInfo'],
    ['payment', 'PaymentController', 'webhook', ['fixture', { rawBody: 'example', headers: {} }], '_paymentService', 'webhook'],
    ['public', 'PublicController', 'getComments', ['post-1'], '_postsService', 'getComments'],
    ['stripe', 'StripeController', 'stripe', [{ rawBody: 'offline', headers: {} }], '_paymentService', 'webhook'],
    ['third-party', 'ThirdPartyController', 'getThirdPartyList', [], '_thirdPartyManager', 'getAllThirdParties'],
  ]) {
    const { pair } = methods(route(key), cls, action);
    const receiver = service ? { [service]: { [operation]: (...args) => ({ operation, args }) } } : {};
    record(key, route(key), { action, params }, await Promise.all(pair.map(fn => fn.apply(receiver, json(params)))));
  }
  await boundaries(org, user);
  await clientExamples(org, user);
  buildExamples();
  const posts = methods(route('posts'), 'PostsController', 'createPost', {
    PostValidationException: class extends Error { constructor(data) { super(data.error); this.detail = data; } },
  });
  for (const [type, issue] of [
    ['draft', { emptyContent: true }], ['draft', { valid: false, tooLong: true }],
    ['schedule', { valid: false }], ['schedule', { errors: 'fixture error' }],
    ['schedule', { tooLong: true }], ['schedule', {}],
  ]) {
    const body = { type, posts: [{ id: 'p1' }, { id: 'p2' }] };
    const valid = { valid: true, errors: true, identifier: 'x', name: 'example' };
    const validation = [valid, { ...valid, ...issue }];
    const results = await Promise.all(posts.pair.map(async fn => {
      const calls = [];
      const _postsService = {
        validatePosts(...args) { calls.push(['validate', ...args]); return validation; },
        mapTypeToPost(data, id) { calls.push(['map', id]); return data; },
        createPost(id, data, via) { calls.push(['create', id, data.type, via]); return data.posts; },
      };
      try { return { posts: await fn.call({ _postsService }, org, body), calls }; }
      catch (error) { if (!error.detail) throw error; return { rejected: error.detail, calls }; }
    }));
    record('posts', route('posts'), { org, body, validation }, results);
  }
  for (const scheme of [null, 'fixture://return']) {
    const { pair } = methods(route('auth'), 'AuthController', 'mobileCallback',
      { URLSearchParams, process: { env: { MOBILE_APP_SCHEME: scheme } } },
      s => s.replace('postiz://auth/callback', 'postral://auth/callback'));
    const args = ['sample +', 'state&1'];
    const results = pair.map(fn => fn(...args, { redirect: (status, location) => ({ status, location }) }));
    assert.deepEqual(results, ['postiz', 'postral'].map(name => ({
      status: 302, location: (scheme || name + '://auth/callback') + '?code=sample+%2B&state=state%261',
    })));
    record('auth', route('auth'), { scheme, args }, results, !scheme);
  }
  // No SDK import or HTTP. Compile just the query encoder and default class.
  const sdkSource = side => ast(side, sdk).statements.filter(n => ts.isFunctionDeclaration(n) ||
    ts.isClassDeclaration(n)).map(n => n.getText()).join('\n');
  assert.equal(sdkSource(before).replace('class Postiz', 'class Postral')
    .replace('https://api.postiz.com', 'http://localhost:3000'), sdkSource(after));
  const clients = [before, after].map(side => {
    const exports = {};
    const fetch = async (url, options) => ({ json: () => ({ url, method: options.method, body: options.body }) });
    evaluate(sdkSource(side), { exports, fetch, URLSearchParams });
    return exports.default;
  });
  for (const endpoint of [null, 'http://fixture.invalid']) {
    const filters = { page: 0, state: 'draft + queued', label: 'عربي', skip: null };
    const results = await Promise.all(clients.map(Client =>
      new Client('fixture', endpoint || undefined).postList(filters)));
    assert.deepEqual(json(results), ['https://api.postiz.com', 'http://localhost:3000'].map(base => ({
      method: 'GET', url: (endpoint || base) +
        '/public/v1/posts?page=0&state=draft+%2B+queued&label=%D8%B9%D8%B1%D8%A8%D9%8A',
    })));
    record('sdk', sdk, { endpoint, filters }, results, !endpoint);
  }
}

// These are open runtime scenarios, one per register row. No evidence credit
// flows from this map or from an unchanged path.
const pending = [
  'Register a new and duplicate address. Compare activation state and errors.',
  'Sign in, reset a password and log out. Check session state and the mobile return on device.',
  'Create two organizations and compare memberships after reloading.',
  'Switch organizations with an open draft. Verify the active calendar and persisted selection.',
  'Run the same team edit as owner and reader. Compare denials and saved roles.',
  'Invite, accept, change role and remove a member. Check both accounts after reload.',
  'Rename a channel group and switch portfolios. Check scoped content and account visibility.',
  'Connect and disconnect a sandbox channel. Compare channel status after consent cancellation.',
  'Edit a bilingual thread with links and attachments. Compare rendered previews after save.',
  'Save a draft with incomplete channel settings. Reload and compare text, settings and media.',
  'Reschedule a post across midnight. Compare the stored instant and worker delivery count.',
  'Submit two scheduled items with distinct dates, then one invalid item. Compare writes and errors.',
  'Activate, pause and resume a recurring item. Compare generated dates and duplicate counts.',
  'Drag a post across a timezone boundary. Compare the date after refreshing both calendars.',
  'Restart a worker during a synthetic job. Compare retry state and duplicate receipts.',
  'Paginate published and failed posts. Compare ordering, remote links and status after restart.',
  'Render and validate channel variants at and above each limit. Compare sandbox payloads.',
  'Upload, reuse and delete a fixture image. Check retained references and thumbnails.',
  'Submit a sample video to a provider double. Compare processing, failure and retry state.',
  'Compare inline and attached image payloads, alt text and multi-image rejection.',
  'Seed two dated channel metrics. Compare aggregates and empty date ranges.',
  'Replay a deterministic writing response and a timeout. Compare draft changes and credits.',
  'Trigger a synthetic job result. Compare user-specific list, count and read state.',
  'Resolve a review comment and edit the draft. Determine whether either workflow gates publishing.',
  'Post and resolve a preview comment. Compare author, thread and resolved status.',
  'Have two members comment and edit concurrently. Compare saved revisions and visibility.',
  'Send a synthetic event to a recording sink. Compare payload and failed-delivery behavior.',
  'Exercise v1 list, create and delete on fixtures. Compare status, pagination and errors.',
  'Use an explicit local API base. Compare list, upload and deletion results with HTTP enabled locally.',
  'Run config:check with synthetic settings. Compare diagnostics, exit and command discovery. Verify the research task stays disabled by default.',
  'List tools and call a read-only tool in an isolated client. Compare capabilities and errors.',
  'Review permissions first. Compare approved popup flows using only a disposable browser profile.',
  'Compare error filters and statistics with a synthetic admin and ordinary user.',
  'Round-trip a debug post group with attachments. Compare IDs, dates and unresolved references.',
  'Start isolated services from empty storage. Restart and compare retained drafts and worker health.',
];
const controllerCases = {
  admin: 'Compare paginated errors and statistics for two roles.',
  analytics: 'Compare per-post results and date filtering against seeded data.',
  announcements: 'Create, list and delete one announcement. Check audience visibility.',
  'approved-apps': 'List and revoke a fixture grant. Check the refreshed list.',
  auth: 'Compare registration, activation, login and the mobile callback with a local identity double.',
  automations: 'Create and disable a rule. Check trigger counts after editing it.',
  autopost: 'Edit the recurrence interval and pause it. Compare the next job.',
  billing: 'Replay a cancellation against a billing double. Capture email and renewal state.',
  clipping: 'Submit a clip and compare list and detail during processing and failure.',
  'clipping.widget': 'Compare progress with seen enabled and disabled and inspect cache headers.',
  copilot: 'Stream a synthetic answer. Compare thread history and credit balance after interruption.',
  enterprise: 'Exercise provision and remove flows with isolated synthetic tenant data.',
  integrations: 'Edit channel group, nickname and activation. Compare the reloaded list.',
  media: 'Compare multipart upload results and missing media behavior after deletion.',
  'media.widget': 'Compare session progress after valid and empty multipart submissions.',
  monitor: 'Compare the queue status response and check actual worker state independently.',
  'no.auth.integrations': 'Use a synthetic connection link. Compare expiry and channel limit responses.',
  notifications: 'Compare unread count and list after opening the same notification twice.',
  'oauth-app': 'Create, edit and remove a local test application. Compare lifecycle responses.',
  oauth: 'Complete a consent round trip with a local client. Compare profile responses.',
  payment: 'Replay a synthetic payment notification through a stub. Compare errors and receipts.',
  posts: 'Create a multi-channel draft, reschedule, comment and delete. Check storage and history.',
  public: 'Open a shared preview and submit a comment. Compare the returned thread.',
  root: 'Compare status, content type and body on a fresh server.',
  sets: 'Create, update and delete a set. Compare list membership after each write.',
  settings: 'Change a role and a short-link preference. Compare permissions and saved values.',
  signature: 'Compare a missing default, assign one and verify it after editing.',
  stripe: 'Replay a recorded synthetic billing event via a double. Compare handling of duplicates.',
  'third-party': 'Import a fixture asset through an adapter double. Compare media references.',
  users: 'Change organization and timezone. Compare persisted profile after logout and login.',
  webhooks: 'Register an isolated recording sink, update it and compare synthetic event delivery.',
  'public.integrations': 'Compare post lifecycle, upload status and analytics through v1.',
  health: 'Compare health status and body with an available and disconnected Temporal fixture.',
};

// Exercise only the retained implementations with recording services.
// The Cloud profile and payment authority are tested separately with PostgreSQL.
async function changedRoutes() {
  const org={id:'org-test',name:'Team',users:[{role:'USER'}]};
  const user={id:'member-test',email:'member@example.invalid'};
  const builtin={process:{env:{FRONTEND_URL:'https://app.example.invalid'}}};
  const brand=s=>s.replaceAll('Postiz','Postral');
  const billing=route('billing');
  const cancel=methods(billing,'BillingController','cancel',{
    ...builtin, console:{log(){}},dayjs:time=>({
      isAfter:()=>time==='2030-01-01',format:()=> '1 Jan, 2030',
    }),
  },brand);
  for (const unchanged of [false,true]) {
    const results=await Promise.all(cancel.pair.map(async(fn,i)=>{
      const mail=[];
      const expected={cancel_at:'2030-01-01',unchanged};
      const result=await fn.call({
        provider:async()=>({setToCancel(id,flag){
          assert.equal(id,org.id); assert.equal(flag,true);
          return {...expected};
        }}),
        _notificationService:{sendEmail(to,subject,body){
          assert.equal(to,user.email);mail.push({subject,body});
        }},
      },org,user,{cancel:true});
      assert.deepEqual(json(result),expected);
      assert.equal(mail.length,unchanged?0:1);
      if(mail.length) {
        assert.equal(mail[0].subject,'Your '+(i?'Postral':'Postiz')+' subscription is set to cancel');
        assert(mail[0].body.includes('https://app.example.invalid/billing'));
      }
      return {result,mail};
    }));
    assert.equal(brand(JSON.stringify(results[0])),JSON.stringify(results[1]));
    record('billing',billing,{action:'cancel',unchanged},results,!unchanged);
  }

  const sync=methods(billing,'BillingController','sync',{},s=>s.replace(
    '    await this._paymentService.assertCanUseProvider',
    '    requirePaymentTransport();\n    await this._paymentService.assertCanUseProvider'));
  const blocked=await Promise.all(sync.pair.map(fn=>fn.call({
    assertNoOtherSubscribedAccount:async()=>true,
  },org,user,{provider:'fixture'})));
  assert.deepEqual(json(blocked),[{blocked:true},{blocked:true}]);
  record('billing',billing,{action:'sync',duplicate:true},blocked);
  const add=methods(billing,'BillingController','addSubscription',{},s=>s.replace(
    '    await this._subscriptionService.addSubscription',
    '    // The legacy operator action must not mint an unverified paid tier.\n'+
    '    requirePaymentTransport();\n    await this._subscriptionService.addSubscription'));
  const denied=await Promise.all(add.pair.map(async fn=>{
    try{await fn.call({},{subscription:'fixture'},user,org);}
    catch(error){assert.equal(error.message,'Unauthorized');return error.message;}
    assert.fail('ordinary account granted subscription');
  }));
  record('billing',billing,{action:'addSubscription',admin:false},denied);

  const link=route('no.auth.integrations');
  const start=methods(link,'NoAuthIntegrationsController','startConnectLink',{
    HttpException:class extends Error{constructor(message,status){super(message);this.status=status;}},
    AuthorizationActions:{Create:'create'},Sections:{CHANNEL:'channel'},
  },brand);
  for(const expired of [true,false]){
    const responses=await Promise.all(start.pair.map(async fn=>{
      let checks=0;
      try {
        await fn.call({
          _integrationService:{getConnectLinkOrganization:async()=>org.id},
          _organizationService:{getOrgById:async()=>expired?null:org},
          _permissionsService:{check:async()=>({can(a,b){
            assert.equal(a,'create');assert.equal(b,'channel');checks++;return false;
          }})},
        },'synthetic-link',{},{});
      } catch(error){
        assert.equal(error.status,expired?404:400);
        assert.equal(checks,expired?0:1);
        return {status:error.status,message:error.message};
      }
      assert.fail('unavailable link accepted');
    }));
    assert.equal(brand(responses[0].message),responses[1].message);
    record('no.auth.integrations',link,{expired},responses,!expired);
  }
  const self=methods(route('users'),'UsersController','getSelf',builtin,s=>s.replace(
    '    // @ts-ignore',`    if (process.env.POSTRAL_CLOUD_PREVIEW === '1') {
      const profile = await cloudProfile(this.db, organization.id, user.id);
      return {
        ...user, orgId: organization.id, orgName: organization.name,
        totalChannels: profile.options.channel, tier: profile.tier,
        cloudOptions: profile.options, role: profile.role, isLifetime: false,
        admin: !!user.isSuperAdmin && !impersonate, impersonate: !!impersonate,
        isTrailing: profile.isTrailing, allowTrial: profile.allowTrial,
        streakSince: organization.streakSince || null, publicApi: '',
      };
    }
`+'    // @ts-ignore'));
  for(const admin of [false,true]){
    const values=await Promise.all(self.pair.map(async fn=>{
      const profile=await fn.call({_orgService:{canSeeApiKey:async()=>false}},
        {id:user.id,isSuperAdmin:admin},org,{cookies:{},headers:{}});
      assert.equal(profile.admin,admin);
      assert.equal(profile.orgId,org.id);
      assert.equal(profile.role,'USER');
      assert.equal(profile.publicApi,'');
      assert.equal(profile.totalChannels,10000);
      return profile;
    }));
    record('users',route('users'),{billing:false,admin},values);
  }
}

async function boundaries(org, user) {
  await changedRoutes();
  const users = methods(route('users'), 'UsersController', 'getOrgs');
  const memberships = [false, true].map((disabled, index) =>
    ({ id: 'org-' + index, name: 'Team ' + index, users: [{ disabled }], internal: true }));
  record('users', route('users'), { user, memberships }, await Promise.all(users.pair.map(async fn => {
    const found = await fn.call({ _orgService: { getOrgsByUserId(id) {
      assert.equal(id, user.id);
      return json(memberships);
    } } }, user);
    assert.deepEqual(json(found), [{ id: 'org-0', name: 'Team 0', users: [{ disabled: false }] }]);
    return found;
  })));
  const groups = methods(publicV1, 'PublicIntegrationsController', 'listGroups',
    { Sentry: { metrics: { count() {} } } });
  record('public.integrations', publicV1, { org, memberships }, await Promise.all(groups.pair.map(async fn => {
    const result = await fn.call({ _integrationService: { customers(id) {
      assert.equal(id, org.id);
      return json(memberships);
    } } }, org);
    assert.deepEqual(json(result), memberships.map(({id, name}) => ({id, name})));
    return result;
  })));
  const admin = methods(route('admin'), 'AdminController', 'listPlatforms');
  const guard = methods(route('admin'), 'AdminController', 'assertSuperAdmin', {
    HttpException: class extends Error { constructor(message, status) { super(message); this.status = status; } },
  });
  for (const isSuperAdmin of [true, false]) {
    record('admin', route('admin'), { isSuperAdmin }, await Promise.all(admin.pair.map(async (fn, index) => {
      let calls = 0;
      const receiver = { assertSuperAdmin: guard.pair[index], _errorsService: { listPlatforms() { calls++; return ['fixture']; } } };
      let response;
      try { response = await fn.call(receiver, { isSuperAdmin }); }
      catch (error) { assert.equal(error.status, 400); response = { status: error.status }; }
      assert.equal(calls, Number(isSuperAdmin));
      return { response, calls };
    })));
  }
  const enterprise = methods(route('enterprise'), 'EnterpriseController', 'deleteChannel');
  record('enterprise', route('enterprise'), { resolved: null }, await Promise.all(enterprise.pair.map(async fn => {
    let calls = 0;
    const result = await fn.call({ verifyEnterpriseToken() { calls++; return null; } }, 'fixture');
    assert.equal(calls, 1);
    assert.equal(result.success, false);
    return result;
  })));
  for (const action of ['agent', 'chatAgent']) {
    let warnings = 0;
    const handlers = methods(route('copilot'), 'CopilotController', action, {
      process: { env: {} }, Logger: { warn() { warnings++; } },
    }, source => source.replace('      return;', "      res.status(503).json({ code: 'AI_UNAVAILABLE' });\n      return;"));
    const observed = [];
    for (const fn of handlers.pair) {
      warnings = 0;
      const responses = [];
      const res = { status(status) { return { json(body) { responses.push([status, body.code]); } }; } };
      assert.equal(await fn.call({}, {}, res, org), undefined);
      assert.equal(warnings, 1);
      assert.deepEqual(responses, observed.length ? [[503, 'AI_UNAVAILABLE']] : []);
      observed.push({ warnings, returned: 'undefined', responses });
    }
    record('copilot', route('copilot'), { action, configured: false }, observed, true);
  }
  const path = 'apps/orchestrator/src/health.controller.ts';
  for (const available of [true, false]) {
    let closed = 0;
    const health = methods(path, 'HealthController', 'getHealthStatus', {
      process: { env: {} }, setTimeout() {},
      Connection: { async connect() {
        return { workflowService: { async describeNamespace({ namespace }) {
          assert.equal(namespace, 'default');
          if (!available) throw new Error('unavailable');
        } }, async close() { closed++; } };
      } },
    });
    const outputs = [];
    for (const fn of health.pair) {
      closed = 0;
      const value = await fn({ status: code => ({ json: body => ({code, body}) }) });
      assert.equal(value.code, available ? 200 : 500);
      assert.equal(closed, 1);
      outputs.push({ ...value, closed });
    }
    record('health', path, { available }, outputs);
  }
}

async function clientExamples(org, user) {
  for (const enabled of [true, false]) {
    const register = methods(route('auth'), 'AuthController', 'canRegister', { Provider: { LOCAL: 'local' } });
    record('registration', route('auth'), { enabled }, await Promise.all(register.pair.map(async fn => {
      const result = await fn.call({ _authService: { canRegister(provider) {
        assert.equal(provider, 'local');
        return enabled;
      } } });
      assert.equal(result.register, enabled);
      return result;
    })));
  }
  const connections = methods(route('integrations'), 'IntegrationsController', 'getIntegrationList');
  record('channels', route('integrations'), { org, list: [] }, await Promise.all(connections.pair.map(async fn => {
    const calls = [];
    const response = await fn.call({ _integrationService: {
      async getIntegrationsList(id) { calls.push(['list', id]); return []; },
      async fillMissingScopes(id, list) { calls.push(['refresh', id, list]); },
    } }, org);
    assert.deepEqual(calls, [['list', org.id], ['refresh', org.id, []]]);
    assert.equal(response.integrations.length, 0);
    return { response, calls };
  })));
  const selection = methods(route('users'), 'UsersController', 'changeOrg', {
    process: { env: { FRONTEND_URL: 'https://fixture.invalid' } },
    Date: class extends Date { static now() { return 0; } },
    getCookieUrlFromDomain: () => 'fixture.invalid',
  });
  record('select', route('users'), { org }, selection.pair.map(fn => {
    const output = [];
    fn(org.id, { cookie: (...args) => output.push(args), status(code) {
      return { send() { output.push(code); } };
    } });
    assert.equal(output[0][1], org.id);
    assert.equal(output[1], 200);
    return output;
  }));
  // Assert the service contract independently, including argument order and
  // error propagation. Agreement alone can conceal a shared regression.
  const tag = { name: 'فريق', color: '#445566' };
  const range = { startDate: '2026-01-01', endDate: '2026-01-31', customer: 'client-one' };
  const query = { page: 2, limit: 10, integrations: ['channel-1'], customer: range.customer };
  const search = { ...range, keywords: 'فريق', cursor: 20 };
  for (const [group, action, args, expected, operation = action, key] of [
    ['postMetrics', 'getStatistics', ['post-1'], [org.id, 'post-1']],
    ['postHistory', 'getMissingContent', ['post-1'], [org.id, 'post-1']],
    ['postHistory', 'getReleaseURL', ['post-1'], [org.id, 'post-1']],
    ['postHistory', 'updateReleaseId', ['post-1', 'release-1'], [org.id, 'post-1', 'release-1']],
    ['tags', 'getTags', [], [org.id], 'getTags', 'tags'],
    ['tags', 'createTag', [tag], [org.id, tag]],
    ['tags', 'editTag', [tag, 'tag-1'], ['tag-1', org.id, tag]],
    ['tags', 'deleteTag', ['tag-1'], ['tag-1', org.id]],
    ['calendarQuery', 'getPosts', [range], [org.id, range], 'getPostsMinified'],
    ['slots', 'findSlot', [], [org.id], 'findFreeDateTime', 'date'],
    ['calendarQuery', 'getPostsList', [query], [org.id, query]],
    ['calendarQuery', 'searchPosts', [search], [org.id, search]],
  ]) {
    const { pair } = methods(route('posts'), 'PostsController', action);
    for (const reject of [false, true]) {
      record(group, route('posts'), { action, args, reject }, await Promise.all(pair.map(async fn => {
        const calls = [];
        const failure = Error('fixture service unavailable');
        const value = key === 'tags' ? [tag] : key === 'date' ? '2026-01-02T12:00:00Z' : { id: 'fixture' };
        const receiver = { _postsService: { async [operation](...params) {
          calls.push(json(params));
          if (reject) throw failure;
          return json(value);
        } } };
        let response;
        try {
          response = json(await fn.call(receiver, ...json([org, ...args])));
          assert(!reject, 'Handler swallowed a service failure');
          assert.deepEqual(response, key ? { [key]: value } : value);
        } catch (error) {
          if (!reject || error !== failure) throw error;
          response = { error: failure.message };
        }
        assert.deepEqual(calls, [expected]);
        return { calls, response };
      })));
    }
  }
  const short = methods(route('posts'), 'PostsController', 'shouldShortlink');
  for (const ask of [false, true]) {
    const messages = ['رابط https://example.invalid', 'Second message'];
    record('shortDecision', route('posts'), { ask, messages }, await Promise.all(short.pair.map(async fn => {
      const calls = [];
      const response = await fn.call({ _shortLinkService: { askShortLinkedin(values) {
        calls.push(json(values)); return ask;
      } } }, { messages: json(messages) });
      assert.deepEqual(calls, [messages]);
      assert.deepEqual(json(response), { ask });
      return { calls, response };
    })));
  }
  for (const [group, action, operation, args] of [
    ['slots', 'findSlotIntegration', 'findFreeDateTime', [org, 'channel-1']],
    ['comment', 'createComment', 'createPublicComment', [org, user, 'post-1', { comment: 'مراجعة' }, '192.0.2.1']],
    ['resolve', 'resolveComment', 'resolveComment', [org, 'comment-1', { resolved: true }]],
    ['resolve', 'resolveComment', 'resolveComment', [org, 'comment-1', { resolved: false }]],
    ['export', 'getPostGroupDebugExport', 'getPostGroupDebugExport', [org, { isSuperAdmin: true }, 'group-1']],
  ]) {
    const { pair } = methods(route('posts'), 'PostsController', action);
    record(group, route('posts'), { action, args }, await Promise.all(pair.map(async fn => {
      const calls = [];
      const response = await fn.call({ _postsService: { [operation](...params) {
        calls.push(params); return 'fixture';
      } } }, ...json(args));
      assert.equal(calls.length, 1);
      assert(calls[0].includes(org.id));
      return { response, calls };
    })));
  }
  const youtube = providers.find(p => p.file.endsWith('/youtube.provider.ts'));
  const validation = methods(youtube.file, youtube.name, 'checkValidity', {}, code => code.replace(
    "    if ((firstItems?.[0]?.path?.indexOf?.('mp4') ?? -1) === -1) {",
    text(fs.readFileSync('tools/youtube-validation.txt')).trimEnd()));
  const one = 'You need one media', invalid = 'Item must be a video';
  for (const [files, old, current = old] of [
    [null, one], [[], one], [['a.png'], invalid], [['a.mp4'], true],
    [['a.mp4', 'b.mp4'], one], [['mp4-not-video.txt'], true, invalid],
    [['https://example.mp4'], true, invalid], [['.mp4'], true, invalid],
    [['https://media.invalid/clip.MP4?download=1'], invalid, true],
    [['https://media.invalid/clip.mp4?download=1'], true],
    [['a.MP4'], invalid, true], [['a.mp4?download=1#t=3'], true],
    [['a.png?format=mp4'], true, invalid], [['folder.mp4/a.txt'], true, invalid],
  ]) {
    const input = files ? [files.map(path => ({path}))] : [];
    const result = await Promise.all(validation.pair.map(fn => fn(json(input))));
    assert.deepEqual(result, [old, current]);
    record('video', youtube.file, input, result, old !== current);
  }
  const config = 'apps/commands/src/tasks/configuration.ts';
  for (const issues of [[], ['missing synthetic setting']]) {
    let log;
    const report = methods(config, 'ConfigurationTask', 'create', {
      ConfigurationChecker: class {
        readEnvFromProcess() { log.push('read synthetic environment'); }
        check() { log.push('check'); }
        hasIssues() { return Boolean(issues.length); }
        getIssues() { return issues; }
        getIssuesCount() { return issues.length; }
      },
      console: Object.fromEntries(['warn','log','error'].map(level => [level, (...args) => log.push([level, ...args])])),
    });
    record('config', config, issues, report.pair.map(fn => {
      log = [];
      const returned = fn();
      assert.equal(log.some(line => line[0] === 'error'), Boolean(issues.length));
      return { log, returned };
    }));
  }
  const mcp = 'libraries/nestjs-libraries/src/chat/start.mcp.ts';
  const source = side => ast(side, mcp).statements.filter(ts.isVariableStatement)
    .flatMap(s => [...s.declarationList.declarations])
    .find(d => d.name.getText() === 'fixAcceptHeader').initializer.getText();
  assert.equal(source(before), source(after));
  for (const rawHeaders of [[], ['aCcEpT', 'application/json']]) {
    record('mcp', mcp, rawHeaders, [before, after].map(side => {
      const input = { headers: {}, rawHeaders: [...rawHeaders] };
      evaluate('(' + source(side) + ')', {})(input);
      assert.equal(input.rawHeaders.length, 2);
      assert.equal(input.rawHeaders[1], input.headers.accept);
      return input;
    }));
  }
}

function buildExamples() {
  // Run only the extension's locale packager against a read-only, in-memory tree.
  const plugin = 'apps/extension/custom-vite-plugins.ts';
  const source = side => ast(side, plugin).statements.find(n =>
    ts.isFunctionDeclaration(n) && n.name?.text === 'crxI18n').getText().replace(/^export /, '');
  assert.equal(source(before), source(after));
  for (const localize of [true, false]) {
    record('extensionLocales', plugin, { localize }, [before, after].map(side => {
      const locales = { 'ar/messages.json': 'مسودة', 'en/messages.json': 'Draft' };
      const make = evaluate(source(side) + '\ncrxI18n', {
        __dirname: '/fixture', resolve: require('node:path').posix.resolve,
        fs: { readdirSync: () => [...Object.keys(locales), 'ignored.txt'],
          readFileSync: file => locales[file.slice('/fixture/locales/'.length)] },
      });
      const plugin = make({ localize, src: 'locales' });
      const assets = [];
      if (!localize) assert.equal(plugin, null);
      else plugin.buildStart.handler.call({ emitFile: asset => assets.push(asset) });
      assert.deepEqual(json(assets), localize ? Object.entries(locales).map(([file, value]) =>
        ({ type: 'asset', source: value, fileName: '_locales/' + file })) : []);
      return assets;
    }));
  }
  // Ask Compose to resolve the configuration. Never start or pull an image,
  // read an operator environment file, or save the interpolated environment.
  for (const file of ['docker-compose.dev.yaml', 'docker-compose.yaml']) {
    const linux = process.platform === 'win32';
    const args = ['-i', 'PATH=/usr/local/bin:/usr/bin:/bin', 'HOME=/nonexistent',
      'JWT_SECRET=synthetic-fixture-only', 'docker', 'compose', '--env-file', '/dev/null',
      '-p', 'postral-fixture', '-f', '-', 'config', '--services'];
    const serviceLists = [before, after].map(side => {
        const services = execFileSync(linux ? 'wsl.exe' : 'env', linux ?
          ['-d', process.env.POSTRAL_WSL_DISTRO || 'Ubuntu', '--', 'env', ...args] : args,
          { input: side.get(file), windowsHide: true, encoding: 'utf8', timeout: 30000,
            stdio: ['pipe', 'pipe', 'pipe'] }).trim().split(/\s+/);
        assert(services.includes('temporal'));
        assert(services.every(n => /^[\w.-]+$/.test(n)));
        return services.map(n => n.replace(/^postiz(?=-|$)/, 'postral')).sort();
      });
    const removed = file === 'docker-compose.yaml';
    if (removed) {
      assert.equal(serviceLists[0].length, 9);
      assert(serviceLists[0].includes('spotlight'));
      assert.match(after.get(file), /^  spotlight:\n    profiles: \["diagnostics"\]$/m);
    }
    assert.deepEqual(serviceLists[0].filter(name => !removed || name !== 'spotlight'), serviceLists[1]);
    record('compose', file, { operation: 'config --services', renamed: 'postiz to postral' }, serviceLists, removed);
  }
}

const casesByFeature = {
  32: ['extensionLocales'], 35: ['compose'],
  1: ['registration'], 4: ['select'], 5: ['admin'], 8: ['channels'], 15: ['slots'],
  19: ['video'], 24: ['resolve'], 26: ['comment'], 30: ['config'], 31: ['mcp'], 34: ['export'],
  3: ['users'], 7: ['integrations'], 18: ['media'], 22: ['copilot'], 25: ['public'],
  28: ['public.integrations'], 33: ['admin'],
  2: ['auth'], 6: ['settings'], 9: ['shortDecision', 'length', 'links'], 10: ['tags', 'posts'], 11: ['posts'],
  12: ['posts'], 13: ['autopost'], 14: ['calendarQuery', 'calendar'], 16: ['postHistory', 'history'],
  17: ['limit', 'length', 'inlineImages'], 20: ['inlineImages'], 21: ['postMetrics', 'analytics'],
  23: ['notifications'], 27: ['webhooks'], 29: ['sdk'],
};
const notes = {
  1: 'Registration and OAuth share candidate files. The changed callback is separate from registration.',
  2: 'Generic OAuth configuration names and default mobile scheme changed. Removed images and testimonials are listed as missing.',
  3: 'The generated fallback email now uses the reserved postral.invalid domain. Account lookup error text changed.',
  4: 'Organization switching is a candidate for workspace behavior. Independent workspace semantics are unconfirmed.',
  7: 'Organization and channel grouping are candidates. No standalone brand model established by this comparison.',
  8: 'The channel-limit error text changed. Provider consent was not exercised.',
  9: 'Composer and provider guidance changed. Link helper comment examples changed but compiled behavior matched the tested inputs.',
  10: 'The handler accepts incomplete channel settings for drafts but rejects an empty-content flag on both sides.',
  11: 'The handler rejects empty settings, provider errors and over-limit flags in the scheduled cases. No workflow ran.',
  12: 'CreatePostDto accepts posts[] and per-channel dates. The controller double compares validation and forwarding only.',
  14: 'Calendar JSON compression and expansion retained the fixture date, tags, text and channel.',
  16: 'Paginated post compression and expansion matched. No provider receipts or storage queries ran.',
  17: 'Adapter limits matched. Mastodon client name and Tumblr and WordPress user agents changed outside the fixtures.',
  19: 'YouTube filename validation now checks the extension before any query or fragment and accepts uppercase MP4. It does not decode media or qualify an upload.',
  20: 'Inline image decisions matched on three adapters. Upload and rendering remain open.',
  22: 'With no credentials both endpoints warn and return. Model output and usage accounting remain untested.',
  24: 'Review comments are candidates. A mandatory approval state has not been demonstrated.',
  25: 'The preview now builds a per-preview locale catalog and the comment button label changed.',
  26: 'Comment localization changed. The team settings controller declaration matched.',
  28: 'The versioned controller is additional to the public preview controller returned by the register.',
  29: 'The SDK default base changes from a hosted API to loopback. An explicit test endpoint produced the same query.',
  30: 'The agent command now requires explicit research consent, organization, prompt and provider configuration.',
  31: 'The advertised MCP server name changed. No client session ran.',
  32: 'Isolated localization plugin with two in-memory locales. No browser permissions granted or background worker executed.',
  34: 'Debug export and media import are separate candidate flows.',
  35: 'Compose omits Spotlight on the main profile. The development service list matches after namespace changes. No containers started.',
  auth: 'Default mobile return scheme changed. Explicit scheme and query encoding matched.',
  billing: 'Cancellation email text changed.',
  'no.auth.integrations': 'Channel-limit messages changed.',
  'public.integrations': 'Besides package references, the connection page comment changed.',
};
function tally(values) {
  const counts = {};
  for (const value of values) counts[value] = (counts[value] || 0) + 1;
  return counts;
}
// Each exception must identify a reviewed input. Do not turn a new difference
// into a match merely because another input in the same group already differs.
function reviewDifferences(rows) {
  const reviewed = new Map([
    ['mp4-not-video.txt', ['video-name', 'An mp4 substring in a text filename is insufficient.']],
    ['https://example.mp4', ['video-host', 'The hostname has no file path.']],
    ['.mp4', ['video-stem', 'A bare extension has no filename stem.']],
    ['https://media.invalid/clip.MP4?download=1', ['video-url-case', 'Ignore the query and accept the uppercase extension.']],
    ['a.MP4', ['video-file-case', 'Accept the uppercase extension on a local name.']],
    ['a.png?format=mp4', ['video-query', 'A query parameter does not change the filename.']],
    ['folder.mp4/a.txt', ['video-folder', 'A parent folder does not establish the extension.']],
    ['billing', ['cancel-brand', 'Cancellation email uses the Postral name.']],
    ['no.auth.integrations', ['channel-brand', 'The full-channel error names the Postral workspace.']],
    ['compose', ['compose-spotlight', 'Spotlight requires the diagnostics profile.']],
    ['auth', ['mobile-callback', 'A client registered only for the old scheme needs a new callback registration.']],
    ['agent', ['agent-unavailable', 'Close the unavailable agent request with HTTP 503.']],
    ['chatAgent', ['chat-unavailable', 'Close the unavailable chat request with HTTP 503.']],
    ['sdk', ['sdk-base', 'A hosted client must set the server base explicitly.']],
  ]);
  const differences = fixtures.filter(f => f.result === 'DIFFERENT');
  for (const f of differences) {
    const key = f.group === 'copilot' ? f.input.action : f.group === 'video' ? f.input[0][0].path : f.group;
    assert(reviewed.has(key), 'Unreviewed or repeated difference: ' + key);
    const [id, reason] = reviewed.get(key);
    reviewed.delete(key);
    const classification = f.group === 'copilot' ? 'RESPONSE_CORRECTION' : f.group === 'video' ? 'VALIDATION_CORRECTION' :
      ['billing','no.auth.integrations'].includes(f.group) ? 'IDENTITY_CHANGE' :
      f.group === 'compose' ? 'OPTIONAL_DIAGNOSTIC' : 'BREAKING_DEFAULT';
    const linked = rows.filter(r => r.fixtureGroups[f.group] &&
      [...r.source, ...r.supplemental].includes(f.path)).map(r => r.id);
    assert(linked.length, id);
    f.review = { id, classification, reason, rows: linked };
  }
  assert.equal(reviewed.size, 0, 'A reviewed difference disappeared');
  return tally(differences.map(f => f.review.classification));
}
function compareRow({ id, feature, source }) {
  const key = id.startsWith('SRC-') ? feature.replace(/\.controller\.ts$/, '') : Number(id.slice(-2));
  const runtimeCase = typeof key === 'number' ? pending[key - 1] : controllerCases[key];
  assert(runtimeCase, id);
  const supplemental = extra[key] || [];
  const paths = [...new Set([...source, ...supplemental])];
  const controllerFiles = paths.filter(path => routes[path]);
  const requested = typeof key === 'number' ? casesByFeature[key] || [] : [key];
  const checks = fixtures.filter(f => requested.includes(f.group) && paths.includes(f.path));
  if (typeof key === 'number') assert(requested.every(k => checks.some(f => f.group === k)), id);
  else assert(checks.length, 'Controller without executable fixture ' + key);
  const counts = tally(paths.map(p => sources[p].result));
  const declarations = controllerFiles.map(p => routes[p].result);
  const differences = checks.filter(f => f.result === 'DIFFERENT').map(f => f.group);
  const changedBodies = controllerFiles.flatMap(p => routes[p].changedBodies);
  const result = declarations.includes('DIFFERENT') ? 'CONTRACT_DIFFERENCE' :
    differences.length ? 'FIXTURE_DIFFERENCE' : !source.length ? 'REGISTER_GAP' :
    counts.missing ? 'MISSING_PATHS' : counts.changed ? 'SOURCE_DIFFERENCE' :
    counts.namespaceOnly ? 'NAMESPACE_ONLY' : 'SOURCE_MATCH';
  return {
    id, feature, result, source, supplemental, counts,
    scope: ['source', ...(declarations.length ? ['route signatures'] : []),
      ...(checks.length ? ['isolated fixtures'] : [])],
    contracts: tally(declarations), changedBodies,
    fixtureGroups: tally(checks.map(f => f.group)), fixtures: tally(checks.map(f => f.result)),
    ...(notes[key] && { observation: notes[key] }),
    pendingRuntime: runtimeCase,
    acceptance: 'Match observable results, errors and state for this case on both versions. Review intentional differences separately.',
  };
}
async function main() {
  assert(process.argv.length === 2 || (process.argv.length === 3 && process.argv[2] === '--check'));
  await exercise();
  const boundaries = await require('./controller-boundaries.cjs')({routes,invoked,before,classes,methods,ts});
  assert.equal(boundaries.length,216);
  assert.equal(invoked[0].size,275);
  const rows = parity.map(compareRow);
  assert(rows.every(row => Object.keys(row.fixtureGroups).length > 0), 'Every comparison needs a paired example');
  assert.deepEqual(invoked[0], invoked[1], 'Different controller handlers ran on each side');
  for (const [path, entry] of Object.entries(routes)) {
    entry.pairedHandlers = entry.endpoints.map(e => e.split(' ').at(-1))
      .filter(handler => invoked[0].has(path + '#' + handler));
    assert(entry.pairedHandlers.length, 'No paired handler in ' + path);
  }
  const counts = rows.map(row => Object.values(row.fixtures).reduce((n, count) => n + count, 0));
  const summary = {
    rows: rows.length, rowsWithFixtures: rows.filter(r => r.scope.includes('isolated fixtures')).length,
    results: tally(rows.map(r => r.result)),
    sources: tally(Object.values(sources).map(s => s.result)),
    controllers: tally(Object.values(routes).map(c => c.result)),
    routes: Object.values(routes).reduce((n, c) => n + c.endpoints.length, 0),
    changedBodies: Object.values(routes).flatMap(c => c.changedBodies),
    fixtures: tally(fixtures.map(f => f.result)), groups: tally(fixtures.map(f => f.group)),
    differences: reviewDifferences(rows),
    coverage: {
      pairedHandlers: invoked[0].size,
      additionalBoundaryChecks: boundaries.length,
      injectedFailures: boundaries.filter(row=>row.calls.length).length,
      changedHandlersWithoutPair: Object.values(routes).flatMap(r =>
        r.changedBodies.filter(handler => !r.pairedHandlers.includes(handler))),
      fixtureLinks: counts.reduce((sum, n) => sum + n, 0),
      rowsByFixtureCount: tally(counts),
    },
    externalCalls: 0, endToEndRuns: 0,
  };
  const report = {
    referenceTree, candidate: 'Current checkout, selected source paths only',
    status: 'PARTIAL', scope: 'Source comparison, TypeScript route declarations and isolated synthetic fixtures. See docs/parity.md.',
    tools: { typescript: ts.version, twitterText: require('twitter-text/package.json').version },
    inventorySha256: digest(JSON.stringify(sources)),
    summary, rows, routes, fixtures, sources, boundaries,
  };
  const output = JSON.stringify(report, null, 2) + '\n';
  assert(Buffer.byteLength(output) < 500000);
  if (process.argv.includes('--check')) {
    if (text(fs.readFileSync(destination)) !== output) throw Error('P05 comparison changed. Regenerate and inspect the differences.');
  } else fs.writeFileSync(destination, output);
  console.log(summary);
  // A stricter authorization policy remains a visible difference. Require it
  // exactly once and compare the full ordered declaration array on both sides.
  const billing = 'apps/backend/src/api/routes/billing.controller.ts';
  assert.deepEqual(Object.keys(routes).filter(p => routes[p].result !== 'MATCH'), [billing]);
  const { referenceDeclarations, currentDeclarations } = routes[billing];
  const expected = structuredClone(referenceDeclarations);
  const sync = expected.filter(d => d.handler === 'BillingController.sync' && d.endpoint === 'POST /billing/sync');
  assert.equal(sync.length, 1);
  sync[0].signature = sync[0].signature.replace(
    "  async sync(", "  @CheckPolicies([AuthorizationActions.Create, Sections.ADMIN])\n  async sync(");
  assert.notDeepEqual(referenceDeclarations, expected);
  assert.deepEqual(currentDeclarations, expected, 'Unreviewed billing contract drift');
  assert.equal(summary.routes, 275);
  assert.deepEqual(summary.coverage.changedHandlersWithoutPair, []);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
