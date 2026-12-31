import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { createRequire } from 'node:module';
import {
  sample,
  periodValue,
  chartSeries,
  channelReport,
  csvText,
  saveCsv,
  printReport,
} from './report.ts';

const require = createRequire(import.meta.url);
const points = (...values) =>
  values.map((total, i) => ({ total, date: '2026-12-' + (10 + i) }));
const fixtures = [
  {
    label: 'Reach',
    data: points('0', null, 8, ''),
    aggregation: 'average',
    total: '2',
  },
  {
    label: 'Engagement',
    ratio: true,
    average: true,
    data: points('0.14', '0'),
    total: '0.07',
    breakdowns: [
      {
        label: 'Audience',
        values: [
          { label: 'Readers', total: '12' },
          { label: 'Unknown', total: null },
        ],
      },
    ],
  },
  { label: 'Click rate', average: true, total: '13.5', data: [] },
  { label: 'Shares', data: [], total: '0' },
  { label: 'Views', data: [] },
];
test('zero, missing, numeric strings and invalid inputs remain distinct', () => {
  for (const value of [0, '0', ' 0 ', '0.0']) assert.equal(sample(value), 0);
  for (const value of [
    null,
    undefined,
    ' ',
    '',
    'NaN',
    NaN,
    Infinity,
    '-Infinity',
    '3%',
    false,
    [],
    {},
    '0x01',
    '8e999',
  ])
    assert.equal(sample(value), null);
  assert.equal(sample('-1.5e2'), -150);
});
test('period totals respect provider rounding and use only real observations for incomplete data', () => {
  assert.equal(periodValue(fixtures[0]), 4);
  assert.equal(
    periodValue({
      data: points('1', '2', '2'),
      aggregation: 'average',
      total: '1.67',
    }),
    1.67
  );
  assert.equal(periodValue({ data: points('0', null, 4) }), 4);
  assert.equal(periodValue({ data: points(null, ''), total: '0' }), null);
  assert.equal(periodValue({ data: points(9, 0), aggregation: 'latest' }), 0);
  assert.equal(
    periodValue({ data: points(9, null), aggregation: 'latest', total: '0' }),
    null
  );
  assert.equal(periodValue({ data: points(9, 4), average: true }), 6.5);
  assert.equal(
    periodValue({ data: points(Number.MAX_VALUE, Number.MAX_VALUE) }),
    null
  );
  assert.equal(periodValue(fixtures[3]), 0);
  assert.equal(periodValue(fixtures[4]), null);
});
test('chart gaps stay null, peak and average ignore missing points', () => {
  const chart = chartSeries(points(-6, '', -2, null));
  assert.deepEqual(
    chart.points.map((p) => p.value),
    [-6, null, -2, null]
  );
  assert.equal(chart.average, -4);
  assert.equal(chart.peak.value, -2);
  assert.equal(chartSeries(points(0, null)).average, 0);
  assert.equal(chartSeries(points(' ', null)).average, null);
  assert.equal(chartSeries(points(' ', null)).peak, undefined);
});
test('report includes the chosen channel, period, percentages, dates and breakdown counts only', () => {
  const copy = structuredClone(fixtures);
  const { rows } = channelReport('Team', 30, fixtures, 'en-US');
  assert.deepEqual(fixtures, copy);
  assert.deepEqual(rows[0], [
    'Team',
    30,
    'Reach',
    'Period',
    '',
    '',
    4,
    'Number',
    'Partial',
  ]);
  assert.deepEqual(rows[1], [
    'Team',
    30,
    'Reach',
    'Sample',
    '2026-12-10',
    '',
    0,
    'Number',
    'Reported',
  ]);
  assert.deepEqual(rows[2].slice(-3), ['', 'Number', 'Unavailable']);
  assert.deepEqual(rows[5].slice(-3), [7, '%', 'Reported']);
  assert.deepEqual(rows[6].slice(-3), [14, '%', 'Reported']);
  assert.deepEqual(rows[8].slice(3), [
    'Breakdown',
    'Audience',
    'Readers',
    12,
    'Number',
    'Reported',
  ]);
  assert.deepEqual(rows[9].slice(-3), ['', 'Number', 'Unavailable']);
  assert.deepEqual(rows[10].slice(-3), [13.5, '%', 'Reported']);
  assert.equal(rows.length, 13);
});
test('CSV round-trip syntax, empty vs zero, Arabic status labels and leading spreadsheet controls', () => {
  const csv = csvText(
    channelReport('فريق "أ",\r\nالثاني', 7, fixtures, 'ar-SA')
  );
  assert.ok(csv.startsWith('\uFEFF"القناة"'));
  assert.ok(csv.endsWith('\r\n'));
  assert.ok(csv.includes('"فريق ""أ"",\r\nالثاني"'));
  assert.ok(csv.includes(',0,"عدد","متاح"'));
  assert.ok(csv.includes(',"","عدد","غير متاح"'));
  assert.ok(csv.includes(',4,"عدد","جزئي"'));
  for (const sign of [
    '=',
    '+',
    '-',
    '@',
    '＝',
    '＋',
    '－',
    '＠',
    '  =',
    '\u200f@',
    '\uFEFF+',
    '\t',
    '\r',
    '\n',
    '\u0000=',
  ]) {
    const label = sign + 'example';
    const output = csvText(
      channelReport(label, 7, [
        {
          label,
          data: [{ date: label, total: '-3' }],
          breakdowns: [{ label, values: [{ label, total: '0' }] }],
        },
      ])
    );
    assert.equal(
      output.split('"\'' + label.replace(/\0/g, '') + '"').length - 1,
      9
    );
    assert.ok(output.includes(',-3,"Number","Reported"'));
  }
});
test('component import resolution and TSX syntax match the replay manifest', () => {
  const ts = require('typescript');
  const base = fileURLToPath(new URL('../../', import.meta.url));
  const edits = JSON.parse(
    readFileSync(
      resolve(base, 'tools/commercial-overlays/analytics.json'),
      'utf8'
    )
  );
  assert.equal(Object.keys(edits).length, 4);
  for (const [path, changes] of Object.entries(edits)) {
    const text = readFileSync(resolve(base, path), 'utf8');
    const file = ts.createSourceFile(
      path,
      text,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX
    );
    assert.equal(file.parseDiagnostics.length, 0);
    const ref = text.match(/from '([^']+commercial\/analytics\/report)'/)[1];
    assert.ok(existsSync(resolve(base, dirname(path), ref + '.ts')));
    for (const edit of changes) assert.ok(text.includes(edit.new), path);
  }
});
test('download creates a local CSV blob, clicks once and releases its object URL', async (t) => {
  const { JSDOM } = require('jsdom');
  const { window } = new JSDOM('');
  globalThis.document = window.document;
  t.after(() => {
    window.close();
    delete globalThis.document;
  });
  const report = channelReport('Team', 7, fixtures);
  let blob,
    clicked = 0,
    released;
  t.mock.method(URL, 'createObjectURL', (b) => {
    blob = b;
    return 'blob:local';
  });
  t.mock.method(URL, 'revokeObjectURL', (url) => {
    released = url;
  });
  t.mock.method(globalThis, 'setTimeout', (callback) => {
    callback();
  });
  t.mock.method(window.HTMLAnchorElement.prototype, 'click', function () {
    assert.equal(this.getAttribute('href'), 'blob:local');
    assert.match(this.download, /^postral-analytics-\d{4}-\d\d-\d\d\.csv$/);
    clicked++;
  });
  saveCsv(report);
  assert.equal(clicked, 1);
  assert.equal(released, 'blob:local');
  assert.equal(blob.type, 'text/csv;charset=utf-8');
  assert.deepEqual(
    Buffer.from(await blob.arrayBuffer()),
    Buffer.from(csvText(report), 'utf8')
  );
  assert.equal(document.querySelector('a'), null);
});
test('print document is RTL, uses real text nodes, handles blocked window and supports reprinting', (t) => {
  const { JSDOM } = require('jsdom');
  const { window: popup } = new JSDOM('');
  const report = channelReport('<b>Sample</b>', 7, fixtures, 'ar');
  globalThis.window = { open: () => null };
  t.after(() => {
    popup.close();
    delete globalThis.window;
  });
  assert.equal(printReport(report), false);
  window.open = () => popup;
  let prints = 0;
  popup.print = () => {
    prints++;
  };
  assert.equal(printReport(report), true);
  const doc = popup.document;
  assert.equal(doc.documentElement.dir, 'rtl');
  assert.equal(doc.documentElement.lang, 'ar');
  assert.equal(doc.querySelector('b'), null);
  assert.equal(doc.querySelector('td').textContent, '<b>Sample</b>');
  assert.equal(doc.querySelectorAll('tbody tr').length, report.rows.length);
  assert.equal(doc.querySelectorAll('th').length, 9);
  assert.equal(doc.querySelectorAll('tbody tr')[1].cells[6].textContent, '0');
  assert.equal(doc.querySelectorAll('tbody tr')[2].cells[6].textContent, '—');
  doc.querySelector('button').click();
  assert.equal(prints, 2);
});

