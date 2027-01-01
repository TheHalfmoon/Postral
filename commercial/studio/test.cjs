// Run with node --test commercial/studio/test.cjs after installing workspace dependencies.
// The real client component runs in memory. There is no network or model dependency.
const { test, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { compileFunction } = require('node:vm');
const { JSDOM } = require('jsdom');
const ts = require('typescript');
const React = require('react');

const dom = new JSDOM('<!doctype html><html lang="en"><body></body></html>', {
  url: 'https://postral.example/studio',
});
const win = dom.window;
// Testing Library's screen binds to the document at import time.
Object.assign(globalThis, {
  window: win,
  document: win.document,
  HTMLElement: win.HTMLElement,
  Node: win.Node,
});
const {
  render,
  fireEvent,
  screen,
  waitFor,
  cleanup,
} = require('@testing-library/react');
afterEach(cleanup);
after(() => win.close());

function loadComponent(relativePath, overrides, globals = {}) {
  const fileName = path.resolve(
    __dirname,
    '../../apps/frontend/src',
    relativePath
  );
  const js = ts.transpileModule(fs.readFileSync(fileName, 'utf8'), {
    fileName,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
      jsx: ts.JsxEmit.ReactJSX,
    },
    reportDiagnostics: true,
  });
  assert.equal(js.diagnostics.length, 0);
  const exports = {};
  const load = (name) => {
    if (Object.hasOwn(overrides, name)) return overrides[name];
    assert.ok(
      ['react', 'react/jsx-runtime'].includes(name),
      'Unexpected import ' + name
    );
    return require(name);
  };
  compileFunction(
    js.outputText,
    ['exports', 'require', ...Object.keys(globals)],
    { filename: fileName }
  )(exports, load, ...Object.values(globals));
  return exports;
}

const owner = { id: 'owner-space', role: 'owner', name: 'Studio' };
const reader = { id: 'read-only', role: 'reader', name: 'Hidden' };

function mount({
  role = 'SUPERADMIN',
  spaces = [owner, reader],
  available = true,
  reply = () => ({
    ok: true,
    json: async () => ({ draft: '<b>Review</b>', remaining: 0 }),
  }),
  clipboard,
  targets,
} = {}) {
  const posts = [];
  const reads = [];
  const request = async (url, options) => {
    if (options.method === 'POST') {
      posts.push({ url, options });
      return reply(posts.length);
    }
    reads.push(url);
    if (url === '/commercial/targets' && targets) {
      assert.equal(options.cache, 'no-store');
      return { ok: true, json: async () => targets(options) };
    }
    if (url === '/commercial/overview') {
      return { ok: true, json: async () => ({ role, spaces, orgId: 'org1' }) };
    }
    if (url === '/commercial/studio') {
      return {
        ok: true,
        json: async () => ({
          available,
          model: available ? 'local-model' : null,
        }),
      };
    }
    throw Error('Unexpected route');
  };
  const { WritingStudio } = loadComponent(
    'components/commercial/studio.tsx',
    {
      '@postral/helpers/utils/custom.fetch': { useFetch: () => request },
      './studio.module.css': {},
    },
    { navigator: { clipboard } }
  );
  render(React.createElement(WritingStudio));
  return { posts, reads };
}

const change = (field, value) => fireEvent.change(field, { target: { value } });
const button = (name) => screen.getByRole('button', { name });

test('the preview gate rejects a disabled server and renders the studio when enabled', () => {
  function WritingStudio() {
    return null;
  }
  const env = {};
  const page = loadComponent(
    'app/(app)/(site)/studio/page.tsx',
    {
      'next/navigation': {
        notFound() {
          throw Error('not found');
        },
      },
      '@postral/frontend/components/commercial/studio': { WritingStudio },
    },
    { process: { env } }
  );
  assert.throws(() => page.default(), /not found/);
  env.POSTRAL_CLOUD_PREVIEW = '1';
  assert.equal(page.default().type, WritingStudio);
});

test('organization and workspace ownership are both required', async () => {
  for (const config of [
    { role: 'USER' },
    { spaces: [reader] },
    { spaces: [] },
  ]) {
    const { posts, reads } = mount(config);
    await screen.findByText('Owner access required');
    assert.equal(document.querySelector('form'), null);
    assert.deepEqual(reads, ['/commercial/overview']);
    assert.deepEqual(posts, []);
    cleanup();
  }
});

