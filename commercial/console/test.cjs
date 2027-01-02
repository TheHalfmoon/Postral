// Run with node --test commercial/console/test.cjs from a checkout with workspace dependencies.
// Exercises the real preview pages and component against synthetic API responses.
const { test, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { compileFunction } = require('node:vm');
const { JSDOM } = require('jsdom');
const ts = require('typescript');
const React = require('react');
const catalog = require('../../libraries/helpers/src/commercial/catalog.json');

const dom = new JSDOM('<!doctype html><html lang="en"><body></body></html>', {
  url: 'https://postral.example/billing',
});
const { window } = dom;
Object.assign(globalThis, {
  window,
  document: window.document,
  HTMLElement: window.HTMLElement,
  Node: window.Node,
});
const {
  render,
  screen,
  fireEvent,
  cleanup,
  act,
} = require('@testing-library/react');
afterEach(() => {
  cleanup();
  document.documentElement.lang = 'en';
  document.documentElement.dir = 'ltr';
});
after(() => window.close());

function load(relative, mocked, env = {}, location = window.location) {
  const filename = resolve(__dirname, '../../apps/frontend/src', relative);
  const compiled = ts.transpileModule(readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
      jsx: ts.JsxEmit.ReactJSX,
    },
    reportDiagnostics: true,
  });
  assert.equal(compiled.diagnostics.length, 0);
  const exports = {};
  function dependency(name) {
    if (Object.hasOwn(mocked, name)) return mocked[name];
    assert.ok(
      ['react', 'react/jsx-runtime'].includes(name),
      'Unexpected import ' + name
    );
    return require(name);
  }
  compileFunction(compiled.outputText, ['exports', 'require', 'process', 'location'], {
    filename,
  })(exports, dependency, { env }, location);
  return exports;
}

const account = {
  orgId: 'org-annual-405',
  name: 'Study group',
  role: 'SUPERADMIN',
  contract: null,
  spaces: [],
  history: [],
  posts: null,
  channels: 0,
};
const enrolled = {
  ...account,
  channels: 3,
  posts: { DRAFT: 7, QUEUE: 2, PUBLISHED: 14 },
  contract: {
    plan: catalog.trialPlan,
    state: 'trial',
    ends: '2030-01-15T00:00:00Z',
    trialEnd: '2030-01-15T00:00:00Z',
    ...catalog.plans[catalog.trialPlan].limits,
  },
  spaces: [
    { id: 'workspace-A', name: 'North studio', role: 'owner', brands: 1 },
  ],
  history: [{ kind: 'trial', at: '2030-01-01T00:00:00Z' }],
};
const totals = {
  organizations: 26,
  trials: 12,
  expiring: 5,
  grace: 2,
  failed: 6,
  overdue: 4,
  subscriptions: {active:5,upcoming:0,ending:1,cancelled:2,expired:1},
  queue: {waiting:2,authorized:13,sending:1,uncertain:3,restored:4},
  usage:{storage:{files:18,bytes:832},studio:{attempts:7,completed:4,failed:1},channels:{enabled:6,refresh:2}},
  recentFailures: [],
};
const getAccount = {
  url: '/commercial/overview',
  options: { cache: 'no-store' },
};
const getOperations = {
  url: '/commercial/operations',
  options: { cache: 'no-store' },
};
const ok = (data) => ({ ok: true, status: 200, json: async () => data });
const error = (status) => ({
  ok: false,
  status,
  json: async () => ({ message: 'Private server detail' }),
});
const button = (name) => screen.getByRole('button', { name });
const nameField = () => screen.getByRole('textbox');
const typeName = (value) =>
  fireEvent.change(nameField(), { target: { value } });
const metric = (label) =>
  screen.getByText(label).parentElement.querySelector('strong').textContent;

function mount(responses, operator = false, location) {
  const calls = [];
  const request = async (url, options) => {
    const step = responses[calls.length];
    calls.push({ url, options });
    if (!step) throw Error('Unexpected request');
    if (step instanceof Error) throw step;
    return step;
  };
  const { AccountConsole } = load('components/commercial/console.tsx', {
    '@postral/helpers/utils/custom.fetch': { useFetch: () => request },
    './subscription': load('components/commercial/subscription.tsx', {
      '@postral/helpers/utils/custom.fetch': { useFetch: () => request },
      './subscription.module.css': {},
      '@postral/helpers/commercial/catalog.json': catalog,
    }),
    '@postral/helpers/commercial/catalog.json': catalog,
    './planner': { Planner: () => null },
    './history': { PublishingHistory: () => null },
    './media': { WorkspaceMedia: () => null },
    './team': load('components/commercial/team.tsx', {
      '@postral/helpers/utils/custom.fetch': { useFetch: () => request },
      './team.module.css': {},
    }),
    './clients': load('components/commercial/clients.tsx', {
      '@postral/helpers/utils/custom.fetch': { useFetch: () => request },
      './clients.module.css': {},
    }),
    './workspace-tools': load('components/commercial/workspace-tools.tsx', {
      '@postral/helpers/utils/custom.fetch': { useFetch: () => request },
      './console.module.css': {},
    }),
    './console.module.css': {},
  }, {}, location);
  render(React.createElement(AccountConsole, { operator }));
  return calls;
}

test('disabled preview preserves billing and hides operations, enabled routes select the correct console', async () => {
  const env = {};
  const AccountConsole = () => null,
    BillingComponent = () => null;
  const imports = {
    '@postral/frontend/components/commercial/console': { AccountConsole },
    '@postral/frontend/components/billing/billing.component': {
      BillingComponent,
    },
    'next/navigation': {
      notFound: () => {
        throw Error('not found');
      },
    },
  };
  const billing = load('app/(app)/(site)/billing/page.tsx', imports, env);
  const operations = load(
    'app/(app)/(site)/admin/operations/page.tsx',
    imports,
    env
  );
  assert.equal((await billing.default()).props.children.type, BillingComponent);
  assert.throws(() => operations.default(), /not found/);
  env.POSTRAL_CLOUD_PREVIEW = '1';
  const page = await billing.default();
  assert.equal(page.type, AccountConsole);
  assert.ok(!page.props.operator);
  const operator = operations.default();
  assert.equal(operator.type, AccountConsole);
  assert.equal(operator.props.operator, true);
});

test('only an explicit trial action submits the trimmed workspace and exact organization, then refreshes usage', async () => {
  let finish;
  const pending = new Promise((resolve) => {
    finish = resolve;
  });
  const calls = mount([ok(account), pending, ok(enrolled)]);
  await screen.findByLabelText('First workspace');
  assert.deepEqual(calls, [getAccount]);
  assert.ok(screen.getByText(/No payment is collected/));
  assert.equal(nameField().maxLength, 80);
  const start = button(/^Start trial/);
  assert.ok(start.textContent.includes(String(catalog.trialDays)));
  assert.equal(start.disabled, true);
  typeName('    ');
  fireEvent.submit(nameField().form);
  assert.deepEqual(calls, [getAccount]);
  typeName('  North studio  ');
  assert.equal(start.disabled, false);
  assert.deepEqual(calls, [getAccount]);
  fireEvent.click(start);
  assert.equal(start.disabled, true);
  fireEvent.submit(nameField().form);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].url, '/commercial/trial');
  assert.equal(calls[1].options.method, 'POST');
  assert.deepEqual(calls[1].options.headers, {
    'x-postral-action': 'trial',
    'Content-Type': 'application/json',
  });
  assert.deepEqual(JSON.parse(calls[1].options.body), {
    name: 'North studio',
    expectedOrg: account.orgId,
  });
  await act(async () => finish(ok({ spaceId: 'workspace-A' })));
  await screen.findByText('North studio');
  assert.equal(calls.length, 3);
  assert.deepEqual(calls[2], getAccount);
  assert.equal(screen.queryByRole('textbox'), null);
  assert.equal(screen.queryByRole('button', { name: /Start trial/ }), null);
  assert.ok(screen.getByText('Subscription history'));
  assert.ok(screen.getByText(catalog.trialPlan));
  assert.equal(
    screen.getByLabelText('Channels').max,
    enrolled.contract.channels
  );
  assert.equal(screen.getByLabelText('Scheduled').value, 2);
  assert.equal(metric('Drafts'), '7');
  assert.equal(metric('Published'), '14');
  assert.equal(
    screen.getByRole('link', { name: 'AI Studio' }).getAttribute('href'),
    '/studio'
  );
});

test('ordinary organization members and admins see empty state and no trial control', async () => {
  for (const role of ['USER', 'ADMIN']) {
    const calls = mount([ok({ ...account, role })]);
    await screen.findByText('Ask your organization owner to enroll.');
    assert.ok(screen.getByText('No workspace assigned yet.'));
    assert.equal(screen.queryByRole('textbox'), null);
    assert.equal(document.querySelector('form'), null);
    assert.equal(screen.queryByText('Subscription history'), null);
    assert.equal(screen.queryByTestId('subscription-toggle'), null);
    assert.equal(screen.queryByTestId('close-account-open'), null);
    for (const title of ['Channels', 'Scheduled', 'Drafts', 'Published'])
      assert.equal(metric(title), '0');
    assert.deepEqual(calls, [getAccount]);
    cleanup();
  }
});

test('network and HTTP errors allow explicit reload with no automatic enrollment', async () => {
  const calls = mount([
    new Error('Private network detail'),
    error(403),
    ok(account),
  ]);
  const alert = await screen.findByRole('alert');
  assert.doesNotMatch(alert.textContent, /Private/);
  assert.deepEqual(calls, [getAccount]);
  fireEvent.click(button('Reload'));
  await screen.findByRole('alert');
  assert.doesNotMatch(document.body.textContent, /Private/);
  assert.equal(screen.queryByRole('textbox'), null);
  fireEvent.click(button('Reload'));
  await screen.findByLabelText('First workspace');
  assert.equal(screen.queryByRole('alert'), null);
  assert.deepEqual(calls, [getAccount, getAccount, getAccount]);
});

test('an enrollment conflict never replays the POST, a new submission binds the refreshed organization', async () => {
  const switched = {
    ...account,
    orgId: 'org-second-998',
    name: 'Second organization',
  };
  const calls = mount([
    ok(account),
    error(409),
    ok(switched),
    ok({ spaceId: 'B' }),
    ok({ ...enrolled, ...switched, contract: enrolled.contract }),
  ]);
  await screen.findByLabelText('First workspace');
  typeName('North studio');
  fireEvent.click(button(/^Start trial/));
  await screen.findByRole('alert');
  assert.doesNotMatch(document.body.textContent, /Private/);
  assert.equal(calls.length, 2);
  fireEvent.click(button('Reload'));
  await screen.findByText(switched.name);
  assert.equal(calls.length, 3);
  assert.deepEqual(calls[2], getAccount);
  assert.equal(nameField().value, '');
  assert.equal(button(/^Start trial/).disabled, true);
  typeName('South studio');
  fireEvent.click(button(/^Start trial/));
  await screen.findByText(catalog.trialPlan);
  assert.deepEqual(JSON.parse(calls[1].options.body), {
    expectedOrg: account.orgId,
    name: 'North studio',
  });
  assert.deepEqual(JSON.parse(calls[3].options.body), {
    expectedOrg: switched.orgId,
    name: 'South studio',
  });
  assert.equal(calls[3].url, '/commercial/trial');
  assert.equal(calls[3].options.method, 'POST');
  assert.equal(calls.length, 5);
  assert.deepEqual(calls[4], getAccount);
});

