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
  2: [route('auth')], 3: [route('users')], 4: [route('users')], 5: [route('settings')],
  6: [route('settings')], 7: [route('integrations')],
  9: [counter, links], 10: [route('posts'), postDto], 11: [route('posts'), postDto],
  12: [route('posts'), postDto], 14: [minify, route('posts')], 16: [minify, route('posts')],
  17: [counter, ...providers.map(p => p.file)], 19: [route('media')],
  20: providers.filter(p => ['wordpress', 'listmonk', 'x'].includes(p.id)).map(p => p.file),
  24: [route('posts')], 25: [route('posts')], 26: [route('posts'), route('settings')],
  28: [publicV1], 34: [route('posts'), route('third-party')],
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
  return { source: a.path, pair: [a, b].map(m => evaluate(m.code, environment)) };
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
  ]) {
    const { pair } = methods(route(key), cls, action);
    const receiver = service ? { [service]: { [operation]: (...args) => ({ operation, args }) } } : {};
    record(key, route(key), { action, params }, await Promise.all(pair.map(fn => fn.apply(receiver, json(params)))));
  }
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
    record('auth', route('auth'), { scheme, args }, pair.map(fn =>
      fn(...args, { redirect: (status, location) => ({ status, location }) })), !scheme);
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
    record('sdk', sdk, { endpoint, filters }, await Promise.all(clients.map(Client =>
      new Client('fixture', endpoint || undefined).postList(filters))), !endpoint);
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

const casesByFeature = {
  2: ['auth'], 6: ['settings'], 9: ['length', 'links'], 10: ['posts'], 11: ['posts'],
  12: ['posts'], 13: ['autopost'], 14: ['calendar'], 16: ['history'],
  17: ['limit', 'length', 'inlineImages'], 20: ['inlineImages'], 21: ['analytics'],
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
  12: 'No register path. CreatePostDto accepts posts[] and per-channel dates. The controller double only compares validation and forwarding.',
  14: 'Calendar JSON compression and expansion retained the fixture date, tags, text and channel.',
  16: 'Paginated post compression and expansion matched. No provider receipts or storage queries ran.',
  17: 'Adapter limits matched. Mastodon client name and Tumblr and WordPress user agents changed outside the fixtures.',
  20: 'Inline image decisions matched on three adapters. Upload and rendering remain open.',
  22: 'The removed repository guidance file matched the filename search. It is unrelated to writing at runtime.',
  24: 'Review comments are candidates. A mandatory approval state has not been demonstrated.',
  25: 'The preview now builds a per-preview locale catalog and the comment button label changed.',
  26: 'Comment localization changed. The team settings controller declaration matched.',
  28: 'The versioned controller is additional to the public preview controller returned by the register.',
  29: 'The SDK default base changes from a hosted API to loopback. An explicit test endpoint produced the same query.',
  30: 'The agent command now requires explicit research consent, organization, prompt and provider configuration.',
  31: 'The advertised MCP server name changed. No client session ran.',
  32: 'Manifest only. No extension code executed or browser permissions granted.',
  34: 'Debug export and media import are separate candidate flows.',
  35: 'Compose selects a local engineering image with pulling disabled for the application.',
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
  const rows = parity.map(compareRow);
  const summary = {
    rows: rows.length, rowsWithFixtures: rows.filter(r => r.scope.includes('isolated fixtures')).length,
    results: tally(rows.map(r => r.result)),
    sources: tally(Object.values(sources).map(s => s.result)),
    controllers: tally(Object.values(routes).map(c => c.result)),
    routes: Object.values(routes).reduce((n, c) => n + c.endpoints.length, 0),
    changedBodies: Object.values(routes).flatMap(c => c.changedBodies),
    fixtures: tally(fixtures.map(f => f.result)), groups: tally(fixtures.map(f => f.group)),
    externalCalls: 0, endToEndRuns: 0,
  };
  const report = {
    referenceTree, candidate: 'Current checkout, selected source paths only',
    status: 'PARTIAL', scope: 'Source comparison, TypeScript route declarations and isolated synthetic fixtures. See docs/parity.md.',
    tools: { typescript: ts.version, twitterText: require('twitter-text/package.json').version },
    inventorySha256: digest(JSON.stringify(sources)),
    summary, rows, routes, fixtures, sources,
  };
  const output = JSON.stringify(report, null, 2) + '\n';
  assert(Buffer.byteLength(output) < 500000);
  if (process.argv.includes('--check')) {
    if (text(fs.readFileSync(destination)) !== output) throw Error('P05 comparison changed. Regenerate and inspect the differences.');
  } else fs.writeFileSync(destination, output);
  console.log(summary);
  assert(!summary.controllers.DIFFERENT, 'Controller contract drift');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
