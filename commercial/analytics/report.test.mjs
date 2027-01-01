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
    '1e-900',
    '9007199254740993',
    -9007199254740992,
  ])
    assert.equal(sample(value), null);
  assert.equal(sample('-1.5e2'), -150);
  assert.equal(sample('0e-900'), 0);
  assert.equal(sample('9007199254740991'), Number.MAX_SAFE_INTEGER);
  assert.equal(periodValue({data:points(Number.MAX_SAFE_INTEGER,1)}), null);
  const unsafe = points('9007199254740993',0);
  assert.deepEqual(chartSeries(unsafe).points.map(p=>p.value),[null,0]);
  const {rows}=channelReport('test',2,[{label:'Views',data:unsafe}]);
  assert.deepEqual(rows.map(r=>[r[6],r[8]]),[[0,'Partial'],['','Unavailable'],[0,'Reported']]);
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
  assert.deepEqual(api.withPeriodTotals([
    metric(['9007199254740993']),metric([Number.MAX_SAFE_INTEGER,1]),
    metric(['1e-900']),metric([0,'9007199254740993']),metric(['0e-900']),
  ],[],7).map(m=>m.total),[undefined,undefined,undefined,'0','0']);
  assert.deepEqual(daily.previous,{total:'11',from:'2026-12-10',to:'2026-12-11'});
  assert.equal(average.total,'4');
  for (const [current, prior] of [
    [[1,2],[1,'']], [[0,2],[0,null]], [[1,2],[1]], [[1,''],[1,2]],
    [[1,2],['9007199254740993',2]],
  ]) {
    const [result]=api.withPeriodTotals([metric(current)],[metric(prior)],7);
    assert.equal(result.previous,undefined);
    assert.equal(result.total,String(current.reduce((sum,v)=>sum+Number(v),0)));
  }
  assert.equal(zero.total,'0');
  for (const m of [absent,latest,overflow]) assert.equal(m.total,undefined);
  for (const dates of [
    ['2026-12-10','2026-12-10'], ['2026-12-10','2026-12-12'],
    ['2026-12-11','2026-12-10'], ['2026-02-29','2026-03-01'],
  ]) {
    const broken={label:'Views',data:dates.map(date=>({date,total:5}))};
    assert.equal(api.withPeriodTotals([metric([1,2])],[broken],7)[0].previous,undefined);
    assert.equal(api.withPeriodTotals([broken],[metric([1,2])],7)[0].previous,undefined);
  }
  const [single]=api.withPeriodTotals([metric([1])],[metric([3,8])],7);
  assert.deepEqual(single.previous,{total:'3',from:'2026-12-10',to:'2026-12-10'});
  const [aggregate]=api.withPeriodTotals([metric([1])],[metric([0],{notDaily:true})],7);
  assert.deepEqual(aggregate.previous,{total:'0',from:'2025-12-23',to:'2025-12-29'});
});

function analyticsServices() {
  const ts = require('typescript');
  const dayjs = require('dayjs');
  const { createHash } = require('node:crypto');
  const cache = new Map();
  const reads = [];
  const ioRedis = {
    async get(key) { reads.push(key); return cache.get(key); },
    async set(key,value) { cache.set(key,value); },
  };
  class RefreshToken extends Error {}
  function service(name,methods) {
    const path='libraries/nestjs-libraries/src/database/prisma/'+name+'.service.ts';
    const file=ts.createSourceFile(path,readFileSync(resolve(path),'utf8'),ts.ScriptTarget.Latest,true);
    const selected=file.statements.filter(ts.isClassDeclaration).flatMap(cls=>
      cls.members.filter(m=>methods.includes(m.name?.getText())));
    assert.equal(selected.length,methods.length);
    const source='class Service {\n'+selected.map(m=>m.getText()).join('\n')+'\n}';
    const {outputText}=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022}});
    return new Function('ioRedis','dayjs','createHash','RefreshToken',outputText+';return new Service()')(
      ioRedis,dayjs,createHash,RefreshToken);
  }
  const channels=service('integrations/integration',['checkAnalytics','withPeriodTotals','periodTotal']);
  const posts=service('posts/posts',['checkPostAnalytics','resolveRelease']);
  return {channels,posts,reads,RefreshToken};
}

