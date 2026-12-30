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

function load(relative, mocked, env = {}) {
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
  compileFunction(compiled.outputText, ['exports', 'require', 'process'], {
    filename,
  })(exports, dependency, { env });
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

function mount(responses, operator = false) {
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
    '@postral/helpers/commercial/catalog.json': catalog,
    './reviews': { DraftReviews: () => null },
    './console.module.css': {},
  });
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
    ['Failed posts', 'failed'],
    ['Overdue by 15 min', 'overdue'],
  ])
    assert.equal(metric(label), String(totals[key]));
  assert.equal(
    document.querySelector('time').parentElement.querySelector('strong')
      .textContent,
    '3'
  );
  assert.ok(screen.getByText(/read-only/));
  assert.equal(document.querySelector('form'), null);
  assert.equal(screen.queryByRole('textbox'), null);
  assert.ok(!document.body.innerHTML.includes(extra));
  fireEvent.click(button('العربية'));
  assert.equal(screen.getByRole('main').dir, 'rtl');
  assert.equal(metric('المؤسسات'), totals.organizations.toLocaleString('ar'));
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