test('successful enrollment clears the workspace name even if the next response still lacks a contract', async () => {
  const calls = mount([
    ok(account),
    ok({ spaceId: 'created' }),
    ok({ ...account, name: 'Refreshed organization' }),
  ]);
  await screen.findByLabelText('First workspace');
  typeName('North studio');
  fireEvent.click(button(/^Start trial/));
  await screen.findByText('Refreshed organization');
  assert.equal(nameField().value, '');
  assert.equal(button(/^Start trial/).disabled, true);
  assert.equal(calls.length, 3);
  assert.deepEqual(calls[2], getAccount);
});

test('the overview state expression and both UI languages distinguish cancellation from expiry', async () => {
  // Execute just the route's portable CASE expression with a fixed clock.
  // This exercises branch precedence, not PostgreSQL joins or authorization.
  const { DatabaseSync } = require('node:sqlite');
  const route = readFileSync(
    resolve(
      __dirname,
      '../../apps/backend/src/api/routes/commercial.routes.ts'
    ),
    'utf8'
  );
  const expression = route.match(
    /'state'\s*,\s*(CASE\b[\s\S]*?\bEND)\s*,\s*'ends'/i
  )?.[1];
  assert.ok(
    expression,
    'Expected the contract state expression in /commercial/overview'
  );
  const db = new DatabaseSync(':memory:');
  try {
    db.function('clock_timestamp', () => 100);
    const query = db.prepare(
      'SELECT ' +
        expression +
        ' AS result FROM (SELECT ? AS state, ? AS ends) AS c'
    );
    assert.equal(query.get('active', 101).result, 'active');
    assert.equal(query.get('trial', 100).result, 'expired');
    for (const [state, expected, en, ar] of [
      ['cancelled', 'cancelled', 'Cancelled', 'ملغى'],
      ['active', 'expired', 'Expired', 'منتهي'],
    ]) {
      const result = query.get(state, 90).result;
      assert.equal(result, expected);
      const contract = {
        ...enrolled.contract,
        state: result,
        ends: '2020-01-01T00:00:00Z',
        channels: 0,
        scheduled: 0,
      };
      const calls = mount([ok({ ...enrolled, contract })]);
      const plan = await screen.findByText(contract.plan);
      assert.ok(plan.parentElement.textContent.includes(en));
      assert.equal(screen.queryByRole('textbox'), null);
      fireEvent.click(button('العربية'));
      assert.ok(plan.parentElement.textContent.includes(ar));
      assert.deepEqual(calls, [getAccount]);
      cleanup();
    }
  } finally {
    db.close();
  }
});

test('Arabic initial direction, bilingual controls and workspace text survive a language change without a request', async () => {
  document.documentElement.lang = 'ar';
  document.documentElement.dir = 'rtl';
  const calls = mount([ok(account)]);
  await screen.findByLabelText('مساحة العمل الأولى');
  assert.equal(screen.getByRole('main').lang, 'ar');
  assert.equal(screen.getByRole('main').dir, 'rtl');
  assert.ok(
    button(/^ابدأ التجربة/).textContent.includes(
      catalog.trialDays.toLocaleString('ar')
    )
  );
  typeName('فريق التحرير');
  fireEvent.click(button('English'));
  assert.equal(screen.getByRole('main').dir, 'ltr');
  assert.equal(screen.getByLabelText('First workspace').value, 'فريق التحرير');
  assert.deepEqual(calls, [getAccount]);
});

test('operator aggregates omit customer content and stay read-only across refresh and Arabic display', async () => {
  const extra = 'PRIVATE_CONTENT_SENTINEL';
  const report = {
    ...totals,
    recentFailures: [{ date: '2030-01-02', total: 3, content: extra }],
    internalNotes: extra,
    customer: { email: extra },
    rawPosts: [{ body: extra }],
  };
  const calls = mount([ok(report), ok(totals)], true);
  await screen.findByText('Organizations');
  assert.deepEqual(calls, [getOperations]);
  for (const [label, key] of [
    ['Organizations', 'organizations'],
    ['Active trials', 'trials'],
    ['Ending within 72 hours', 'expiring'],
    ['Grace periods', 'grace'],
    ['Posts in error state', 'failed'],
    ['Overdue by 15 min', 'overdue'],
  ])
    assert.equal(metric(label), String(totals[key]));
  assert.equal(
    document.querySelector('time').parentElement.querySelector('strong')
      .textContent,
    '3'
  );
  assert.equal(metric('Stored image bytes'),'832');
  assert.equal(metric('Workspace images'),'18');
  assert.equal(metric('Studio requests'),'7');
  assert.equal(metric('Studio completed'),'4');
  assert.equal(metric('Studio failed'),'1');
  assert.equal(metric('Enabled channels'),'6');
  assert.equal(metric('Require reconnection'),'2');
  assert.equal(metric('Cancelled'),'2');
  assert.equal(metric('Active subscriptions'),'5');
  assert.equal(metric('Missing receipt'),'3');
  assert.equal(metric('Review after restore'),'4');
  assert.ok(screen.getByText(/read-only/));
  assert.equal(document.querySelectorAll('form').length,1);
  assert.ok(screen.getByRole('textbox',{name:'Publication reference'}));
  assert.equal(button('Check status').disabled,true);
  assert.ok(!document.body.innerHTML.includes(extra));
  fireEvent.click(button('العربية'));
  assert.equal(screen.getByRole('main').dir, 'rtl');
  assert.equal(metric('المؤسسات'), totals.organizations.toLocaleString('ar'));
  assert.equal(metric('حجم الصور بالبايت'), totals.usage.storage.bytes.toLocaleString('ar'));
  assert.equal(metric('طلبات الاستوديو'), totals.usage.studio.attempts.toLocaleString('ar'));
  assert.equal(calls.length, 1);
  fireEvent.click(button('تحديث المؤشرات'));
  await screen.findByText('لم تسجل إخفاقات مؤخرًا.');
  assert.equal(document.querySelector('time'), null);
  assert.deepEqual(calls, [getOperations, getOperations]);
});

test('operator authorization failure exposes no report or enrollment controls and can be retried', async () => {
  const calls = mount([error(403), ok(totals)], true);
  await screen.findByRole('alert');
  assert.equal(screen.queryByText('Organizations'), null);
  assert.equal(screen.queryByRole('textbox'), null);
  assert.doesNotMatch(document.body.innerHTML, /Private server detail/);
  fireEvent.click(button('Reload'));
  await screen.findByText('No recent failures recorded.');
  assert.equal(screen.queryByRole('alert'), null);
  assert.deepEqual(calls, [getOperations, getOperations]);
  assert.equal(window.localStorage.length + window.sessionStorage.length, 0);
});

// Mount the real console components. Only the transport and CSS modules
// are substituted, so a write must cause the right scoped reads to render.
const target = {
  spaceId: '32c83a16-56fb-4e51-8865-7aac33c54950',
  space: 'North studio',
  brandId: 'afeab351-247d-4b8d-97c5-a96d4fa2d963',
  brand: 'North',
  channelId: 'channel-1',
  channel: 'Morning',
  provider: 'threads',
};
const proposed = {
  ...target,
  id: 'draft-2',
  revision: '2030-06-01T10:15:45.123Z',
  content: 'A new release\nإصدار جديد',
  publishDate: '2090-10-17T12:31:00.000Z',
  decision: null,
};
const held = { ...proposed, state: 'QUEUE', dispatch: 'held' };
const created = (result) => ({ ...ok(result), status: 201 });
const byId = (id) => screen.getByTestId(id);
const clickId = (id) => fireEvent.click(byId(id));
const fill = (id, value) => fireEvent.change(byId(id), { target: { value } });

const statement = {
  orgId: enrolled.orgId,
  contract: {
    ...enrolled.contract,
    cycle: 'trial',
    starts: '2030-01-01T00:00:00Z',
    currency: 'USD',
    monthlyCents: 1500,
    annualCents: null,
    version: catalog.version,
  },
  quota: {
    channels: { used: 3, limit: 5, remaining: 2 },
    scheduled: { used: 2, limit: 300, remaining: 298 },
    storageBytes: { used: 1700, limit: 2147483648, remaining: 2147481948 },
    localDrafts: { used: 1, limit: 5, remaining: 4 },
  },
  history: [{ kind: 'trial', at: '2030-01-01T00:00:00Z', amountCents: null }],
  reconciliation: { status: 'ok', issues: [] },
};
test('owner invoice controls refuse an altered PDF and a partial response before downloading', async () => {
  const doc = {id:'23b7830d-3524-40db-86ca-124310ed66f4',kind:'invoice',issuedAt:'2026-01-01T00:00:00Z',
    amountCents:2900,currency:'USD',digest:'0'.repeat(64)};
  const pdf = status=>new Response('%PDF-1.4\\n%TEST\\n%%EOF',{status,headers:{'Content-Type':'application/pdf'}});
  const calls=mount([ok(enrolled),ok({...statement,documents:[doc]}),pdf(201),pdf(206)]);
  await screen.findByTestId('subscription-toggle');
  clickId('subscription-toggle');
  const button=await screen.findByTestId('billing-document-invoice');
  assert.match(button.getAttribute('aria-label'),/Download invoice .*2026.*USD\s*29\.00.*1$/);
  for(const i of [2,3]){
    fireEvent.click(button);
    await screen.findByTestId('billing-document-error');
    assert.equal(button.disabled,false);
    assert.equal(calls[i].url,'/commercial/billing-document');
    assert.equal(calls[i].options.headers['x-postral-action'],'billing-document');
    assert.deepEqual(JSON.parse(calls[i].options.body),{expectedOrg:enrolled.orgId,documentId:doc.id});
  }
});

test('owner opens the real subscription panel on demand and reads quotes separately from payments, limits and history', async () => {
  const calls = mount([ok(enrolled), ok(statement)]);
  await screen.findByTestId('subscription-toggle');
  assert.deepEqual(calls, [getAccount]);
  clickId('subscription-toggle');
  const detail = await screen.findByTestId('subscription-detail');
  assert.equal(calls[1].url, '/commercial/subscription');
  assert.equal(calls[1].options.cache, 'no-store');
  assert.equal(calls[1].options.body, undefined);
  assert.equal(calls[1].options.method, undefined);
  assert.equal(byId('subscription-state').textContent, 'Trial');
  assert.match(detail.textContent, /Remaining 298/);
  assert.match(byId('storage-exact').textContent, /2,147,483,648/);
  assert.ok(detail.textContent.includes('≈1.66 KiB / 2 GiB'));
  assert.ok(detail.querySelector('time[datetime="2030-01-15T00:00:00Z"]'));
  assert.match(byId('subscription-price').textContent, /USD\s*15\.00/);
  assert.match(byId('subscription-price').textContent, /Annual billing unavailable/);
  assert.match(byId('subscription-payments').textContent, /no payments/);
  assert.doesNotMatch(byId('subscription-history').textContent, /USD/);
  fireEvent.click(button('العربية'));
  assert.equal(byId('subscription-state').textContent, 'فترة تجريبية');
  assert.ok(byId('subscription-payments').textContent.includes('مدفوعات'));
  assert.ok(detail.textContent.includes((2).toLocaleString('ar') + ' GiB'));
  assert.ok(byId('storage-exact').textContent.includes('بالبايت'));
  assert.equal(calls.length, 2);
  clickId('subscription-toggle');
  assert.equal(screen.queryByTestId('subscription-detail'), null);
});

