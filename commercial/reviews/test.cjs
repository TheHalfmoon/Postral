// node --test commercial/reviews/test.cjs
// Mount the actual review component with synthetic data and no network.
const { test, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { compileFunction } = require('node:vm');
const { JSDOM } = require('jsdom');
const ts = require('typescript');
const React = require('react');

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
afterEach(cleanup);
after(() => window.close());

const filename = resolve(
  __dirname,
  '../../apps/frontend/src/components/commercial/reviews.tsx'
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
const reviewURL = '/commercial/reviews';
const draft = {
  id: 'post-A',
  revision: 'rev:001/opaque+Z',
  spaceId: '32c83a16-56fb-4e51-8865-7aac33c54950',
  space: 'Agency',
  brandId: 'afeab351-247d-4b8d-97c5-a96d4fa2d963',
  brand: 'North',
  channelId: 'acct-A',
  channel: 'Morning',
  provider: 'sample',
  content: '  A caption for review.\n<b>نص تجريبي</b>  ',
  publishDate: '2030-06-01T10:15:45.123Z',
  decision: null,
};
const second = {
  ...draft,
  id: 'post-B',
  revision: 'r-2',
  channelId: 'acct-B',
  channel: 'Evening',
  content: 'Second text',
};
const response = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});
const list = (items = [draft], orgId = 'org-A') =>
  response(200, { orgId, items });
const decided = (decision) => response(201, { decision });
const button = (name) => screen.getByRole('button', { name });
const pick = (index) =>
  fireEvent.change(screen.getByRole('combobox'), {
    target: { value: String(index) },
  });
const actOn = (name) => fireEvent.click(button(name));
const pending = () => {
  let finish;
  const promise = new Promise((resolve) => {
    finish = resolve;
  });
  return { promise, finish };
};
function mount(steps, ar = false) {
  const calls = [];
  const request = async (url, options) => {
    const entry = steps[calls.length];
    calls.push({ url, options });
    if (!entry || ![reviewURL, '/commercial/edits'].includes(url))
      throw Error('Unexpected request');
    if (entry instanceof Error) throw entry;
    return entry;
  };
  const exports = {};
  compileFunction(compiled.outputText, ['exports', 'require'], { filename })(
    exports,
    (name) => {
      if (name === '@postral/helpers/utils/custom.fetch')
        return { useFetch: () => request };
      if (name === './reviews.module.css') return {};
      assert.ok(['react', 'react/jsx-runtime'].includes(name));
      return require(name);
    }
  );
  const element = (orgId, arabic) =>
    React.createElement(exports.DraftReviews, { orgId, ar: arabic });
  const root = render(element('org-A', ar));
  return {
    calls,
    change: (orgId, arabic = false) => root.rerender(element(orgId, arabic)),
  };
}
function assertReview(call, row, approve) {
  assert.equal(call.url, reviewURL);
  assert.equal(call.options.method, 'POST');
  assert.equal(call.options.cache, 'no-store');
  assert.deepEqual(call.options.headers, {
    'x-postral-action': 'review',
    'Content-Type': 'application/json',
  });
  assert.deepEqual(JSON.parse(call.options.body), {
    expectedOrg: 'org-A',
    postId: row.id,
    spaceId: row.spaceId,
    brandId: row.brandId,
    channelId: row.channelId,
    revision: row.revision,
    approve,
  });
}

