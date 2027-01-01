// node --test commercial/history/test.cjs
const { test, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { compileFunction } = require('node:vm');
const { JSDOM } = require('jsdom');
const ts = require('typescript');
const React = require('react');

const { window } = new JSDOM('<!doctype html><html><body></body></html>', {
  url: 'https://postral.example/billing',
});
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
  within,
} = require('@testing-library/react');
afterEach(cleanup);
after(() => window.close());

const filename = resolve(
  __dirname,
  '../../apps/frontend/src/components/commercial/history.tsx'
);
const compiled = ts.transpileModule(readFileSync(filename, 'utf8'), {
  fileName: filename,
  reportDiagnostics: true,
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
    esModuleInterop: true,
    jsx: ts.JsxEmit.ReactJSX,
  },
});
assert.equal(compiled.diagnostics.length, 0);
const entry = {
  id: 'post-23',
  space: 'Team',
  brand: 'Sunrise',
  channel: 'صباح',
  provider: 'mastodon.social',
  publishDate: '2031-04-09T14:00:00+03:00',
  status: 'held',
  attemptedAt: null,
  confirmedAt: null,
};
const reply = (items, orgId = 'A') => ({
  ok: true,
  json: async () => ({ orgId, items, reviews: [] }),
});
test('owner agreement requires a matching receipt before a redacted reply can be downloaded', async () => {
  const row = {...entry, status:'blocked', support:'reviewing'};
  const payload = {reference:row.id, status:row.status, agreement:'hold-and-check-provider', retryAuthorized:false};
  const receipt = {...payload, support:'reviewing'};
  const { calls } = mount([reply([row]),
    {status:201, json:async()=>({...receipt,reference:'other'})},
    {status:201, json:async()=>({...receipt,private:'never export'})},
  ],true);
  const button = await screen.findByTestId('support-agreement');
  fireEvent.click(button);
  await screen.findByText(/تعذّر تأكيد موافقتك/);
  assert.equal(screen.queryByTestId('support-reply'),null);
  fireEvent.click(button);
  const link = await screen.findByTestId('support-reply');
  assert.deepEqual(JSON.parse(decodeURIComponent(link.href.split(',')[1])),receipt);
  assert.equal(calls.length,3);
  for(const {url,options} of calls.slice(1)) {
    assert.equal(url,'/commercial/incident-agreement');
    assert.equal(options.method,'POST');
    assert.equal(options.headers['x-postral-action'],'incident-agreement');
    assert.deepEqual(JSON.parse(options.body),payload);
  }
});
function mount(steps, ar = false) {
  const calls = [];
  const request = async (url, options) => {
    const next = steps[calls.length];
    calls.push({ url, options });
    if (!next) throw Error('Unexpected call');
    if (next instanceof Error) throw next;
    return next;
  };
  const exports = {};
  compileFunction(compiled.outputText, ['exports', 'require'], { filename })(
    exports,
    (name) => {
      if (name === '@postral/helpers/utils/custom.fetch')
        return { useFetch: () => request };
      if (name === './history.module.css') return {};
      assert.ok(['react', 'react/jsx-runtime'].includes(name));
      return require(name);
    }
  );
  const view = (orgId, ar, activity) =>
    React.createElement(exports.PublishingHistory, { orgId, ar, activity });
  const root = render(view('A', ar, 0));
  return {
    calls,
    change: (orgId, ar = false, activity = 0) =>
      root.rerender(view(orgId, ar, activity)),
  };
}

test('each state stays distinct, only a provider receipt confirms delivery, and support reports stay private', async () => {
  const statuses = [
    'held',
    'armed',
    'sending',
    'uncertain',
    'confirmed',
    'blocked',
    'rejected',
    'withdrawn',
    'restore_review',
  ];
  const labels = [
    'On hold',
    'Authorized for delivery',
    'Sending',
    'Delivery uncertain',
    'Confirmed by provider',
    'Blocked',
    'Rejected',
    'Authorization withdrawn',
    'Review after restore',
  ];
  const items = statuses.map((status, index) => ({
    ...entry,
    id: 'record-' + index,
    status,
    attemptedAt: ['sending', 'uncertain', 'confirmed', 'rejected'].includes(
      status
    )
      ? '2031-04-09T11:00:00.150Z'
      : null,
    confirmedAt: status === 'confirmed' ? '2031-04-09T11:00:02.000Z' : null,
    token: 'private token',
    content: '<script>secret</script>',
  }));
  const { calls, change } = mount([reply(items)]);
  const list = await screen.findByTestId('history-list');
  assert.equal(list.tabIndex, 0);
  const rows = within(list).getAllByRole('listitem');
  assert.equal(rows.length, items.length);
  rows.forEach((row, index) => {
    assert.equal(row.dataset.recordId, items[index].id);
    assert.equal(row.dataset.status, statuses[index]);
    assert.equal(
      within(row).getByTestId('history-status').textContent,
      labels[index]
    );
    assert.equal(
      within(row).getByTestId('history-id').textContent,
      items[index].id
    );
    assert.equal(
      within(row).getByTestId('history-publish-date').textContent,
      '2031-04-09 11:00:00 UTC'
    );
    assert.match(row.textContent, /صباح.*mastodon.social.*Team.*Sunrise/);
  });
  assert.equal(screen.getAllByTestId('history-attempted-at').length, 4);
  assert.equal(
    screen.getByTestId('history-confirmed-at').dateTime,
    items[4].confirmedAt
  );
  assert.match(rows[3].textContent, /Do not retry/);
  assert.match(rows[8].textContent, /Reconcile.*Do not retry/);
  assert.match(rows[5].textContent, /was not sent/);
  assert.match(rows[6].textContent, /was not sent/);
  assert.doesNotMatch(list.textContent, /private token|secret/);
  assert.equal(screen.getAllByRole('button').length, 1);
  const reports = screen.getAllByRole('link');
  assert.equal(reports.length, 4);
  assert.equal(screen.queryByTestId('support-agreement'), null);
  for (const [position, index] of [3, 5, 6, 8].entries()) {
    const file = reports[position];
    assert.equal(file.download, 'postral-attempt.json');
    assert.equal(file, within(rows[index]).getByTestId('support-report'));
    const prefix = 'data:application/json;charset=utf-8,';
    assert(file.href.startsWith(prefix));
    const record = items[index];
    assert.deepEqual(JSON.parse(decodeURIComponent(file.href.slice(prefix.length))), {
      reference: record.id, status: record.status, scheduled: record.publishDate,
      attempted: record.attemptedAt, confirmed: null, support: null,
    });
  }
  change('A', true);
  assert.equal(screen.getByRole('region', { name: 'سجل النشر' }).dir, 'rtl');
  assert.equal(screen.getByTestId('history-confirmed-at').dir, 'ltr');
  assert.match(rows[8].textContent, /لا تُعِد المحاولة/);
  assert.match(rows[4].textContent, /أكّد المزوّد النشر/);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/commercial/history');
  assert.equal(calls[0].options.method, 'GET');
  assert.equal(calls[0].options.cache, 'no-store');
  assert.equal(calls[0].options.body, undefined);
});