test('subscription review displays only recognized issues and explicit refund amounts, then clears revoked data', async () => {
  const snapshot = {
    ...statement,
    contract: { ...statement.contract, cycle: 'monthly', state: 'expired' },
    history: [
      {
        kind: 'refund',
        at: '2030-01-02T00:00:00Z',
        amountCents: 450,
        token: 'REDACT_ME',
      },
    ],
    reconciliation: { status: 'review', issues: ['sequence', 'REDACT_ME'] },
  };
  const calls = mount([ok(enrolled), ok(snapshot), error(403)]);
  await screen.findByTestId('subscription-toggle');
  clickId('subscription-toggle');
  await screen.findByTestId('subscription-detail');
  assert.equal(byId('subscription-state').textContent, 'Expired');
  assert.match(byId('subscription-banner').textContent,/Expired/);
  assert.match(screen.getByRole('alert').textContent, /Event order/);
  assert.match(
    byId('subscription-history').textContent,
    /Refund recorded.*USD\s*4\.50/
  );
  assert.doesNotMatch(document.body.textContent, /REDACT_ME/);
  clickId('subscription-refresh');
  await screen.findByTestId('subscription-error');
  assert.equal(screen.queryByTestId('subscription-detail'), null);
  assert.equal(screen.queryByTestId('subscription-banner'),null);
  assert.equal(screen.queryByTestId('trial-start'),null);
  clickId('subscription-toggle');
  assert.doesNotMatch(
    document.body.textContent,
    /Refund recorded|Private server detail/
  );
  assert.equal(calls.length, 3);
});

test('no contract, another organization and malformed usage cannot yield invented billing details', async () => {
  const empty = {
    orgId: account.orgId,
    contract: null,
    quota: null,
    history: [],
    reconciliation: { status: 'none', issues: [] },
  };
  mount([
    ok(account),
    ok(empty),
    ok({ ...statement, orgId: 'foreign' }),
    ok({ ...statement, quota: {} }),
  ]);
  await screen.findByTestId('subscription-toggle');
  clickId('subscription-toggle');
  await screen.findByTestId('subscription-detail');
  assert.match(byId('subscription-state').textContent, /No subscription yet/);
  assert.equal(screen.queryByTestId('subscription-price'), null);
  for (let n = 0; n < 2; n++) {
    clickId('subscription-refresh');
    await screen.findByTestId('subscription-error');
    assert.equal(screen.queryByTestId('subscription-price'), null);
  }
});

test('closing the panel aborts the pending statement and discards its late response', async () => {
  let finish;
  const pending = new Promise((resolve) => {
    finish = resolve;
  });
  const calls = mount([ok(enrolled), pending]);
  await screen.findByTestId('subscription-toggle');
  clickId('subscription-toggle');
  clickId('subscription-toggle');
  assert.ok(calls[1].options.signal.aborted);
  await act(async () => finish(ok(statement)));
  assert.equal(screen.queryByTestId('subscription-detail'), null);
  assert.equal(calls.length, 2);
});
function mountPlanner({
  write,
  reviewRows = [],
  queue = [],
  deliveries,
  destinations = [target],
  resultOrg = enrolled.orgId,
  overview = enrolled,
  mediaRequest,
} = {}) {
  const writes = [];
  const reads = [];
  const request = async (url, options) => {
    if (url.startsWith('/commercial/media')) return mediaRequest(url, options);
    if (options.method === 'POST') {
      const call = { url, ...options, body: JSON.parse(options.body) };
      writes.push(call);
      return write?.(call, writes.length) ?? error(500);
    }
    reads.push(url);
    if (url === '/commercial/overview') return ok(overview);
    const items = {
      '/commercial/targets': destinations,
      '/commercial/reviews': reviewRows,
      '/commercial/calendar': queue,
    }[url];
    return ok({
      orgId: resultOrg,
      items: items?.slice(),
      ...(url === '/commercial/calendar' && deliveries !== undefined
        ? { deliveries: deliveries.slice() }
        : {}),
    });
  };
  const shared = {
    '@postral/helpers/utils/custom.fetch': { useFetch: () => request },
  };
  const reviews = load('components/commercial/reviews.tsx', {
    ...shared,
    './reviews.module.css': {},
  });
  const planner = load('components/commercial/planner.tsx', {
    ...shared,
    './reviews': reviews,
    './planner.module.css': {},
  });
  const media = load('components/commercial/media.tsx', {
    ...shared,
    './media.module.css': {},
  });
  const { AccountConsole } = load('components/commercial/console.tsx', {
    ...shared,
    '@postral/helpers/commercial/catalog.json': catalog,
    './subscription': load('components/commercial/subscription.tsx', {
      ...shared,
      './subscription.module.css': {},
      '@postral/helpers/commercial/catalog.json': catalog,
    }),
    './planner': planner,
    './history': { PublishingHistory: () => null },
    './media': media,
    './team': load('components/commercial/team.tsx', {
      ...shared,
      './team.module.css': {},
    }),
    './clients': load('components/commercial/clients.tsx', {
      '@postral/helpers/utils/custom.fetch': { useFetch: () => request },
      './clients.module.css': {},
    }),
    './workspace-tools': load('components/commercial/workspace-tools.tsx', {
      '@postral/helpers/utils/custom.fetch': { useFetch: () => request },
      './console.module.css': {},
    }),
    './console.module.css': {},
  });
  render(React.createElement(AccountConsole));
  return { writes, reads };
}
async function typeDraft() {
  await screen.findByTestId('planner-target');
  fill('planner-target', target.channelId);
  fill('planner-draft', proposed.content);
  fill('planner-time', '2090-10-17T12:31');
}

test('scoped Arabic draft, exact approval, separate scheduling and a persisted held row refresh the console', async () => {
  const reviewRows = [{ ...proposed, id: 'other', content: 'Another draft' }];
  const queue = [];
  const overview = { ...enrolled, posts: { DRAFT: 1 } };
  const { writes, reads } = mountPlanner({
    overview,
    reviewRows,
    queue,
    write({ url }) {
      if (url === '/commercial/drafts') {
        reviewRows.push(proposed);
        overview.posts = { DRAFT: 2 };
        return created({ id: proposed.id });
      }
      if (url === '/commercial/reviews') return created({ decision: true });
      if (url === '/commercial/schedule') {
        queue.push(held);
        reviewRows.pop();
        overview.posts = { DRAFT: 1, QUEUE: 1 };
        return created(held);
      }
    },
  });
  await typeDraft();
  fireEvent.click(button('العربية'));
  assert.equal(byId('planner-draft').value, proposed.content);
  clickId('planner-save');
  await screen.findByTestId('planner-saved');
  await screen.findByTestId('review-approve');
  assert.equal(byId('review-draft').value, '1');
  assert.equal(writes.length, 1);
  const identity = {
    expectedOrg: enrolled.orgId,
    spaceId: target.spaceId,
    brandId: target.brandId,
    channelId: target.channelId,
  };
  const { requestId, ...draft } = writes[0].body;
  assert.match(requestId, /^[0-9a-f-]{36}$/);
  assert.deepEqual(draft, {
    ...identity,
    content: proposed.content,
    publishDate: proposed.publishDate,
  });
  assert.equal(screen.queryByTestId('review-schedule'), null);
  clickId('review-approve');
  assert.equal(writes.length, 1);
  clickId('review-confirm');
  await screen.findByTestId('review-schedule');
  const reviewed = {
    ...identity,
    postId: proposed.id,
    revision: proposed.revision,
  };
  assert.deepEqual(writes[1].body, { ...reviewed, approve: true });
  clickId('review-schedule');
  fireEvent.click(button('إلغاء'));
  assert.equal(writes.length, 2);
  clickId('review-schedule');
  clickId('schedule-confirm');
  const row = await screen.findByTestId('planner-held-item');
  assert.equal(row.dataset.postId, proposed.id);
  assert.equal(row.querySelector('time').dateTime, proposed.publishDate);
  assert.equal(row.querySelector('p').textContent, proposed.content);
  assert.ok(row.textContent.includes('معلّق'));
  assert.equal(
    metric('المجدول'),
    (1).toLocaleString('ar') +
      ' / ' +
      enrolled.contract.scheduled.toLocaleString('ar')
  );
  assert.deepEqual(writes[2].body, {
    ...reviewed,
    publishDate: proposed.publishDate,
  });
  assert.deepEqual(
    writes.map((entry) => entry.headers['x-postral-action']),
    ['draft', 'review', 'schedule']
  );
  assert.equal(reads.filter((url) => url === '/commercial/calendar').length, 2);
  assert.equal(reads.filter((url) => url === '/commercial/overview').length, 3);
  assert.equal(window.localStorage.length + window.sessionStorage.length, 0);
});

const additional = {
  ...target,
  channelId: 'channel-2',
  channel: 'Evening',
  provider: 'mastodon',
};

test('second destination is optional, tied to workspace and brand, and cleared when switching targets', async () => {
  const { writes } = mountPlanner({
    destinations: [
      target,
      additional,
      { ...target, channelId: 'other-brand', brandId: 'elsewhere' },
      { ...target, channelId: 'other-workspace', spaceId: 'elsewhere' },
    ],
  });
  await screen.findByTestId('planner-target');
  assert.equal(screen.queryByTestId('planner-additional'), null);
  await typeDraft();
  assert.equal(byId('planner-additional').value, '');
  assert.deepEqual(
    Array.from(byId('planner-additional').options, (option) => option.value),
    ['', additional.channelId]
  );
  fill('planner-additional', additional.channelId);
  assert.ok(button('Save two drafts'));
  fill('planner-target', additional.channelId);
  assert.equal(byId('planner-additional').value, '');
  fill('planner-additional', target.channelId);
  fill('planner-target', 'other-brand');
  assert.equal(screen.queryByTestId('planner-additional'), null);
  fill('planner-target', '');
  assert.ok(byId('planner-save').disabled);
  fill('planner-target', target.channelId);
  assert.equal(byId('planner-additional').value, '');
  clickId('planner-save');
  await screen.findByTestId('planner-error');
  assert.equal(writes.length, 1);
  assert.equal('alsoChannelId' in writes[0].body, false);
});