test('full text, workspace, brand, provider, destination and UTC timestamp are visible before an explicit decision', async () => {
  const hold = pending();
  const { calls } = mount([list(), hold.promise]);
  await screen.findByRole('combobox');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, reviewURL);
  assert.equal(calls[0].options.cache, 'no-store');
  assert.equal(calls[0].options.body, undefined);
  assert.equal(document.querySelector('[dir=auto]').textContent, draft.content);
  assert.equal(document.querySelector('b'), null);
  for (const value of [draft.space, draft.brand, draft.channel, draft.provider])
    assert.ok(screen.getByText(value, { selector: 'bdi' }));
  const time = document.querySelector('time');
  assert.equal(time.dateTime, draft.publishDate);
  assert.equal(time.textContent, '2030-06-01 10:15:45.123 UTC');
  actOn('Approve this version');
  actOn('Cancel');
  assert.equal(calls.length, 1);
  actOn('Approve this version');
  actOn('Confirm approval');
  assert.equal(button('Refresh drafts').disabled, true);
  assert.equal(screen.getByRole('combobox').disabled, true);
  assert.equal(
    screen.queryByRole('button', { name: 'Confirm approval' }),
    null
  );
  assert.equal(calls.length, 2);
  assertReview(calls[1], draft, true);
  await act(async () => hold.finish(decided(true)));
  assert.equal(screen.getByRole('status').textContent, 'Approved');
  assert.equal(screen.getAllByRole('button').length, 1);
  assert.equal(calls.length, 2);
  assert.equal(window.localStorage.length + window.sessionStorage.length, 0);
});

test('switching the selected draft cancels intent and Arabic return uses the exact second revision', async () => {
  const { calls, change } = mount([list([draft, second]), decided(false)]);
  await screen.findByRole('combobox');
  actOn('Approve this version');
  pick(1);
  assert.equal(
    screen.queryByRole('button', { name: 'Confirm approval' }),
    null
  );
  assert.equal(
    document.querySelector('[dir=auto]').textContent,
    second.content
  );
  change('org-A', true);
  assert.equal(document.querySelector('section').dir, 'rtl');
  assert.equal(document.querySelector('section').lang, 'ar');
  actOn('إعادة للتعديل');
  assert.equal(calls.length, 1);
  actOn('تأكيد الإعادة');
  await screen.findByText('أُعيدت للتعديل', { selector: 'strong' });
  assert.equal(calls.length, 2);
  assertReview(calls[1], second, false);
  pick(0);
  assert.equal(document.querySelector('[dir=auto]').textContent, draft.content);
  assert.ok(button('الموافقة على هذه النسخة'));
});

test('409 clears stale text, refresh never submits, and the new revision needs fresh confirmation', async () => {
  const newer = {
    ...draft,
    revision: 'opaque_new',
    content: 'Revised content',
    channelId: 'changed',
  };
  const { calls } = mount([
    list(),
    response(409, {}),
    list([newer]),
    decided(true),
  ]);
  await screen.findByRole('combobox');
  actOn('Approve this version');
  actOn('Confirm approval');
  assert.match((await screen.findByRole('alert')).textContent, /changed/);
  assert.equal(document.querySelector('[dir=auto]'), null);
  assert.equal(calls.length, 2);
  actOn('Refresh drafts');
  await screen.findByText(newer.content);
  assert.equal(calls.length, 3);
  assert.equal(calls[2].options.method, undefined);
  assert.equal(
    screen.queryByRole('button', { name: 'Confirm approval' }),
    null
  );
  actOn('Approve this version');
  actOn('Confirm approval');
  await screen.findByText('Approved', { selector: 'strong' });
  assertReview(calls[3], newer, true);
});

test('wrong organization, invalid snapshot and ambiguous IDs fail closed without revealing draft text', async () => {
  for (const invalid of [
    list([draft], 'org-B'),
    list([{ ...draft, revision: '' }]),
    list([draft, draft]),
    list([{ ...draft, publishDate: 'unknown' }]),
    list([{ ...draft, decision: undefined }]),
    response(403, { message: draft.content }),
    new Error('Private error'),
  ]) {
    const { calls } = mount([invalid]);
    await screen.findByRole('alert');
    assert.equal(screen.queryByRole('combobox'), null);
    assert.doesNotMatch(document.body.textContent, /A caption|Private error/);
    assert.equal(calls.length, 1);
    cleanup();
  }
});