test('edits and failures require fresh consent, and each send has a unique request ID', async () => {
  const { posts, reads } = mount({
    reply: (attempt) =>
      attempt === 1
        ? { ok: false, status: 503 }
        : {
            ok: true,
            json: async () => ({ draft: '<b>Review</b>', remaining: 0 }),
          },
  });
  const brief = await screen.findByLabelText(/Source text/);
  assert.deepEqual(reads, ['/commercial/overview', '/commercial/studio']);
  assert.equal(screen.queryByText(reader.name), null);
  assert.equal(screen.getByLabelText('Workspace').value, owner.id);
  assert.equal(screen.getByLabelText('Task').options.length, 14);
  const check = screen.getByRole('checkbox');
  const send = button('Generate draft');
  assert.equal(send.disabled, true);
  change(brief, '   ');
  assert.equal(check.disabled, true);
  change(brief, 'Hello');
  fireEvent.click(check);
  assert.equal(send.disabled, false);
  change(screen.getByLabelText(/Brand voice/), 'Direct');
  assert.equal(check.checked, false);
  change(screen.getByLabelText('Task'), 'thread');
  change(screen.getByLabelText('Output language'), 'ar');
  assert.equal(posts.length, 0);
  fireEvent.click(check);
  fireEvent.click(send);
  await screen.findByRole('alert');
  assert.equal(check.checked, false);
  assert.equal(send.disabled, true);
  assert.equal(posts.length, 1);
  const { url, options } = posts[0];
  assert.equal(url, '/commercial/studio');
  assert.equal(options.headers['x-postral-action'], 'draft');
  assert.equal(options.headers['Content-Type'], 'application/json');
  assert.equal(options.cache, 'no-store');
  const body = JSON.parse(options.body);
  assert.match(
    body.requestId,
    /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
  );
  assert.deepEqual(
    { ...body, requestId: 'x' },
    {
      expectedOrg: 'org1',
      spaceId: owner.id,
      requestId: 'x',
      task: 'thread',
      language: 'ar',
      text: 'Hello',
      voice: 'Direct',
      platform: '',
      consent: true,
    }
  );
  fireEvent.click(check);
  fireEvent.click(send);
  const draft = screen.getByLabelText('Editable draft');
  await waitFor(() => assert.equal(draft.value, '<b>Review</b>'));
  assert.equal(posts.length, 2);
  assert.notEqual(JSON.parse(posts[1].options.body).requestId, body.requestId);
  assert.equal(check.checked, false);
  assert.equal(check.disabled, true);
  assert.equal(document.querySelector('b'), null);
  assert.match(screen.getByText(/Attempts remaining/).textContent, /0/);
});

test('manual copy fallback and language switch preserve edits in this tab', async () => {
  const { posts } = mount();
  const draft = await screen.findByLabelText('Editable draft');
  change(draft, 'Keep this');
  assert.equal(screen.getByLabelText('Workspace').disabled, true);
  fireEvent.click(button('Copy draft'));
  await screen.findByText(/Copy the selected text/);
  assert.equal(draft.selectionEnd - draft.selectionStart, draft.value.length);
  const link = screen.getByRole('link');
  assert.equal(link.getAttribute('href'), '/launches');
  assert.equal(link.getAttribute('target'), '_blank');
  assert.match(link.rel, /noopener/);
  fireEvent.click(button('العربية'));
  assert.equal(screen.getByRole('main').dir, 'rtl');
  assert.equal(screen.getByLabelText('مسودة قابلة للتحرير').value, 'Keep this');
  assert.equal(win.localStorage.length + win.sessionStorage.length, 0);
  assert.equal(posts.length, 0);
});

test('disabled model still permits a manual draft and explicit clipboard action', async () => {
  const copied = [];
  const { posts } = mount({
    available: false,
    clipboard: { writeText: async (value) => copied.push(value) },
  });
  await screen.findByText(/AI is off/);
  assert.equal(screen.getByRole('checkbox').disabled, true);
  assert.equal(button('Generate draft').disabled, true);
  const draft = screen.getByLabelText('Editable draft');
  assert.equal(draft.readOnly, false);
  change(draft, 'مسودة تجريبية');
  assert.deepEqual(copied, []);
  fireEvent.click(button('Copy draft'));
  await screen.findByText('Draft copied.');
  assert.deepEqual(copied, ['مسودة تجريبية']);
  assert.equal(posts.length, 0);
});

const field = (name) => screen.getByTestId('studio-' + name);
const click = (name) => fireEvent.click(field(name));
const channel = {
  spaceId: owner.id,
  brandId: 'brand',
  brand: 'First',
  channelId: 'one',
  channel: 'Selected',
  provider: 'Mastodon',
};
const targets = () => ({
  orgId: 'org1',
  items: [
    channel,
    { ...channel, spaceId: 'other', channelId: 'two', brand: 'Private' },
  ],
});
const generated = {
  ok: true,
  json: async () => ({ draft: 'Generated', remaining: 1 }),
};
const success = { ok: true, status: 201, json: async () => ({ id: 'saved' }) };