test('two-channel drafts require both IDs, preserve the retry key and keep approval and scheduling independent', async () => {
  const reviewRows = [];
  const other = { ...proposed, ...additional, id: 'second-draft' };
  const queue = [];
  const { writes } = mountPlanner({
    destinations: [target, additional],
    reviewRows,
    queue,
    write({ url }, n) {
      if (url === '/commercial/drafts') {
        if (n === 1) return error(500);
        if (n === 2) return created({ id: proposed.id });
        if (n === 3) return created({ id: proposed.id, alsoId: proposed.id });
        reviewRows.push(other, proposed);
        return created({ id: proposed.id, alsoId: other.id });
      }
      if (url === '/commercial/reviews') return created({ decision: true });
      if (url === '/commercial/schedule') {
        reviewRows.pop();
        queue.push(held);
        return created(held);
      }
    },
  });
  await typeDraft();
  fill('planner-additional', additional.channelId);
  for (let n = 0; n < 3; n++) {
    clickId('planner-save');
    await screen.findByTestId('planner-error');
    assert.equal(screen.queryByTestId('planner-saved'), null);
    assert.equal(byId('planner-additional').value, additional.channelId);
    assert.equal(byId('planner-draft').value, proposed.content);
  }
  fireEvent.click(button('العربية'));
  fireEvent.click(button('حفظ المسودتين'));
  const saved = await screen.findByTestId('planner-saved');
  assert.equal(saved.dataset.count, '2');
  assert.match(saved.textContent, /حُفظت المسودتان/);
  assert.equal(byId('planner-additional').value, '');
  assert.equal(writes.length, 4);
  const { requestId } = writes[0].body;
  assert.match(requestId, /^[0-9a-f-]{36}$/);
  for (const call of writes) {
    assert.equal(call.url, '/commercial/drafts');
    assert.deepEqual(call.body, {
      requestId,
      expectedOrg: enrolled.orgId,
      spaceId: target.spaceId,
      brandId: target.brandId,
      channelId: target.channelId,
      alsoChannelId: additional.channelId,
      content: proposed.content,
      publishDate: proposed.publishDate,
    });
  }
  await screen.findByTestId('review-approve');
  assert.equal(byId('review-draft').value, '1');
  clickId('review-approve');
  clickId('review-confirm');
  await screen.findByTestId('review-schedule');
  fill('review-draft', '0');
  assert.equal(screen.queryByTestId('review-schedule'), null);
  assert.ok(byId('review-approve'));
  fill('review-draft', '1');
  clickId('review-schedule');
  clickId('schedule-confirm');
  const row = await screen.findByTestId('planner-held-item');
  assert.equal(row.dataset.postId, proposed.id);
  await screen.findByTestId('review-approve');
  assert.equal(writes.length, 6);
  for (const call of writes.slice(4)) {
    assert.equal(call.body.channelId, target.channelId);
    assert.equal(call.body.postId, proposed.id);
    assert.equal('alsoChannelId' in call.body, false);
  }
});

test('changing the second destination rotates the key and access conflicts clear both selections', async () => {
  const { writes } = mountPlanner({
    destinations: [target, additional],
    write: (_, n) => error(n === 1 ? 500 : 409),
  });
  await typeDraft();
  clickId('planner-save');
  await screen.findByTestId('planner-error');
  fill('planner-additional', additional.channelId);
  clickId('planner-save');
  await screen.findByTestId('planner-error');
  await screen.findByTestId('planner-target');
  assert.equal(byId('planner-target').value, '');
  assert.equal(screen.queryByTestId('planner-additional'), null);
  fill('planner-target', target.channelId);
  assert.equal(byId('planner-additional').value, '');
  assert.equal(writes.length, 2);
  assert.notEqual(writes[0].body.requestId, writes[1].body.requestId);
});

test('draft guard rejects markup and past dates, suppresses double submission and retains an ambiguous request ID', async () => {
  let finish;
  const first = new Promise((resolve) => {
    finish = resolve;
  });
  const { writes } = mountPlanner({
    write: (_, n) => (n === 1 ? first : error(500)),
  });
  await typeDraft();
  fill('planner-time', '2000-01-01T00:00');
  assert.equal(byId('planner-save').disabled, true);
  fill('planner-time', '2090-10-17T12:31');
  fill('planner-draft', '<b>text</b>');
  assert.equal(byId('planner-save').disabled, true);
  fill('planner-draft', '2 < 3');
  assert.equal(byId('planner-save').disabled, true);
  fill('planner-draft', proposed.content);
  clickId('planner-save');
  fireEvent.submit(byId('planner-draft').form);
  assert.equal(writes.length, 1);
  await act(async () => finish(error(500)));
  await screen.findByTestId('planner-error');
  clickId('planner-save');
  await screen.findByTestId('planner-error');
  assert.deepEqual(writes[1].body, writes[0].body);
  fill('planner-draft', 'Revised');
  clickId('planner-save');
  await screen.findByTestId('planner-error');
  assert.notEqual(writes[2].body.requestId, writes[0].body.requestId);
  assert.equal(screen.queryByTestId('planner-saved'), null);
});

test('a save cannot silently switch the review to a different draft', async () => {
  const { writes } = mountPlanner({
    write: () => created({ id: 'missing-id' }),
    reviewRows: [proposed],
  });
  await typeDraft();
  clickId('planner-save');
  await screen.findByTestId('planner-saved');
  await screen.findByRole('alert');
  assert.equal(screen.queryByTestId('review-approve'), null);
  fireEvent.click(button('Refresh drafts'));
  await screen.findByTestId('review-approve');
  assert.equal(writes.length, 1);
});

test('stale schedule and mismatched acknowledgements never claim admission or retry automatically', async () => {
  for (const result of [
    error(409),
    created({ ...held, channelId: 'other' }),
    created({ ...held, dispatch: 'sent' }),
  ]) {
    const { writes } = mountPlanner({
      reviewRows: [{ ...proposed, decision: true }],
      write: () => result,
    });
    await screen.findByTestId('review-schedule');
    clickId('review-schedule');
    clickId('schedule-confirm');
    await screen.findByRole('alert');
    assert.equal(writes.length, 1);
    assert.equal(screen.queryByTestId('review-schedule'), null);
    assert.equal(screen.queryByTestId('planner-held-item'), null);
    assert.doesNotMatch(document.body.textContent, /Schedule saved/);
    cleanup();
  }
});

test('out-of-scope and duplicate snapshots do not expose content or a selectable target', async () => {
  for (const snapshot of [
    { resultOrg: 'other', queue: [held], reviewRows: [proposed] },
    { queue: [held, held], destinations: [target, target] },
  ]) {
    const { writes } = mountPlanner(snapshot);
    await screen.findByText('Could not load your channels.');
    await screen.findByText(/Could not load the queue/);
    assert.equal(screen.queryByTestId('planner-target'), null);
    assert.equal(screen.queryByTestId('planner-held-item'), null);
    assert.doesNotMatch(document.body.textContent, /A new release/);
    assert.equal(writes.length, 0);
    cleanup();
  }
});

const asset = {
  id: 'image-1',
  spaceId: enrolled.spaces[0].id,
  name: 'صورة.webp',
  mime: 'image/webp',
  size: 4,
  width: 23,
  height: 17,
  createdAt: '2030-06-01T10:15:45.123Z',
};

const publishable = { ...held, provider: 'mastodon', canPublish: true, accountId: '104000000000000003' };
const release = {
  id: held.id,
  channel: held.channel,
  content: held.content,
  publishDate: held.publishDate,
  status: 'consented',
  releaseURL: null,
  metrics: null,
};

test('no consent action, delivery panel or additional request without an eligible future Mastodon text hold', async () => {
  const queue = [
    { ...publishable, id: 'no-account', accountId: undefined },
    { ...publishable, id: 'wrong-account', accountId: 42 },
    { ...publishable, id: 'missing', canPublish: undefined },
    { ...publishable, id: 'off', canPublish: false },
    { ...publishable, id: 'untyped', canPublish: 'true' },
    { ...publishable, id: 'other', provider: 'threads' },
    { ...publishable, id: 'past', publishDate: '2000-01-01T00:00:00Z' },
    { ...publishable, id: 'long', content: 'x'.repeat(501) },
  ];
  const { reads, writes } = mountPlanner({ queue });
  await screen.findByTestId('planner-held');
  assert.equal(screen.getAllByTestId('planner-held-item').length, queue.length);
  assert.equal(screen.queryByTestId('delivery-allow'), null);
  assert.equal(screen.queryByTestId('delivery-list'), null);
  assert.equal(reads.filter((url) => url === '/commercial/calendar').length, 1);
  assert.equal(reads.length, 4);
  assert.equal(writes.length, 0);
});

test('copying queued text needs a new time and separate draft without consent',async()=>{
  const {writes}=mountPlanner({queue:[publishable],destinations:[{...target,provider:'mastodon'}],write:()=>created({id:'separate'})});
  await screen.findByTestId('planner-copy');
  await screen.findByTestId('planner-target');
  clickId('planner-copy');
  assert.equal(document.activeElement,byId('planner-draft'));
  assert.equal(byId('planner-draft').value,held.content);
  assert.equal(byId('planner-target').value,held.channelId);
  assert.equal(byId('planner-time').value,'');
  assert.equal(byId('planner-save').disabled,true);
  assert.equal(byId('planner-copy').disabled,true);
  assert.equal(writes.length,0);
  fill('planner-time','2091-10-17T12:31');
  clickId('planner-save');
  await screen.findByTestId('planner-saved');
  assert.equal(writes.length,1);
  const {requestId,...draft}=writes[0].body;
  assert.equal(writes[0].url,'/commercial/drafts');
  assert(requestId && requestId!==held.id);
  assert.deepEqual(draft,{expectedOrg:enrolled.orgId,spaceId:held.spaceId,brandId:held.brandId,
    channelId:held.channelId,content:held.content,publishDate:'2091-10-17T12:31:00.000Z'});
});

test('copy respects existing edits and a reassigned channel',async()=>{
  mountPlanner({queue:[held,{...held,id:'other-id',brandId:'other-brand'}]});
  await screen.findByTestId('planner-held');
  const [eligible,foreign]=screen.getAllByTestId('planner-copy');
  assert.equal(eligible.disabled,false);
  assert.equal(foreign.disabled,true);
  fill('planner-draft','Unsaved');
  assert.equal(eligible.disabled,true);
  fireEvent.click(eligible);
  assert.equal(byId('planner-draft').value,'Unsaved');
});

for (const expectedStatus of ['held','consented']) {
  test('withdraw one '+expectedStatus+' schedule only after confirmation',async()=>{
    const queue = expectedStatus==='held' ? [held] : [];
    const deliveries = queue.length ? [] : [{...release,revision:held.revision,
      spaceId:held.spaceId,brandId:held.brandId,channelId:held.channelId}];
    const {writes} = mountPlanner({queue,deliveries,write:()=>{
      queue.length=0;
      deliveries.length=0;
      return created({withdrawn:true});
    }});
    await screen.findByTestId('unschedule');
    clickId('unschedule');
    clickId('unschedule-cancel');
    assert.equal(writes.length,0);
    clickId('unschedule');
    clickId('unschedule-confirm');
    await screen.findByTestId('unschedule-done');
    assert.equal(writes.length,1);
    assert.equal(writes[0].url,'/commercial/unschedule');
    assert.equal(writes[0].headers['x-postral-action'],'unschedule');
    assert.deepEqual(writes[0].body,{
      expectedStatus,expectedOrg:enrolled.orgId,postId:held.id,revision:held.revision,
      spaceId:held.spaceId,brandId:held.brandId,channelId:held.channelId,publishDate:held.publishDate,
    });
  });
}
test('stale cancellation hides controls until a fresh calendar read',async()=>{
  const {writes}=mountPlanner({queue:[held],write:()=>error(409)});
  await screen.findByTestId('unschedule');
  clickId('unschedule');
  clickId('unschedule-confirm');
  await screen.findByText(/Cancellation unconfirmed/);
  assert.equal(screen.queryByTestId('unschedule'),null);
  fireEvent.click(button('Refresh queue'));
  await screen.findByTestId('unschedule');
  assert.equal(writes.length,1);
});