test('late response after an organization switch cannot replace the new empty list', async () => {
  const hold = pending();
  const { calls, change } = mount([hold.promise, list([], 'org-B')]);
  change('org-B');
  assert.equal(calls[0].options.signal.aborted, true);
  await screen.findByText('No text drafts available for review.');
  await act(async () => hold.finish(list()));
  assert.equal(screen.queryByRole('combobox'), null);
  assert.equal(calls.length, 2);
});

test('permission loss, uncertain results and mismatched acknowledgments require manual refresh', async () => {
  for (const failure of [
    response(403, {}),
    new Error('Service unavailable'),
    decided(false),
    response(200, { decision: true }),
  ]) {
    const { calls } = mount([list(), failure]);
    await screen.findByRole('combobox');
    actOn('Approve this version');
    actOn('Confirm approval');
    await screen.findByRole('alert');
    assert.equal(screen.queryByRole('combobox'), null);
    assert.equal(screen.getAllByRole('button').length, 1);
    assert.equal(calls.length, 2);
    cleanup();
  }
});

test('past decisions are read-only and an in-flight decision cannot update the next organization', async () => {
  const hold = pending();
  const { calls, change } = mount([
    list([{ ...draft, decision: false }, second]),
    hold.promise,
    list([{ ...draft, decision: true }], 'org-B'),
  ]);
  await screen.findByText('Returned for edits', { selector: 'strong' });
  assert.equal(screen.getAllByRole('button').length, 1);
  pick(1);
  actOn('Return for edits');
  actOn('Confirm return');
  change('org-B');
  assert.equal(calls[1].options.signal.aborted, true);
  await screen.findByText('Approved', { selector: 'strong' });
  await act(async () => hold.finish(decided(false)));
  assert.equal(screen.getByRole('status').textContent, 'Approved');
  assert.equal(calls.length, 3);
});

const editable = {
  ...draft,
  content: 'Original text',
  group: 'ff01a488-c99d-4d01-a2b8-b871a168cf27',
  revision: '2030-01-01T00:00:00.000Z',
  decision: true,
};
const edited = {
  ...editable,
  content: 'Revised text\nنصّ معدّل',
  revision: '2030-01-01T00:00:00.001Z',
  decision: null,
};
const editReply = (row = edited) =>
  response(201, { id: row.id, group: row.group, revision: row.revision });
const editClick = (action) =>
  fireEvent.click(screen.getByTestId('review-edit' + action));
const typeText = (value) =>
  fireEvent.change(screen.getByTestId('review-edit-text'), {
    target: { value },
  });
async function beginEdit() {
  await screen.findByTestId('review-edit');
  editClick('');
  typeText(edited.content);
}

test('editable plain text needs an owner group and exact version, and cancellation preserves the original decision', async () => {
  const { calls } = mount([
    list([
      { ...editable, group: undefined },
      { ...editable, id: 'b', group: 'not-a-uuid' },
      { ...editable, id: 'c', revision: 'not-a-date' },
      { ...editable, id: 'd', content: '<b>caption</b>' },
      { ...editable, id: 'e' },
    ]),
  ]);
  await screen.findByRole('combobox');
  for (let i = 0; i < 4; i++) {
    pick(i);
    assert.equal(screen.queryByTestId('review-edit'), null);
  }
  pick(4);
  editClick('');
  assert.equal(screen.getByTestId('review-edit-text').value, editable.content);
  assert.equal(screen.getByTestId('review-edit-save').disabled, true);
  assert.equal(screen.getByRole('combobox').disabled, true);
  assert.equal(button('Refresh drafts').disabled, true);
  for (const text of [
    '  ',
    ' ' + editable.content + ' ',
    '<p>new</p>',
    'hello\0',
    'x'.repeat(2001),
  ]) {
    typeText(text);
    assert.equal(screen.getByTestId('review-edit-save').disabled, true);
  }
  typeText(edited.content);
  editClick('-cancel');
  assert.equal(screen.getByRole('status').textContent, 'Approved');
  assert.equal(
    document.querySelector('[dir=auto]').textContent,
    editable.content
  );
  assert.equal(calls.length, 1);
});