// Exercise the retained aggregation methods without loading Nest or Redis.
test('service totals preserve missing values, measured zeros and exact comparison dates', () => {
  const ts = require('typescript');
  const path = 'libraries/nestjs-libraries/src/database/prisma/integrations/integration.service.ts';
  const file = ts.createSourceFile(path, readFileSync(resolve(path), 'utf8'), ts.ScriptTarget.Latest, true);
  const service = file.statements.find(item => ts.isClassDeclaration(item) && item.name.text === 'IntegrationService');
  const methods = service.members.filter(m => ['withPeriodTotals', 'periodTotal'].includes(m.name?.getText()));
  assert.equal(methods.length, 2);
  const {outputText} = ts.transpileModule('class Totals {\n'+methods.map(m => m.getText()).join('\n')+'\n}', {
    compilerOptions: {target:ts.ScriptTarget.ES2022},
  });
  const dayjs = require('dayjs');
  const api = new Function('dayjs', outputText+';return new Totals()')(date => dayjs(date ?? '2026-01-05'));
  const metric = (values,extra={}) => ({label:'Views',data:points(...values),...extra});
  const [daily,average,zero,absent,latest,overflow] = api.withPeriodTotals([
    metric(['0','4']),metric(['4',null,' ',false],{aggregation:'average'}),
    metric([0]),metric([null,undefined,'','0x10']),metric([4,''],{aggregation:'latest'}),
    metric([1e308,1e308]),
  ], [metric([5,6,999])], 7);
  assert.equal(daily.total,'4');
  assert.deepEqual(daily.previous,{total:'11',from:'2026-12-10',to:'2026-12-11'});
  assert.equal(average.total,'4');
  assert.equal(zero.total,'0');
  for (const m of [absent,latest,overflow]) assert.equal(m.total,undefined);
  const [aggregate]=api.withPeriodTotals([metric([1])],[metric([0],{notDaily:true})],7);
  assert.deepEqual(aggregate.previous,{total:'0',from:'2025-12-23',to:'2025-12-29'});
});