test('Mastodon consent is explicit, bound to one revision, and refreshes the queue without claiming delivery', async () => {
  const queue = [publishable];
  const deliveries = [];
  let finish;
  const pending = new Promise((resolve) => {
    finish = resolve;
  });
  const { reads, writes } = mountPlanner({
    queue,
    deliveries,
    write: () => pending,
  });
  await screen.findByTestId('delivery-allow');
  clickId('delivery-allow');
  assert.match(
    document.body.textContent,
    /public delivery on mastodon\.social/
  );
  assert.match(document.body.textContent, /cancel until the worker claims the post/);
  clickId('delivery-cancel');
  assert.equal(writes.length, 0);
  clickId('delivery-allow');
  fireEvent.click(button('Refresh queue'));
  await screen.findByTestId('delivery-allow');
  assert.equal(screen.queryByTestId('delivery-confirm'), null);
  fireEvent.click(button('العربية'));
  clickId('delivery-allow');
  assert.match(document.body.textContent, /يمكنك الإلغاء/);
  assert.equal(writes.length, 0);
  clickId('delivery-confirm');
  assert.equal(byId('delivery-allow').disabled, true);
  assert.equal(screen.queryByTestId('delivery-confirm'), null);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].url, '/commercial/consent');
  assert.deepEqual(writes[0].headers, {
    'x-postral-action': 'consent',
    'Content-Type': 'application/json',
  });
  assert.deepEqual(writes[0].body, {
    expectedOrg: enrolled.orgId,
    postId: held.id,
    revision: held.revision,
    spaceId: held.spaceId,
    brandId: held.brandId,
    channelId: held.channelId,
    accountId: publishable.accountId,
    publishDate: held.publishDate,
    content: held.content,
  });
  queue.pop();
  deliveries.push(release);
  await act(async () => finish(created({ accepted: true })));
  const row = await screen.findByTestId('delivery-item');
  assert.match(row.textContent, /تم السماح بالنشر العام/);
  assert.equal(screen.queryByTestId('planner-held-item'), null);
  assert.equal(screen.queryByTestId('delivery-link'), null);
  assert.equal(reads.filter((url) => url === '/commercial/calendar').length, 3);
  assert.equal(writes.length, 1);
});

test('ambiguous and stale consent outcomes require manual refresh with no implicit retry', async () => {
  for (const result of [
    error(409),
    error(403),
    error(500),
    ok({}),
    created({ accepted: false }),
  ]) {
    const { writes, reads } = mountPlanner({
      queue: [publishable],
      write: () => result,
    });
    await screen.findByTestId('delivery-allow');
    clickId('delivery-allow');
    clickId('delivery-confirm');
    await screen.findByTestId('delivery-error');
    assert.equal(writes.length, 1);
    assert.equal(screen.queryByTestId('delivery-allow'), null);
    assert.equal(screen.queryByTestId('delivery-confirm'), null);
    assert.equal(
      reads.filter((url) => url === '/commercial/calendar').length,
      1
    );
    fireEvent.click(button('Refresh queue'));
    await screen.findByTestId('delivery-allow');
    assert.equal(screen.queryByTestId('delivery-confirm'), null);
    assert.equal(writes.length, 1);
    cleanup();
  }
});

test('only confirmed numeric Mastodon receipts link out and measured zeros stay distinct from missing counts', async () => {
  const url = 'https://mastodon.social/statuses/12345678901234567890';
  const metrics = {
    observedAt: '2090-10-17T12:45:00.000Z',
    counts: {
      Favorites: 0,
      Boosts: 3,
      Replies: -1,
      Quotes: null,
      private: 'HIDDEN',
    },
  };
  const delivered = {
    ...release,
    status: 'confirmed',
    releaseURL: url,
    metrics,
  };
  const deliveries = [
    delivered,
    ...['sending', 'consented', 'uncertain', 'rejected', 'blocked'].map(
      (status) => ({ ...delivered, id: status, status })
    ),
    ...[
      'http://mastodon.social/statuses/1',
      'https://mastodon.social.example/statuses/123',
      'https://mastodon.social/statuses/a',
      'https://mastodon.social/statuses/0',
      url + '1',
      url + '?q=1',
      url + '#x',
      url + '/',
    ].map((releaseURL, i) => ({
      ...delivered,
      id: 'bad-' + i,
      releaseURL,
      metrics: null,
    })),
  ];
  const { writes } = mountPlanner({ deliveries });
  await screen.findByTestId('delivery-list');
  assert.equal(
    screen.getAllByTestId('delivery-item').length,
    deliveries.length
  );
  assert.equal(byId('delivery-link').getAttribute('href'), url);
  const counts = byId('delivery-metrics');
  assert.equal(counts.querySelector('time').dateTime, metrics.observedAt);
  assert.deepEqual(
    [...counts.querySelectorAll('dd')].map((n) => n.textContent),
    ['0', '3']
  );
  assert.doesNotMatch(counts.textContent, /HIDDEN|Replies|Quotes/);
  assert.equal(screen.queryByTestId('delivery-allow'), null);
  assert.equal(writes.length, 0);
});
const secondSpace = {
  id: 'studio-B',
  role: 'owner',
  name: 'South studio',
  brands: 1,
};
const mediaOverview = {
  ...enrolled,
  spaces: [
    ...enrolled.spaces,
    secondSpace,
    { ...secondSpace, id: 'read-only', role: 'reader' },
  ],
};
const mediaList = (items) => ok({ orgId: enrolled.orgId, items });
const mediaBytes = (bytes = 'data') =>
  new Response(bytes, { headers: { 'Content-Type': asset.mime } });
const mediaPath = '/commercial/media?spaceId=' + asset.spaceId;
const chooseFile = (
  file = new File(['source'], 'صورة.png', { type: 'image/png' })
) => fireEvent.change(byId('media-file'), { target: { files: [file] } });
async function openMedia(mediaRequest) {
  mountPlanner({ overview: mediaOverview, mediaRequest });
  await screen.findByTestId('media-workspace');
  fill('media-workspace', asset.spaceId);
}

test('workspace upload uses browser multipart, then previews and downloads the saved WebP from authenticated reads', async (t) => {
  const { resolveObjectURL } = require('node:buffer');
  const calls = [];
  const queue = [
    mediaList([]),
    created({ ...asset, duplicate: false }),
    mediaList([asset]),
    mediaBytes(),
    mediaBytes(),
    mediaList([]),
  ];
  await openMedia((url, options) => {
    calls.push({ url, options });
    return queue.shift();
  });
  await screen.findByTestId('media-list');
  assert.equal(byId('media-workspace').options.length, 3);
  assert.ok(document.querySelector('a[href="/media"]'));
  assert.equal(calls[0].url, mediaPath);
  assert.equal(byId('media-upload').disabled, true);
  chooseFile();
  fireEvent.click(button('العربية'));
  clickId('media-upload');
  const saved = await screen.findByTestId('media-saved');
  assert.ok(saved.textContent.includes('حُفظت الصورة'));
  const row = await screen.findByTestId('media-item');
  assert.equal(row.dataset.mediaId, asset.id);
  assert.match(row.textContent, /23 × 17/);
  const { url, options } = calls[1];
  assert.equal(url, '/commercial/media');
  assert.equal(options.method, 'POST');
  assert.deepEqual(options.headers, { 'x-postral-action': 'media' });
  assert.ok(options.body instanceof FormData);
  assert.equal(options.body.get('expectedOrg'), enrolled.orgId);
  assert.equal(options.body.get('spaceId'), asset.spaceId);
  assert.equal(options.body.get('file').name, 'صورة.png');
  assert.equal(await options.body.get('file').text(), 'source');
  assert.equal(calls[2].url, mediaPath);
  clickId('media-preview');
  const image = await screen.findByTestId('media-image');
  assert.equal(await resolveObjectURL(image.src).text(), 'data');
  assert.equal(calls[3].url, '/commercial/media/' + asset.id);
  let download;
  t.mock.method(window.HTMLAnchorElement.prototype, 'click', function () {
    download = { name: this.download, blob: resolveObjectURL(this.href) };
  });
  await act(async () => clickId('media-download'));
  assert.equal(download.name, asset.name);
  assert.equal(download.blob.type, asset.mime);
  assert.equal(await download.blob.text(), 'data');
  assert.equal(calls[4].url, calls[3].url);
  fill('media-workspace', secondSpace.id);
  await screen.findByTestId('media-list');
  assert.equal(screen.queryByTestId('media-image'), null);
  assert.equal(resolveObjectURL(image.src), undefined);
  assert.equal(calls[5].url, '/commercial/media?spaceId=' + secondSpace.id);
  assert.ok(calls.every(({ options }) => options.cache === 'no-store'));
});

test('media rejects invalid files before upload and requires a matching workspace acknowledgment', async () => {
  const uploads = [];
  const results = [
    created({ ...asset, spaceId: secondSpace.id, duplicate: false }),
    error(429),
    error(403),
  ];
  await openMedia((url, options) => {
    if (url === mediaPath) return mediaList([]);
    uploads.push(options);
    return results.shift();
  });
  await screen.findByTestId('media-list');
  for (const invalid of [
    new File([], 'empty.png', { type: 'image/png' }),
    new File(['test'], 'file.svg', { type: 'image/svg+xml' }),
    new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'large.jpg', {
      type: 'image/jpeg',
    }),
  ]) {
    chooseFile(invalid);
    assert.equal(byId('media-upload').disabled, true);
    assert.ok(byId('media-error'));
  }
  assert.equal(uploads.length, 0);
  chooseFile();
  for (const message of [/unconfirmed/, /upload limit/, /access/]) {
    clickId('media-upload');
    assert.match(
      (await screen.findByTestId('media-error')).textContent,
      message
    );
    assert.equal(screen.queryByTestId('media-saved'), null);
  }
  assert.equal(uploads.length, 3);
  assert.equal(screen.queryByTestId('media-list'), null);
  assert.equal(byId('media-upload').disabled, true);
  assert.ok(!document.body.textContent.includes('صورة.png'));
  assert.doesNotMatch(document.body.textContent, /Private server detail/);
});

test('workspace switches discard pending bytes and refuse an out-of-scope image list', async () => {
  let finish;
  let signal;
  const late = new Promise((resolve) => {
    finish = resolve;
  });
  await openMedia((url, options) => {
    if (url === mediaPath) return mediaList([asset]);
    if (url.includes('?')) return mediaList([asset]);
    signal = options.signal;
    return late;
  });
  await screen.findByTestId('media-preview');
  clickId('media-preview');
  fill('media-workspace', secondSpace.id);
  await screen.findByTestId('media-error');
  assert.ok(signal.aborted);
  await act(async () => finish(mediaBytes()));
  assert.equal(screen.queryByTestId('media-image'), null);
  assert.equal(screen.queryByTestId('media-item'), null);
  assert.ok(!document.body.textContent.includes(asset.name));
});