async function prepare(config = {}) {
  const log = mount({ targets, reply: () => generated, ...config });
  const space = await screen.findByTestId('studio-space');
  if (!space.value) change(space, owner.id);
  change(field('brief'), 'Private idea');
  click('consent');
  click('generate');
  await screen.findByTestId('studio-prepare');
  assert.deepEqual(log.reads, ['/commercial/overview', '/commercial/studio']);
  assert.equal(log.posts.length, 1);
  click('prepare');
  return log;
}

async function review() {
  change(await screen.findByTestId('studio-channel'), 'one');
  change(field('date'), '2099-01-01T10:00');
  click('review');
}

test('save only the reviewed edit to one selected owner channel, once, using the model attempt ID', async () => {
  const { posts } = await prepare({
    spaces: [owner, reader],
    reply: (n) => (n === 1 ? generated : success),
  });
  await review();
  assert.equal(field('channel').options.length, 2);
  assert.doesNotMatch(field('channel').textContent, /Private/);
  assert.equal(field('save').disabled, false);
  for (const invalid of ['  ', '<b>', 'a'.repeat(2001)]) {
    change(field('output'), invalid);
    assert.equal(field('review').checked, false);
    assert.equal(field('review').disabled, true);
  }
  change(field('output'), ' Edited ');
  click('review');
  change(field('date'), '2020-01-01T12:00');
  assert.equal(field('review').checked, false);
  assert.equal(field('review').disabled, true);
  change(field('date'), '2099-01-01T12:00');
  assert.equal(field('save').disabled, true);
  assert.equal(posts.length, 1);
  click('review');
  click('locale');
  click('save');
  click('save');
  assert.match(
    (await screen.findByTestId('studio-saved')).textContent,
    /حُفظت/
  );
  assert.equal(posts.length, 2);
  const { url, options } = posts[1];
  assert.equal(url, '/commercial/drafts');
  assert.equal(options.cache, 'no-store');
  assert.equal(options.headers['x-postral-action'], 'draft');
  assert.equal(options.headers['Content-Type'], 'application/json');
  const { requestId } = JSON.parse(posts[0].options.body);
  assert.deepEqual(JSON.parse(options.body), {
    expectedOrg: 'org1',
    spaceId: owner.id,
    brandId: 'brand',
    channelId: 'one',
    requestId,
    studioAttempt: requestId,
    content: 'Edited',
    publishDate: '2099-01-01T12:00:00.000Z',
  });
  change(field('output'), 'Second edit');
  assert.equal(screen.queryByTestId('studio-save'), null);
  assert.equal(win.sessionStorage.length + win.localStorage.length, 0);
});

test('reject stale organization, duplicate or absent channels without posting', async () => {
  for (const items of [
    { ...targets(), orgId: 'stale' },
    { orgId: 'org1', items: [channel, channel] },
    { orgId: 'org1', items: [] },
  ]) {
    const { posts } = await prepare({ targets: () => items });
    await screen.findByText(/Could not load channels|No available channels/);
    assert.equal(screen.queryByTestId('studio-channel'), null);
    assert.equal(posts.length, 1);
    cleanup();
  }
});

test('uncertain writes lock the proposal and retry byte-for-byte until confirmed', async () => {
  const { posts } = await prepare({
    reply: (n) => {
      if (n === 1) return generated;
      if (n === 2) throw Error('lost response');
      if (n === 3) return { ...success, json: async () => ({}) };
      return success;
    },
  });
  await review();
  for (let n = 2; n <= 3; n++) {
    click('save');
    await screen.findByText('Retry save');
    assert.equal(field('output').readOnly, true);
    assert.equal(field('channel').disabled, true);
    assert.equal(field('date').disabled, true);
    assert.equal(posts.length, n);
  }
  click('save');
  await screen.findByTestId('studio-saved');
  assert.equal(posts.length, 4);
  assert.equal(new Set(posts.slice(1).map((p) => p.options.body)).size, 1);
});

test('a rejected destination requires a new channel read and fresh review', async () => {
  const { posts } = await prepare({
    reply: (n) => (n === 1 ? generated : { ok: false, status: 409 }),
  });
  await review();
  click('save');
  await screen.findByRole('alert');
  assert.equal(screen.queryByTestId('studio-channel'), null);
  click('prepare');
  assert.equal((await screen.findByTestId('studio-channel')).value, '');
  assert.equal(field('review').checked, false);
  assert.equal(posts.length, 2);
});