test('Google Business Profile account to bilingual exports preserves a sparse measured week',async()=>{
  const {fixture}=require('../providers/adapters.cjs');
  const {channels,reads}=analyticsServices();
  const account={organizationId:'org',id:'location',internalId:'accounts/17/locations/23',
    type:'social',providerIdentifier:'gmb',token:'fixture-only',tokenExpiration:null};
  const datedValues=[ [17,'9'],[13,'0'],[12,'3'],[16,'bad'],[14],[15,null] ].map(([day,value])=>
    ({date:{year:2030,month:4,day},value}));
  const response=values=>({body:{multiDailyMetricTimeSeries:[{dailyMetricTimeSeries:[
    {dailyMetric:'CALL_CLICKS',timeSeries:{datedValues:values}},
  ]}]}});
  const prior=Array.from({length:7},(_,i)=>({date:{year:2030,month:4,day:i+5},value:'1'}));
  const provider=fixture('gmb',[response(datedValues),response(prior)]);
  // Opt in only for this offline test. The live delay policy remains unqualified.
  provider.adapter.analyticsPreviousPeriod=true;
  channels.getIntegrationById=async()=>account;
  channels._integrationManager={getSocialIntegration:()=>provider.adapter};
  const load=()=>channels.checkAnalytics({id:'org'},account.id,'7');
  const fresh=JSON.parse(JSON.stringify(await load()));
  const cached=await load();
  assert.deepEqual(cached,fresh);
  assert.equal(reads.length,2);
  provider.done();
  assert.equal(provider.calls[1].url.searchParams.get('dailyRange.endDate.day'),'11');
  assert.equal(fresh[0].total,'12');
  assert.equal(fresh[0].previous,undefined);
  const chart=chartSeries(fresh[0].data);
  assert.deepEqual(chart.points.map(p=>p.value),[3,0,0,null,null,9,null]);
  assert.equal(chart.average,3);
  for (const language of ['en','ar']) {
    const report=channelReport('Team',7,cached,language);
    const {rows,labels}=report;
    assert.equal(rows.length,8);
    assert.equal(rows[0][6],12);
    assert.equal(rows[0][8],labels.partial);
    assert.equal(rows[2][6],0);
    assert.equal(rows[2][8],labels.available);
    assert.equal(rows[7][4],'2030-04-18');
    assert.equal(rows[7][6],'');
    assert.equal(rows[7][8],labels.missing);
    assert.ok(csvText(report).includes(labels.partial));
  }
  account.disabled=true;
  assert.deepEqual(await load(),[]);
  assert.equal(reads.length,2);
  provider.done();
});

test('channel and post reads bind cache to the current grant, window and receipt and stop after one refresh', async () => {
  const {channels,posts,reads,RefreshToken}=analyticsServices();
  const org={id:'org-a'};
  const connection={organizationId:org.id,id:'channel-a',internalId:'profile-private',type:'social',
    providerIdentifier:'fixture',token:'fixture-only',tokenExpiration:null};
  const post={id:'channel-a',releaseId:'receipt-private',integration:connection};
  let calls=0, refreshes=0, reject=false, resolution;
  const count=async()=>{
    calls++;
    if(reject) throw new RefreshToken();
    return [{label:'Measured',data:points(calls)}];
  };
  const provider={analytics:count,postAnalytics:count,resolveReleaseId:async()=>resolution};
  for (const target of [channels,posts]) {
    target._integrationManager={getSocialIntegration:()=>provider};
    target._refreshIntegrationService={refresh:async()=>{refreshes++;connection.token='rotated';return {accessToken:'rotated'};}};
  }
  channels.getIntegrationById=async()=>connection;
  posts._integrationService=channels;
  posts._postRepository={getPostById:async()=>post};
  const account=(days=7)=>channels.checkAnalytics(org,connection.id,String(days));
  const receipt=()=>posts.checkPostAnalytics(org.id,post.id,7);
  assert.equal((await account())[0].total,'1');
  assert.equal((await receipt())[0].total,'2');
  assert.equal((await account())[0].total,'1');
  assert.equal((await receipt())[0].total,'2');
  for (const flag of ['disabled','inBetweenSteps','refreshNeeded','deletedAt']) {
    connection[flag]=true;
    assert.deepEqual(await account(),[]);
    assert.deepEqual(await receipt(),[]);
    delete connection[flag];
  }
  post.deletedAt=true;
  assert.deepEqual(await receipt(),[]);
  delete post.deletedAt;
  post.releaseId='missing';
  connection.disabled=true;
  assert.deepEqual(await receipt(),[]);
  delete connection.disabled;
  assert.deepEqual(await receipt(),{missing:true});
  post.releaseId='receipt-private';
  assert.equal(reads.length,4);
  assert.equal((await account(30))[0].total,'3');
  connection.internalId='another-private-account';
  assert.equal((await account())[0].total,'4');
  assert.equal((await receipt())[0].total,'5');
  post.releaseId='new-receipt';
  resolution={pending:true};
  assert.deepEqual(await receipt(),[]);
  resolution={unavailable:true};
  assert.deepEqual(await receipt(),[]);
  resolution=undefined;
  assert.equal((await receipt())[0].total,'6');
  assert(reads.every(key=>/^analytics:(channel|post):[a-f0-9]{64}$/.test(key)));
  connection.internalId='expired';
  reject=true;
  assert.deepEqual(await account(),[]);
  assert.equal(refreshes,1);
  assert.equal(calls,8);
  assert.deepEqual(await receipt(),[]);
  assert.equal(refreshes,2);
  assert.equal(calls,10);
  // A reconnect that wins the refresh race must never receive the old response.
  reject=false;
  connection.tokenExpiration=new Date(0);
  connection.token='reconnected';
  for (const handler of [channels,posts]) {
    handler._refreshIntegrationService={refresh:async()=>({accessToken:'stale'})};
  }
  assert.deepEqual(await account(),[]);
  assert.deepEqual(await receipt(),[]);
  assert.equal(calls,10);
  connection.tokenExpiration=null;
  post.releaseId='missing';
  post.releaseURL='inbox#pending';
  resolution={postId:'resolved',releaseURL:'https://example.invalid/video/resolved'};
  let expected;
  posts._postRepository.updateResolvedRelease=async (...args)=>{
    expected=args[4];
    throw new Error('receipt changed during lookup');
  };
  assert.deepEqual(await receipt(),[]);
  assert.deepEqual(expected,{releaseId:'missing',releaseURL:post.releaseURL,integrationId:connection.id});
  assert.equal(calls,10);
  posts._postRepository.updateResolvedRelease=async()=>({});
  assert.equal((await receipt())[0].total,'11');
  post.releaseId='resolved';
  assert.equal((await receipt())[0].total,'11');
  assert.equal(calls,11);
});