test('duplicate receipt refreshes once and incorrect byte length does not open a preview', async () => {
  let finish;
  const pending = new Promise((resolve) => {
    finish = resolve;
  });
  const results = [
    mediaList([]),
    pending,
    mediaList([asset]),
    mediaBytes('shorter-than-original'),
  ];
  await openMedia(() => results.shift());
  await screen.findByTestId('media-list');
  chooseFile();
  clickId('media-upload');
  fireEvent.submit(byId('media-upload').form);
  assert.equal(results.length, 2);
  await act(async () => finish(created({ ...asset, duplicate: true })));
  assert.match(byId('media-saved').textContent, /Already saved/);
  clickId('media-preview');
  await screen.findByTestId('media-error');
  assert.equal(screen.queryByTestId('media-image'), null);
  assert.equal(results.length, 0);
});

test('operator diagnosis accepts only an exact reference and displays no raw provider response',async()=>{
  const reference='a131f8f5-967f-478b-afd2-1824b2c98df8';
  const record={reference,status:'uncertain',recordedAt:'2030-01-02T12:00:00Z',
    retryAllowed:false,content:'private-origin-detail'};
  const calls=mount([ok(totals),ok(record),ok({...record,retryAllowed:true})],true);
  await screen.findByText('Organizations');
  fill('diagnosis-reference',reference);
  clickId('diagnosis-submit');
  const result=await screen.findByTestId('diagnosis-result');
  assert.match(result.textContent,/Receipt missing/);
  assert.doesNotMatch(document.body.innerHTML,/private-origin-detail/);
  assert.equal(calls[1].url,'/commercial/diagnosis');
  assert.deepEqual(JSON.parse(calls[1].options.body),{reference});
  assert.equal(calls[1].options.headers['x-postral-action'],'diagnosis');
  clickId('diagnosis-submit');
  await screen.findByRole('alert');
  assert.equal(screen.queryByTestId('diagnosis-result'),null);
  assert.equal(calls.length,3);
});

const team = {
  orgId: account.orgId,
  address: 'a2f5ea19-69cd-4df4-88ec-c1c2df2ff020',
  spaces: [],
  inbox: [],
};
const teammate = 'ec230e4e-87ca-4a73-a1e6-840653357fed';
const invitationId = 'b3dde85c-6077-46b9-9a04-e8711c80c5e9';
const ownerSpace = {
  id: 'a9a995d6-ed58-4fdc-8c06-6b46e20ae291',
  name: 'North studio', used: 1, limit: 2, invites: [],
};
const shared = {
  id: invitationId, space: 'Shared project', state: 'pending', brands: [],
};

async function teamPanel(responses, profile = account) {
  const calls = mount([ok(profile), ...responses]);
  await screen.findByTestId('team-toggle');
  assert.deepEqual(calls, [getAccount]);
  clickId('team-toggle');
  await screen.findByTestId('team-address');
  assert.equal(calls[1].url, '/commercial/team');
  assert.equal(calls[1].options.cache, 'no-store');
  return calls;
}

test('workspace invites reserve seats, scope the label to the owner and revoke just that invitation', async () => {
  const before = ok({ ...team, spaces: [ownerSpace] });
  const after = ok({ ...team, spaces: [{
    ...ownerSpace, used: 2, invites: [{ id: invitationId, state: 'pending', label: 'Reviewer' }],
  }] });
  let finish;
  const pending = new Promise(resolve => { finish = resolve; });
  const calls = await teamPanel([before, pending, after, created({id: invitationId}), before], enrolled);
  fill('team-recipient', team.address);
  fill('team-label', '  Reviewer  ');
  assert.equal(byId('team-invite').disabled, true);
  fill('team-recipient', teammate.toUpperCase());
  fill('team-label', '<private>');
  assert.equal(byId('team-invite').disabled, true);
  fill('team-label', '  Reviewer  ');
  clickId('team-invite');
  fireEvent.submit(byId('team-invite').form);
  assert.equal(calls.length, 3);
  assert.equal(calls[2].url, '/commercial/team');
  assert.equal(calls[2].options.method, 'POST');
  assert.equal(calls[2].options.headers['x-postral-action'], 'team');
  assert.deepEqual(JSON.parse(calls[2].options.body), {
    expectedOrg: team.orgId, action: 'invite', spaceId: ownerSpace.id,
    address: teammate, label: 'Reviewer',
  });
  await act(async () => finish(created({ id: invitationId })));
  await screen.findByTestId('team-capacity');
  assert.equal(byId('team-invite').disabled, true);
  assert.equal(byId('team-recipient').value, '');
  assert.equal(byId('team-outgoing').dataset.state, 'pending');
  clickId('team-revoke');
  await screen.findByTestId('team-outbox-empty');
  assert.deepEqual(JSON.parse(calls[4].options.body), {
    expectedOrg: team.orgId, action: 'revoke', id: invitationId,
  });
  assert.equal(calls.length, 6);
  assert.equal(screen.queryByTestId('team-capacity'), null);
  assert.equal(byId('team-seats').dataset.used, '1');
});

test('invitees without a plan receive brands only after acceptance and lose them on refresh', async () => {
  document.documentElement.dir = 'rtl';
  const calls = await teamPanel([
    ok({ ...team, inbox: [shared] }), created({id: invitationId}),
    ok({ ...team, inbox: [{...shared, state: 'accepted', brands: ['الشمال']}] }),
    ok(team),
  ]);
  assert.equal(byId('team-address').textContent, team.address);
  assert.equal(screen.queryByTestId('team-brand'), null);
  assert.equal(screen.queryByTestId('team-recipient'), null);
  assert.equal(byId('team-accept').textContent, 'قبول الدعوة');
  clickId('team-accept');
  await screen.findByTestId('team-brand');
  assert.deepEqual(JSON.parse(calls[2].options.body), {
    expectedOrg: team.orgId, action: 'accept', id: invitationId,
  });
  assert.equal(byId('team-brand').textContent, 'الشمال');
  assert.equal(screen.queryByTestId('team-accept'), null);
  clickId('team-refresh');
  await screen.findByTestId('team-inbox-empty');
  assert.equal(screen.queryByTestId('team-brand'), null);
  assert.equal(calls.length, 5);
});

test('revoked and uncertain writes refresh without resending or exposing server details', async () => {
  for (const refusal of [error(409), Error('Private network detail'), created({id: teammate})]) {
    const calls = await teamPanel([ok({...team, inbox:[shared]}), refusal, ok(team)]);
    clickId('team-accept');
    await screen.findByTestId('team-inbox-empty');
    assert.ok(byId('team-error'));
    assert.doesNotMatch(document.body.textContent, /Private|Shared project/);
    assert.equal(calls.length, 4);
    assert.equal(calls[3].options.cache, 'no-store');
    cleanup();
  }
});

test('team panel aborts closed requests and discards mismatched or malformed workspace responses', async () => {
  let finish;
  const pending = new Promise(resolve => { finish = resolve; });
  const calls = await teamPanel([
    ok(team), pending, ok({...team, orgId: 'other', inbox: [shared]}),
    ok({...team, inbox: [{ ...shared, state: 'accepted', brands: null }]}),
  ]);
  clickId('team-refresh');
  clickId('team-toggle');
  assert.equal(calls[2].options.signal.aborted, true);
  clickId('team-toggle');
  await screen.findByTestId('team-error');
  await act(async () => finish(ok({...team, inbox: [shared]})));
  assert.equal(screen.queryByTestId('team-address'), null);
  clickId('team-refresh');
  await screen.findByTestId('team-error');
  assert.equal(screen.queryByTestId('team-address'), null);
  assert.doesNotMatch(document.body.textContent, /Shared project/);
});

const attachment = 'a private attachment fixture';
const contributionId = 'aa7fc5a3-8fe8-4ec2-ac00-89d50cb4dce6';
const fingerprint = require('node:crypto').createHash('sha256').update(attachment).digest('hex');
const proof = { briefId: contributionId, digest: fingerprint };
const shareImage = (value = attachment) =>
  new Response(value, { status: 201, headers: { 'Content-Type': 'image/webp' } });
const copyForReview = 'Review this\nصورة للمراجعة';
const assignedImage = { id: '1910fe42-4984-47bb-a74d-18d0cddc22d7', name: 'private.webp' };
const contributionView = (owner, state) => ok({
  owner, inviteId: invitationId, images: !state && owner ? [assignedImage] : [],
  brief: state ? {
    id: contributionId, imageName: assignedImage.name, digest: fingerprint,
    state, text: state === 'assigned' ? null : copyForReview,
  } : null,
});
async function assignmentPanel(owner, results) {
  const space = { ...ownerSpace, used: 2, invites: [
    { id: invitationId, label: 'Reviewer', state: 'accepted' },
  ] };
  const info = owner ? { ...team, spaces: [space] } : {
    ...team, inbox: [{ ...shared, state: 'accepted', brands: ['Invited workspace'] }],
  };
  const calls = await teamPanel([ok(info), ...results], owner ? enrolled : account);
  clickId('contribution-toggle');
  return calls;
}
function checkContribution(call, body) {
  assert.equal(call.url, '/commercial/contribution');
  assert.equal(call.options.method, 'POST');
  assert.equal(call.options.cache, 'no-store');
  assert.equal(call.options.headers['x-postral-action'], 'contribution');
  assert.deepEqual(JSON.parse(call.options.body), {
    expectedOrg: team.orgId, inviteId: invitationId, ...body,
  });
}

test('owner explicitly shares one image and the panel releases its private preview on close', async () => {
  const calls = await assignmentPanel(true, [contributionView(true, null),
    created({id: contributionId}), contributionView(true, 'assigned'), shareImage()]);
  await screen.findByTestId('contribution-image-select');
  assert.ok(byId('contribution-assign').disabled);
  fill('contribution-image-select', assignedImage.id);
  clickId('contribution-assign');
  const image = await screen.findByTestId('contribution-image');
  const { resolveObjectURL } = require('node:buffer');
  assert.equal(await resolveObjectURL(image.src).text(), attachment);
  assert.equal(screen.queryByTestId('contribution-assign'), null);
  assert.equal(screen.queryByTestId('contribution-text'), null);
  checkContribution(calls[2], {action:'view'});
  checkContribution(calls[3], {action:'assign', mediaId:assignedImage.id});
  checkContribution(calls[4], {action:'view'});
  checkContribution(calls[5], {action:'preview', ...proof});
  clickId('contribution-toggle');
  assert.equal(resolveObjectURL(image.src), undefined);
});

test('guest submits multilingual plain text once after the matching image loads', async () => {
  document.documentElement.lang = 'ar';
  const calls = await assignmentPanel(false, [contributionView(false, 'assigned'), shareImage(),
    created({id: contributionId}), contributionView(false, 'submitted'), shareImage()]);
  const image = await screen.findByTestId('contribution-image');
  fill('contribution-text', copyForReview);
  assert.ok(byId('contribution-submit').disabled);
  fireEvent.load(image);
  fill('contribution-text', '<markup>');
  assert.ok(byId('contribution-submit').disabled);
  fill('contribution-text', copyForReview);
  assert.equal(byId('contribution-submit').textContent, 'إرسال للموافقة');
  clickId('contribution-submit');
  assert.equal((await screen.findByTestId('contribution-copy')).textContent, copyForReview);
  assert.equal(byId('contribution-brief').dataset.state, 'submitted');
  assert.equal(screen.queryByTestId('contribution-text'), null);
  assert.equal(screen.queryByTestId('contribution-approve'), null);
  checkContribution(calls[4], {action:'submit', text:copyForReview, ...proof});
  assert.equal(calls.length, 7);
});