test('regeneration drops earlier review and aborts pending channel reads', async () => {
  let signal;
  const { posts } = await prepare({
    targets: (options) => {
      signal = options.signal;
      return new Promise(() => {});
    },
  });
  click('consent');
  click('generate');
  await waitFor(() => assert.equal(signal.aborted, true));
  assert.equal(posts.length, 2);
  assert.equal(screen.queryByTestId('studio-review'), null);
});

test('erasing both fields keeps the generation scoped until explicit clear', async () => {
  const { posts } = await prepare({
    spaces: [owner, { ...owner, id: 'other', name: 'Other' }],
  });
  await review();
  change(field('brief'), '');
  change(field('output'), '');
  assert.equal(field('space').disabled, true);
  assert.equal(field('review').checked, false);
  const confirm = win.confirm;
  try {
    win.confirm = () => true;
    fireEvent.click(button('Clear all'));
  } finally {
    win.confirm = confirm;
  }
  assert.equal(field('space').disabled, false);
  change(field('space'), 'other');
  change(field('output'), 'Manual edit');
  assert.equal(screen.queryByTestId('studio-prepare'), null);
  assert.equal(screen.queryByTestId('studio-channel'), null);
  assert.equal(screen.queryByTestId('studio-save'), null);
  assert.equal(posts.length, 1);
});

test('a failed campaign regeneration preserves the edited proposal and requires fresh review', async () => {
  const { posts } = await prepare({
    reply: (n) => n === 1 ? generated : n === 2 ? {ok: false, status: 503} : success,
  });
  change(await screen.findByTestId('studio-output'), 'Reviewed first version');
  await review();
  change(field('task'), 'campaign');
  click('consent');
  click('generate');
  await screen.findByRole('alert');
  assert.equal(field('output').value, 'Reviewed first version');
  assert.equal(field('consent').checked, false);
  assert.equal(field('review').checked, false);
  assert.equal(field('save').disabled, true);
  assert.equal(posts.length, 2);
  click('review');
  click('save');
  await screen.findByTestId('studio-saved');
  const [original, failed, saved] = posts.map(p => JSON.parse(p.options.body));
  assert.equal(failed.task, 'campaign');
  assert.notEqual(failed.requestId, original.requestId);
  assert.equal(saved.studioAttempt, original.requestId);
  assert.equal(saved.content, 'Reviewed first version');
});

test('campaign approval required, ordered, scoped and frozen on ambiguous response', async () => {
  const proposals = ['Review sample', 'مقترح', 'Conclusion'];
  const { posts } = mount({
    targets,
    reply: (n) => {
      if (n === 1)
        return {
          ok: true,
          json: async () => ({
            draft: proposals.join('\n\n'),
            proposals,
            remaining: 1,
          }),
        };
      if (n === 2) throw Error('lost');
      if (n === 3)
        return {
          status: 201,
          json: async () => ({
            campaignId: JSON.parse(posts[0].options.body).requestId,
            ids: ['one', 'one', 'three'],
          }),
        };
      return {
        status: 201,
        json: async () => ({
          campaignId: JSON.parse(posts[0].options.body).requestId,
          ids: ['one', 'two', 'three'],
        }),
      };
    },
  });
  change(await screen.findByTestId('studio-task'), 'campaign');
  change(field('brief'), 'campaign brief');
  click('consent');
  click('generate');
  await screen.findByTestId('studio-campaign');
  change(field('task'), 'translate');
  click('campaign');
  click('prepare');
  change(await screen.findByTestId('studio-channel'), 'one');
  assert.equal(field('channel').options.length, 2);
  for (let i = 1; i <= 3; i++) {
    assert.equal(field('campaign-text-' + i).value, proposals[i - 1]);
    change(field('campaign-date-' + i), '2099-03-01T00:01');
  }
  assert.equal(field('review').disabled, true);
  for (let i = 2; i <= 3; i++)
    change(field('campaign-date-' + i), '2099-03-01T00:0' + i);
  click('review');
  change(field('campaign-text-3'), '  REVIEW\n  sample ');
  assert.match(field('similar-3').textContent, /draft 1$/);
  assert.equal(field('campaign-text-3').value, '  REVIEW\n  sample ');
  change(field('campaign-text-3'), proposals[2]);
  assert.equal(screen.queryByTestId('studio-similar-3'), null);
  click('review');
  change(field('campaign-text-1'), proposals[2]);
  assert.equal(field('review').checked, false);
  assert.equal(field('review').disabled, true);
  change(field('campaign-text-1'), 'Edited');
  click('review');
  click('save');
  await screen.findByText('Retry save');
  assert.equal(field('campaign').disabled, true);
  assert(field('campaign-text-1').matches(':disabled'));
  assert(field('campaign-date-2').matches(':disabled'));
  assert.equal(field('channel').disabled, true);
  click('save');
  await screen.findByText('Retry save');
  assert.equal(screen.queryByTestId('studio-campaign-saved'), null);
  click('locale');
  click('save');
  await screen.findByTestId('studio-campaign-saved');
  assert.match(field('campaign-saved').textContent, /ثلاث مسودات/);
  assert.equal(posts.length, 4);
  assert.equal(posts[2].options.body, posts[3].options.body);
  assert.equal(posts[1].url, '/commercial/campaigns');
  assert.equal(posts[1].options.headers['x-postral-action'], 'campaign');
  assert.equal(posts[1].options.body, posts[2].options.body);
  assert.equal(
    field('campaign-reviews').getAttribute('href'),
    '/billing#draft-reviews'
  );
  assert.deepEqual(JSON.parse(posts[1].options.body), {
    expectedOrg: 'org1',
    spaceId: owner.id,
    channelId: 'one',
    brandId: 'brand',
    studioAttempt: JSON.parse(posts[0].options.body).requestId,
    items: ['Edited', proposals[1], proposals[2]].map((content, i) => ({
      content,
      publishDate: '2099-03-01T00:0' + (i + 1) + ':00.000Z',
    })),
  });
});