test('manual refresh clears revoked data, allows recovery, and updates again when scheduling changes', async () => {
  const { calls, change } = mount(
    [reply([entry]), { ok: false, status: 403 }, reply([]), reply([entry])],
    true
  );
  await screen.findByTestId('history-list');
  const refresh = screen.getByTestId('history-refresh');
  fireEvent.click(refresh);
  await screen.findByTestId('history-error');
  assert.doesNotMatch(document.body.textContent, /Sunrise/);
  fireEvent.click(refresh);
  assert.match(
    (await screen.findByTestId('history-empty')).textContent,
    /لا توجد/
  );
  change('A', true, 1);
  await screen.findByTestId('history-item');
  assert.equal(calls.length, 4);
  assert.ok(calls.every((c) => c.options.method === 'GET'));
});

test('a late response from a previous organization cannot replace the current list', async () => {
  let resolveOld;
  const pending = new Promise((resolve) => {
    resolveOld = resolve;
  });
  const { calls, change } = mount([
    pending,
    reply([{ ...entry, brand: 'New brand' }], 'B'),
  ]);
  assert.ok(screen.getByTestId('history-refresh').disabled);
  change('B');
  assert.ok(calls[0].options.signal.aborted);
  await screen.findByTestId('history-list');
  await act(async () => resolveOld(reply([entry])));
  assert.match(document.body.textContent, /New brand/);
  assert.doesNotMatch(document.body.textContent, /Sunrise/);
  assert.equal(calls.length, 2);
});

test('a mismatch, inconsistent receipt, invalid date or unavailable API fails closed without leaking response data', async () => {
  const invalid = [
    reply([entry], 'B'),
    reply([{ ...entry, status: 'confirmed' }]),
    reply([
      { ...entry, status: 'sending', confirmedAt: '2031-04-09T11:00:00.000Z' },
    ]),
    reply([{ ...entry, status: 'unknown' }]),
    reply([{ ...entry, attemptedAt: 'yesterday' }]),
    reply([
      { ...entry, status: 'confirmed', confirmedAt: '2031-02-30T01:00:00Z' },
    ]),
    reply([{ ...entry, status: 'confirmed', confirmedAt: 'invalid' }]),
    reply([{ ...entry, publishDate: '2031-04-09T17:30:00' }]),
    reply([entry, null]),
    new Error('private token'),
  ];
  const { calls } = mount(invalid);
  for (let index = 0; index < invalid.length; index++) {
    if (index > 0) fireEvent.click(screen.getByTestId('history-refresh'));
    await screen.findByTestId('history-error');
    assert.equal(screen.queryByTestId('history-list'), null);
    assert.doesNotMatch(
      document.body.textContent,
      /Sunrise|private token|Confirmed by provider/
    );
  }
  assert.equal(calls.length, invalid.length);
});

test('review decisions preserve separate revisions and exclude unrecognized fields',async()=>{
  const common={post:'draft-post',channel:'Destination',brand:'Studio',at:'2030-01-01T10:00:00Z',secret:'hidden'};
  const reviews=[
    {...common,revision:'2029-12-14T11:00:00Z',decision:true},
    {...common,revision:'2029-12-14T09:00:00Z',decision:false},
  ];
  mount([{ok:true,json:async()=>({orgId:'A',items:[],reviews})}]);
  fireEvent.click(await screen.findByTestId('review-timeline'));
  assert.equal(screen.getAllByTestId('review-record').length,2);
  assert.ok(screen.getByText('Approved'));
  assert.ok(screen.getByText('Returned'));
  assert.equal(screen.queryByText('hidden'),null);
});