test('owner approval and return use the reviewed digest and leave no second decision', async () => {
  for (const [action,state] of [['approve','approved'], ['return','returned']]) {
    const calls = await assignmentPanel(true, [contributionView(true, 'submitted'), shareImage(),
      created({id: contributionId}), contributionView(true, state), shareImage()]);
    const image = await screen.findByTestId('contribution-image');
    assert.ok(byId('contribution-' + action).disabled);
    fireEvent.load(image);
    clickId('contribution-' + action);
    await screen.findByTestId('contribution-copy');
    assert.equal(byId('contribution-brief').dataset.state, state);
    assert.equal(screen.queryByTestId('contribution-approve'), null);
    assert.equal(screen.queryByTestId('contribution-return'), null);
    checkContribution(calls[4], {action, expectedText:copyForReview, ...proof});
    assert.equal(calls.length, 7);
    cleanup();
  }
});

test('wrong account roles, altered bytes and declined previews expose no assignment', async () => {
  for (const replies of [
    [contributionView(true, 'submitted')],
    [contributionView(false, 'submitted'), shareImage('different')],
    [contributionView(false, 'submitted'), error(403)],
  ]) {
    await assignmentPanel(false, replies);
    await screen.findByTestId('contribution-error');
    assert.equal(screen.queryByTestId('contribution-brief'),null);
    assert.doesNotMatch(document.body.textContent,/Review this|private.webp|Private server/);
    cleanup();
  }
});

test('ambiguous and conflicting decisions clear the stale copy and require a fresh read', async () => {
  for (const refusal of [error(409), Error('Private network detail')]) {
    const calls = await assignmentPanel(true, [contributionView(true, 'submitted'), shareImage(),
      refusal, contributionView(true, 'returned'), shareImage()]);
    fireEvent.load(await screen.findByTestId('contribution-image'));
    clickId('contribution-approve');
    await screen.findByTestId('contribution-error');
    assert.equal(screen.queryByTestId('contribution-brief'), null);
    assert.equal(calls.length, 5);
    clickId('contribution-refresh');
    await screen.findByTestId('contribution-copy');
    checkContribution(calls[5], {action:'view'});
    assert.equal(byId('contribution-brief').dataset.state, 'returned');
    cleanup();
  }
});

const agency = {...enrolled, spaces: [
  ...enrolled.spaces,
  { id:'workspace-B', name:'South studio', role:'owner', brands:1 },
  { id:'workspace-C', name:'Reader studio', role:'reader', brands:1 },
]};
function sampleReport(spaceId='workspace-A', days=7) {
  const boundary=i=>new Date(Date.UTC(2030,2,31-days+i)).toISOString();
  return {
    orgId:agency.orgId, spaceId, days,
    from:days===7?'2030-03-24T00:00:00Z':'2030-03-01T00:00:00Z', to:'2030-03-31T00:00:00Z',
    frequency:Array.from({length:days},(_,i)=>({
      from:boundary(i),to:boundary(i+1),posts:i===days-3?1:0,
    })),
    totalPosts:1, totals:{Favorites:{sum:'0',observed:1},Replies:{sum:'3',observed:1}},
    postsTruncated:false,draftsTruncated:false,
    drafts:[{id:'draft',brand:'Brand',channel:'Threads',content:'Draft '+spaceId}],
    posts:[{id:'post',brand:'Brand',channel:'Mastodon',publishedAt:'2030-03-28T23:45:00Z',
      observedAt:'2030-03-30T12:00:00Z',counts:{Favorites:0,Replies:3}}],
  };
}
test('client ranking keeps zero above missing and rejects stale metric results',async()=>{
  const ranked=sampleReport();
  ranked.sortBy='Favorites';
  ranked.totalPosts=2;
  ranked.frequency[4].posts=2;
  ranked.posts[0].excerpt='Measured zero';
  ranked.posts.push({...ranked.posts[0],id:'missing',counts:null,observedAt:null,excerpt:null});
  const calls=mount([ok(agency),ok(sampleReport()),ok(ranked),ok(ranked)]);
  fireEvent.click(await screen.findByTestId('client-open'));
  fill('client-space','workspace-A');
  await screen.findByTestId('client-report');
  fill('client-sort','Favorites');
  await screen.findByTestId('client-sort-note');
  assert.equal(JSON.parse(calls[2].options.body).sortBy,'Favorites');
  assert.deepEqual(screen.getAllByTestId('client-excerpt').map(x=>x.textContent),
    ['Measured zero','Original text unavailable']);
  fill('client-sort','Boosts');
  await screen.findByTestId('client-error');
  assert.equal(screen.queryByTestId('client-excerpt'),null);
});

test('client reports isolate snapshots and preserve missing counters, exact totals and partial coverage', async ()=>{
  const rolling=sampleReport('workspace-A',30);
  rolling.totalPosts=101;
  rolling.frequency[0].posts=100;
  rolling.totals.Replies={sum:'9007199254740993',observed:15};
  rolling.postsTruncated=true;
  rolling.draftsTruncated=true;
  const calls=mount([ok(agency),ok(sampleReport()),ok(rolling)]);
  fireEvent.click(await screen.findByTestId('client-open'));
  assert.equal(screen.queryByText(agency.name),null);
  assert.equal(screen.queryByText('Reader studio'),null);
  assert.equal(calls.length,1);
  fill('client-space','workspace-A');
  await screen.findByTestId('client-report');
  assert.equal(calls[1].url,'/commercial/client-report');
  assert.equal(calls[1].options.headers['x-postral-action'],'client-report');
  assert.equal(calls[1].options.method,'POST');
  assert.deepEqual(JSON.parse(calls[1].options.body),{expectedOrg:agency.orgId,spaceId:'workspace-A',days:7});
  assert.equal(byId('client-metric-Favorites').textContent,'0');
  assert.equal(byId('client-total-Favorites').textContent,'0');
  assert.equal(byId('client-metric-Boosts').textContent,'Unavailable');
  assert.equal(byId('client-total-Boosts').getAttribute('data-observed'),'0');
  assert.deepEqual(screen.getAllByTestId('client-bucket').map(row=>row.dataset.posts),
    ['0','0','0','0','1','0','0']);
  fill('client-days','30');
  await screen.findByTestId('client-report');
  assert.equal(JSON.parse(calls[2].options.body).days,30);
  assert.equal(byId('client-total-posts').textContent,'101');
  const daily=screen.getAllByTestId('client-bucket');
  assert.equal(daily.length,30);
  assert.equal(daily[0].dataset.posts,'100');
  assert.equal(daily[27].dataset.posts,'1');
  assert.equal(daily.reduce((n,row)=>n+Number(row.dataset.posts),0),101);
  assert.equal(byId('client-total-Replies').textContent,'9,007,199,254,740,993');
  assert.equal(byId('client-total-Replies').getAttribute('data-observed'),'15');
  assert.ok(screen.getByText(/latest 100 confirmed/));
  assert.ok(screen.getByText(/latest 30 drafts/));
  fireEvent.click(button('العربية'));
  assert.equal(byId('client-metric-Boosts').textContent,'غير متاح');
  assert.match(byId('client-frequency').textContent,/المنشورات المؤكدة كل ٢٤ ساعة/);
  assert.equal(daily[0].querySelector('strong').textContent,'١٠٠');
  assert.equal(calls.length,3);
  clickId('client-back');
  assert.ok(screen.getByText(agency.name));
  assert.equal(screen.queryByTestId('client-report'),null);
});


test('daily confirmation windows retain every zero and precise UTC boundaries',async()=>{
  const report=sampleReport();
  const exact=iso=>iso.replace(/00:00:00(?:\.000)?Z$/, '14:07:08.234567+00:00');
  report.from=exact(report.from);
  report.to=exact(report.to);
  report.frequency=report.frequency.map(row=>({from:exact(row.from),to:exact(row.to),posts:0}));
  report.totalPosts=0;
  report.posts=[];
  report.totals={};
  mount([ok(agency),ok(report)]);
  fireEvent.click(await screen.findByTestId('client-open'));
  fill('client-space','workspace-A');
  const chart=await screen.findByTestId('client-frequency');
  const buckets=screen.getAllByTestId('client-bucket');
  assert.equal(buckets.length,7);
  assert.ok(buckets.every(row=>row.dataset.posts==='0' && row.querySelector('strong').textContent==='0'));
  assert.match(chart.textContent,/14:07:08\.234567 UTC/);
  fireEvent.click(chart.querySelector('summary'));
  assert.equal(chart.querySelector('details').open,true);
  const rows=chart.querySelectorAll('tbody tr');
  assert.equal(rows.length,7);
  assert.equal(rows[0].querySelector('time').dateTime,report.from);
  assert.equal(rows[6].querySelectorAll('time')[1].dateTime,report.to);
  assert.match(chart.textContent,/End \(excluded\)/);
  assert.ok(screen.getByText(/No confirmed posts in this period/));
});

test('daily confirmations fail closed on invalid counts, coverage or time boundaries',async()=>{
  const malformed=[
    r=>delete r.frequency,
    r=>{ r.posts[0].publishedAt=r.to; },
    r=>r.frequency.pop(),
    r=>r.frequency.reverse(),
    r=>{ r.frequency[2]=null; },
    r=>{ r.frequency[0].posts=-1; r.frequency[1].posts=1; },
    r=>{ r.frequency[0].posts=0.5; r.frequency[1].posts=0.5; },
    r=>{ r.frequency[0].posts=1; },
    r=>{ r.frequency[1].from='2030-03-25T01:00:00Z'; },
    r=>{ r.frequency[1].from='2030-03-24T23:00:00Z'; },
    r=>{ r.frequency[2].to=r.frequency[3].from='2030-03-27T00:00:00.000001Z'; },
    r=>{ r.from='2030-03-23T00:00:00Z'; },
    r=>{ r.to='2030-04-01T00:00:00Z'; },
  ];
  const calls=mount([ok(agency),...malformed.map(mutate=>{
    const report=sampleReport();
    mutate(report);
    return ok(report);
  })]);
  fireEvent.click(await screen.findByTestId('client-open'));
  for(const [index] of malformed.entries()){
    if(index) clickId('client-refresh');
    else fill('client-space','workspace-A');
    await screen.findByTestId('client-error');
    assert.equal(screen.queryByTestId('client-frequency'),null);
    assert.equal(screen.queryByTestId('client-report'),null);
  }
  assert.equal(calls.length,malformed.length+1);
});

test('client changes abort pending reads and reject stale or malformed snapshots',async()=>{
  let finish;
  const delayed=new Promise(resolve=>{finish=resolve;});
  const south=sampleReport('workspace-B');
  const calls=mount([ok(agency),delayed,ok(south),ok(sampleReport()),ok({...south,totals:{Favorites:{sum:'1e9',observed:1}}}),error(403)]);
  fireEvent.click(await screen.findByTestId('client-open'));
  fill('client-space','workspace-A');
  fill('client-space','workspace-B');
  assert.equal(calls[1].options.signal.aborted,true);
  await screen.findByText('Draft workspace-B');
  await act(async()=>finish(ok(sampleReport())));
  assert.equal(screen.queryByText('Draft workspace-A'),null);
  for(let i=0;i<3;i++){
    clickId('client-refresh');
    assert.equal(screen.queryByTestId('client-report'),null);
    await screen.findByTestId('client-error');
    assert.equal(screen.queryByText(/Private server detail/),null);
  }
});