test('explicit Arabic edit clears approval only after scoped readback, then requires a fresh approval', async () => {
  const hold = pending();
  const { calls } = mount(
    [list([editable]), hold.promise, list([second, edited]), decided(true)],
    true
  );
  await beginEdit();
  assert.ok(button('حفظ التعديلات'));
  typeText('  ' + edited.content + '  ');
  editClick('-save');
  fireEvent.submit(screen.getByTestId('review-edit-text').form);
  assert.equal(calls.length, 2);
  assert.equal(screen.getByTestId('review-edit-save').disabled, true);
  assert.equal(calls[1].url, '/commercial/edits');
  assert.equal(calls[1].options.method, 'POST');
  assert.equal(calls[1].options.cache, 'no-store');
  assert.deepEqual(calls[1].options.headers, {
    'x-postral-action': 'edit',
    'Content-Type': 'application/json',
  });
  assert.deepEqual(JSON.parse(calls[1].options.body), {
    expectedOrg: 'org-A',
    postId: editable.id,
    channelId: editable.channelId,
    spaceId: editable.spaceId,
    brandId: editable.brandId,
    group: editable.group,
    revision: editable.revision,
    content: edited.content,
  });
  await act(async () => hold.finish(editReply()));
  assert.equal(calls[2].url, reviewURL);
  assert.equal(calls[2].options.method, undefined);
  assert.equal(screen.getByRole('combobox').value, '1');
  assert.ok(screen.getByTestId('review-edit-saved'));
  assert.equal(
    document.querySelector('[dir=auto]').textContent,
    edited.content
  );
  assert.equal(
    document.querySelector('strong').textContent,
    'بانتظار المراجعة'
  );
  assert.equal(screen.queryByTestId('review-schedule'), null);
  actOn('الموافقة على هذه النسخة');
  actOn('تأكيد الموافقة');
  await screen.findByText('تمت الموافقة', { selector: 'strong' });
  assertReview(calls[3], edited, true);
});

test('edit conflicts and access loss reload once, discard the editor and never repeat the mutation', async () => {
  for (const code of [409, 403]) {
    const { calls } = mount([
      list([editable]),
      response(code, {}),
      code === 409 ? list([edited]) : response(403, {}),
    ]);
    await beginEdit();
    editClick('-save');
    await screen.findByTestId('review-edit-error');
    assert.equal(calls.length, 3);
    assert.equal(calls[2].url, reviewURL);
    assert.equal(calls[2].options.method, undefined);
    assert.equal(screen.queryByTestId('review-edit-text'), null);
    assert.equal(screen.queryByTestId('review-edit-saved'), null);
    assert.equal(
      document.querySelector('[dir=auto]')?.textContent,
      code === 409 ? edited.content : undefined
    );
    cleanup();
  }
});

test('a conflict keeps both texts separate until deliberate editing against a newer version', async () => {
  const remote = { ...edited, content: 'تعديل الزميل' };
  const merged = { ...edited, revision: '2030-01-01T00:00:00.002Z', content: 'Reviewed · تمت المراجعة' };
  const { calls } = mount([
    list([editable]), response(409, {}), list([second, remote]),
    editReply(merged), list([merged]),
  ], true);
  await beginEdit();
  editClick('-save');
  await screen.findByTestId('review-restore');
  assert.equal(screen.getByTestId('review-latest').textContent,remote.content);
  assert.equal(screen.getByTestId('review-unsaved').textContent,edited.content);
  assert.equal(screen.getByRole('combobox').disabled,true);
  assert.equal(screen.queryByTestId('review-approve'),null);
  actOn('متابعة تعديل نصي');
  assert.equal(screen.getByTestId('review-edit-text').value,edited.content);
  assert.equal(screen.getByTestId('review-latest').textContent,remote.content);
  editClick('-cancel');
  actOn('متابعة تعديل نصي');
  typeText(merged.content);
  assert.equal(calls.length,3);
  editClick('-save');
  await screen.findByTestId('review-edit-saved');
  assert.equal(JSON.parse(calls[3].options.body).revision,remote.revision);
  assert.equal(JSON.parse(calls[3].options.body).content,merged.content);
  assert.equal(screen.queryByTestId('review-unsaved'),null);
  assert.equal(screen.getByRole('combobox').disabled,false);
  assert.ok(screen.getByTestId('review-approve'));
});