test('campaign tools require a completed campaign and three structured proposals', async () => {
  for (const [task, proposals] of [
    ['campaign', undefined],
    ['campaign', ['a', 'b']],
    ['translate', ['a', 'b', 'c']],
  ]) {
    const { posts } = mount({
      reply: () => ({
        ok: true,
        json: async () => ({ draft: 'Freeform', proposals, remaining: 1 }),
      }),
    });
    change(await screen.findByTestId('studio-task'), task);
    change(field('brief'), 'brief');
    click('consent');
    click('generate');
    await screen.findByTestId('studio-prepare');
    change(field('task'), 'campaign');
    assert.equal(screen.queryByTestId('studio-campaign'), null);
    assert.equal(field('output').value, 'Freeform');
    assert.equal(posts.length, 1);
    cleanup();
  }
});

for (const task of ['summary', 'repurpose', 'tone', 'caption', 'accessibility', 'quality', 'altText']) {
  test(task + ' requires fresh consent, keeps edits on failure and separates advice', async () => {
    const advisory = ['accessibility', 'quality', 'altText'].includes(task);
    const { posts } = mount({
      reply: (n) => n === 1 ? { ok: false, status: 503 } : {
        ok: true, json: async () => ({ draft: 'Checked ' + task, remaining: 3 }),
      },
    });
    const space = await screen.findByTestId('studio-space');
    if (!space.value) change(space, owner.id);
    change(field('task'), task);
    change(field('brief'), 'A boat in a bay');
    change(field('output'), 'Keep my edits');
    click('consent');
    if (task === 'tone') assert.equal(field('generate').disabled, true);
    change(field('voice'), 'Calm');
    change(field('platform'), 'Threads');
    assert.equal(field('consent').checked, false);
    click('consent');
    click('generate');
    await screen.findByRole('alert');
    assert.equal(field('output').value, 'Keep my edits');
    assert.equal(field('consent').checked, false);
    click('consent');
    click('generate');
    await waitFor(() =>
      assert.equal(field(advisory ? 'advice' : 'output').value, 'Checked ' + task)
    );
    assert.equal(posts.length, 2);
    const [first, second] = posts.map(({ options }) => JSON.parse(options.body));
    assert.notEqual(first.requestId, second.requestId);
    for (const body of [first, second]) {
      assert.equal(body.task, task);
      assert.equal(body.consent, true);
      assert.equal(body.text, 'A boat in a bay');
      assert.equal(body.voice, 'Calm');
      assert.equal(body.platform, 'Threads');
      assert.ok(!JSON.stringify(body).includes('Keep my edits'));
    }
    assert.equal(screen.queryByTestId('studio-campaign'), null);
    if (advisory) {
      assert.equal(field('output').value, 'Keep my edits');
      assert.equal(field('advice').readOnly, true);
      assert.equal(screen.queryByTestId('studio-prepare'), null);
    } else {
      assert.equal(screen.queryByTestId('studio-advice'), null);
      assert.equal(field('output').readOnly, false);
    }
  });
}