test('client report controls are unavailable to ordinary members',async()=>{
  mount([ok({...agency,role:'USER'})]);
  await screen.findByText(agency.name);
  assert.equal(screen.queryByTestId('client-open'),null);
});

async function sampleArchive() {
  const bytes = await require('sharp')({
    create:{width:8,height:4,channels:3,background:'#123456'},
  }).webp().toBuffer();
  const digest = require('node:crypto').createHash('sha256').update(bytes).digest('hex');
  const exportedAt = '2030-03-31T00:00:00Z';
  const metadata = {
    id:'5bd958cd-7f46-41f2-a441-f92d3195b287',name:'../صورة.webp',
    size:bytes.length,digest,width:8,height:4,mime:'image/webp',createdAt:exportedAt,
  };
  const manifest = {
    schema:1,orgId:agency.orgId,spaceId:'workspace-A',workspace:'North studio',exportedAt,
    brands:[{id:'brand',name:'علامة تجارية'}],channels:[],posts:[],media:[metadata],reviews:[],
    deliveries:[],archivedAttempts:[],invitations:[],contributions:[],studioUsage:[],
  };
  const media = {ok:true,blob:async()=>new Blob([bytes],{type:'image/webp'})};
  return {manifest,bytes,metadata,media};
}

async function openArchive(responses) {
  const calls = mount([ok(agency),ok(sampleReport()),...responses]);
  fireEvent.click(await screen.findByTestId('client-open'));
  fill('client-space','workspace-A');
  await screen.findByTestId('client-export');
  return calls;
}

test('workspace export downloads a verified USTAR with complete JSON and safe media paths', async t=>{
  const {manifest,bytes,media,metadata} = await sampleArchive();
  const calls=await openArchive([ok(manifest),media]);
  let archive;
  const click=t.mock.method(window.HTMLAnchorElement.prototype,'click',function(){
    archive={filename:this.download,blob:require('node:buffer').resolveObjectURL(this.href)};
  });
  clickId('client-export');
  await screen.findByTestId('client-export-ready');
  assert.equal(click.mock.callCount(),1);
  assert.equal(calls[2].url,'/commercial/workspace-export');
  assert.deepEqual(JSON.parse(calls[2].options.body),{expectedOrg:agency.orgId,spaceId:manifest.spaceId});
  assert.equal(calls[2].options.headers['x-postral-action'],'workspace-export');
  assert.equal(calls[2].options.method,'POST');
  assert.equal(calls[3].url,'/commercial/media/'+metadata.id);
  assert.equal(calls[3].options.cache,'no-store');
  assert.equal(archive.filename,'postral-workspace.tar');
  assert.equal(archive.blob.type,'application/x-tar');
  const tar=Buffer.from(await archive.blob.arrayBuffer());
  let offset=0;
  function next(path){
    const header=Buffer.from(tar.subarray(offset,offset+512));
    assert.equal(header.toString('ascii',0,100).split('\0')[0],path);
    assert.equal(header.toString('ascii',257,265),'ustar\0'+'00');
    const checksum=parseInt(header.toString('ascii',148,154),8);
    header.fill(32,148,156);
    assert.equal(header.reduce((a,b)=>a+b,0),checksum);
    const size=parseInt(header.toString('ascii',124,135),8);
    const content=tar.subarray(offset+512,offset+512+size);
    offset+=512+Math.ceil(size/512)*512;
    return content;
  }
  assert.deepEqual(JSON.parse(next('workspace.json').toString('utf8')),manifest);
  assert.deepEqual(next('media/'+metadata.id+'.webp'),bytes);
  assert.deepEqual(tar.subarray(offset),Buffer.alloc(1024));
});

test('workspace export refuses incomplete, mismatched, duplicate and unverified files without a download', async t=>{
  const {manifest,bytes,media,metadata}=await sampleArchive();
  const second={...metadata,id:'c1d37d04-bb13-493b-bc2f-44ffc6b1856b'};
  const click=t.mock.method(window.HTMLAnchorElement.prototype,'click',()=>{});
  const cases=[
    [ok({...manifest,spaceId:'workspace-B'})],
    [ok({...manifest,posts:undefined})],
    [ok({...manifest,channels:[{secret:'unexpected'}]})],
    [ok({...manifest,media:[metadata,{...metadata,id:metadata.id.toUpperCase()}]})],
    [ok({...manifest,media:[{...metadata,id:'../other'}]})],
    [ok({...manifest,media:[metadata,second]}),media,error(403)],
    [ok({...manifest,media:[{...metadata,digest:'0'.repeat(64)}]}),media],
    [ok({...manifest,media:[{...metadata,size:bytes.length+1}]}),media],
    [ok(manifest),{ok:true,blob:async()=>new Blob([bytes],{type:'image/png'})}],
  ];
  const responses=cases.flat();
  const calls=await openArchive(responses);
  for(const row of cases){
    const previous=calls.length;
    clickId('client-export');
    await screen.findByTestId('client-export-error');
    assert.equal(calls.length,previous+row.length);
    assert.equal(calls.at(-1).options.signal.aborted,true);
    assert.equal(click.mock.callCount(),0);
  }
});

test('workspace switch aborts an export in progress even if the old request completes', async t=>{
  const {manifest,media}=await sampleArchive();
  const click=t.mock.method(window.HTMLAnchorElement.prototype,'click',()=>{});
  let resolve;
  const pending=new Promise(done=>{resolve=done;});
  const calls=await openArchive([ok(manifest),pending,ok(sampleReport('workspace-B'))]);
  await act(async()=>clickId('client-export'));
  assert.equal(byId('client-export').disabled,true);
  fill('client-space','workspace-B');
  assert.equal(calls[3].options.signal.aborted,true);
  await act(async()=>resolve(media));
  await screen.findByText('Draft workspace-B');
  assert.equal(screen.queryByTestId('client-export-ready'),null);
  assert.equal(click.mock.callCount(),0);
});

const deletionResponse = { ...ok({ deleted: true }), status: 201 };

async function openDeletion() {
  fireEvent.click(await screen.findByTestId('close-account-open'));
  fill('close-account-password', ' synthetic only ');
  fill('close-account-confirmation', 'DELETE');
}

test('deletion requires exact review and confirmed receipt, posts once and replaces history', async () => {
  const redirects = [];
  let finish;
  const pending = new Promise(resolve => { finish = resolve; });
  const calls = mount([ok(enrolled), pending], false, { replace: url => redirects.push(url) });
  await screen.findByTestId('close-account-open');
  assert.equal(screen.queryByTestId('close-account-password'), null);
  clickId('close-account-open');
  assert.match(document.body.textContent, /cannot undo/);
  assert.match(document.body.textContent, /minimal audit/);
  assert.match(document.body.textContent, /social networks/);
  const password = byId('close-account-password');
  const submit = byId('close-account-submit');
  assert.equal(password.type, 'password');
  assert.equal(password.autocomplete, 'current-password');
  fill('close-account-confirmation', 'DELETE');
  assert.equal(submit.disabled, true);
  fireEvent.submit(password.form);
  fill('close-account-password', ' synthetic only ');
  for (const text of ['delete', 'DELETE ', 'DELET', '']) {
    fill('close-account-confirmation', text);
    assert.equal(submit.disabled, true);
    fireEvent.submit(password.form);
  }
  assert.deepEqual(calls, [getAccount]);
  fill('close-account-confirmation', 'DELETE');
  assert.equal(submit.disabled, false);
  fireEvent.click(submit);
  fireEvent.submit(password.form);
  assert.equal(submit.disabled, true);
  assert.equal(password.value, '');
  assert.equal(byId('close-account-confirmation').value, '');
  assert.equal(byId('close-account-cancel').disabled, true);
  assert.equal(calls.length, 2);
  const { url, options } = calls[1];
  assert.equal(url, '/commercial/close-account');
  assert.equal(options.method, 'POST');
  assert.deepEqual(options.headers, {
    'x-postral-action': 'close-account',
    'Content-Type': 'application/json',
  });
  assert.deepEqual(JSON.parse(options.body), {
    expectedOrg: account.orgId, password: ' synthetic only ', confirmation: 'DELETE',
  });
  assert.equal(options.cache, 'no-store');
  assert.equal(options.redirect, 'error');
  assert.deepEqual(redirects, []);
  await act(async () => finish(deletionResponse));
  assert.deepEqual(redirects, ['/auth/login']);
  assert.equal(calls.length, 2);
});

test('deletion never redirects or replays on ambiguous, blocked or malformed responses', async () => {
  for (const result of [
    error(403), error(409), error(429), new Error('Private details'),
    ok({ deleted: true }), { ...ok({ deleted: 'true' }), status: 201 },
  ]) {
    const redirects = [];
    const calls = mount([ok(account), result], false, { replace: url => redirects.push(url) });
    await openDeletion();
    clickId('close-account-submit');
    await screen.findByTestId('close-account-error');
    assert.doesNotMatch(document.body.textContent, /Private|synthetic only/);
    assert.equal(byId('close-account-password').value, '');
    assert.equal(byId('close-account-confirmation').value, '');
    assert.equal(byId('close-account-submit').disabled, true);
    assert.deepEqual(redirects, []);
    assert.equal(calls.length, 2);
    cleanup();
  }
});

test('Arabic cancellation and organization change discard deletion authority', async () => {
  const next = { ...account, name: 'Next organization', orgId: 'other' };
  const calls = mount([ok(account), ok({ spaceId: 'new' }), ok(next)]);
  await openDeletion();
  fireEvent.click(button('العربية'));
  assert.match(document.body.textContent, /لا يمكن التراجع/);
  clickId('close-account-cancel');
  clickId('close-account-open');
  assert.equal(byId('close-account-password').value, '');
  assert.equal(byId('close-account-confirmation').value, '');
  fireEvent.click(button('English'));
  fill('close-account-password', ' synthetic only ');
  fill('close-account-confirmation', 'DELETE');
  fill('trial-workspace', 'Example');
  fireEvent.click(button(/^Start trial/));
  await screen.findByText(next.name);
  assert.equal(screen.queryByTestId('close-account-submit'), null);
  clickId('close-account-open');
  assert.equal(byId('close-account-password').value, '');
  assert.equal(byId('close-account-submit').disabled, true);
  assert.equal(calls.length, 3);
  assert.ok(calls.every(call => call.url !== '/commercial/close-account'));
});

test('unmounted deletion ignores late results and operators never see the form', async () => {
  const redirects = [];
  let finish;
  const pending = new Promise(resolve => { finish = resolve; });
  const calls = mount([ok(account), pending], false, { replace: url => redirects.push(url) });
  await openDeletion();
  clickId('close-account-submit');
  cleanup();
  assert.equal(calls[1].options.signal.aborted, true);
  await act(async () => finish(deletionResponse));
  assert.deepEqual(redirects, []);
  mount([ok(totals)], true);
  await screen.findByText('No recent failures recorded.');
  assert.equal(screen.queryByTestId('close-account-open'), null);
});