test('an explicit discard or a workspace change clears the local conflict without retrying', async () => {
  for(const discard of [true,false]) {
    const remote = {...edited,content:'Peer caption'};
    const {calls,change}=mount([list([editable]),response(409,{}),list([remote]),list([], 'org-B')]);
    await beginEdit();
    editClick('-save');
    await screen.findByTestId('review-restore');
    if(discard) {
      actOn('Discard my text');
      assert.ok(screen.getByTestId('review-approve'));
    } else {
      change('org-B');
      await screen.findByText('No text drafts available for review.');
    }
    assert.equal(screen.queryByTestId('review-unsaved'),null);
    assert.equal(screen.queryByTestId('review-restore'),null);
    assert.equal(calls.filter(c=>c.options.method==='POST').length,1);
    cleanup();
  }
});

test('conflict recovery requires a later revision with unchanged destination, group, time and authorization', async () => {
  for(const [code,overrides] of [
    [403,{}], [409,{group:second.id}], [409,{channelId:'missing'}],
    [409,{revision:editable.revision}], [409,{publishDate:'2031-01-01T00:00:00Z'}],
    [409,{campaignId:editable.group,campaignIndex:1}],
  ]) {
    const remote = {...edited,content:'Peer caption',...overrides};
    const {calls}=mount([list([editable]),response(code,{}),list([remote])]);
    await beginEdit();
    editClick('-save');
    await screen.findByTestId('review-edit-error');
    assert.equal(screen.queryByTestId('review-restore'),null);
    assert.equal(screen.queryByTestId('review-unsaved'),null);
    assert.equal(calls.length,3);
    cleanup();
  }
});

test('mismatched receipt, revision, approval or owner readback cannot present an edit as saved', async () => {
  for (const result of [
    [editReply({ ...edited, id: 'another' })],
    [editReply({ ...edited, group: 'another' })],
    [editReply(editable)],
    [editReply(), list([second])],
    [editReply(), list([edited], 'org-B')],
    [editReply(), list([{ ...edited, decision: true }])],
    [editReply(), list([{ ...edited, content: 'different' }])],
    [editReply(), list([{ ...edited, channelId: 'different' }])],
    [editReply(), list([{ ...edited, publishDate: '2030-12-31T00:00:00Z' }])],
    [new Error('private error')],
  ]) {
    const { calls } = mount([list([editable]), ...result]);
    await beginEdit();
    editClick('-save');
    await screen.findByTestId('review-edit-error');
    assert.equal(screen.queryByTestId('review-edit-saved'), null);
    assert.equal(screen.queryByRole('combobox'), null);
    assert.equal(
      calls.filter((call) => call.options.method === 'POST').length,
      1
    );
    assert.doesNotMatch(
      document.body.textContent,
      /private error|Original text/
    );
    cleanup();
  }
});

test('changing organizations while saving aborts the edit and ignores its late reply', async () => {
  const hold = pending();
  const { calls, change } = mount([
    list([editable]),
    hold.promise,
    list([], 'org-B'),
  ]);
  await beginEdit();
  editClick('-save');
  change('org-B');
  assert.equal(calls[1].options.signal.aborted, true);
  await screen.findByText('No text drafts available for review.');
  await act(async () => hold.finish(editReply()));
  assert.equal(calls.length, 3);
  assert.equal(screen.queryByTestId('review-edit-saved'), null);
});
