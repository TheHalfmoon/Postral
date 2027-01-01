'use strict';

// Test instrumentation only. The Linux network namespace enforces isolation.
// Record classes of destinations, never paths, user info, DNS names or headers.
const { Socket } = require('node:net');
const { subscribe } = require('node:diagnostics_channel');
const { appendFileSync } = require('node:fs');
const { join } = require('node:path');
const assert = require('node:assert/strict');
const known = new Set(['2525','3000','3002','4200','4300','5432','6379','7233','11434']);

function destination(host, port) {
  const name=String(host).toLowerCase().replace(/\.$/,'');
  if (!['localhost','127.0.0.1','::1','[::1]','::ffff:127.0.0.1'].includes(name))
    return /(?:^|\.)(?:postiz|gitroom)\.(?:com|io|org)$/.test(name) ? 'upstream' : 'external';
  return known.has(String(port)) ? String(port) : 'other-loopback';
}

// Only enabled on the namespace-isolated backend. Match the exact synthetic
// account, request method and credential. Never forward fixture requests.
function analyticsBoundary(fetch) {
  return async function (input, options) {
    if (typeof input !== 'string' || (options?.method ?? 'GET') !== 'GET')
      return fetch(input, options);
    const google = /^https:\/\/businessprofileperformance\.googleapis\.com\/v1\/locations\/991[0-3]([12]):fetchMultiDailyMetricsTimeSeries\?/.exec(input);
    const threads = /^https:\/\/graph\.threads\.net\/v1\.0\/992[0-3]\/threads_insights\?/.test(input);
    if (!google && !threads) return fetch(input, options);
    const query = new URL(input).searchParams;
    const day = 86400000;
    const today = Math.floor(Date.now()/day)*day;
    const range = edge => {
      const field = key => Number(query.get('dailyRange.' + edge + 'Date.' + key));
      return Date.UTC(field('year'), field('month') - 1, field('day'));
    };
    const start = google ? range('start') : Number(query.get('since'))*1000;
    const end = google ? range('end') : (Number(query.get('until'))+1)*1000-day;
    const count = 1 + (end - start)/day;
    assert([7,30,90].includes(count));
    assert(end === today || (!google && end === today-count*day));
    const dates = Array.from({length:count}, (_,i)=>new Date(start+i*day));
    if (google) {
      assert.equal(options.headers.Authorization,'Bearer analytics-fixture');
      assert(query.getAll('dailyMetrics').includes('WEBSITE_CLICKS'));
      const datedValues = dates.flatMap((d,i)=>{
        if(i === 1) return []; // unreported day
        const date = {year:d.getUTCFullYear(),month:d.getUTCMonth()+1,day:d.getUTCDate()};
        return [i ? {date,value:google[1]} : {date}]; // omitted value is measured zero
      });
      return Response.json({multiDailyMetricTimeSeries:[{dailyMetricTimeSeries:[
        {dailyMetric:'WEBSITE_CLICKS',timeSeries:{datedValues}},
      ]}]});
    }
    assert.equal(query.get('access_token'),'analytics-fixture');
    assert.equal(query.get('period'),'day');
    assert(query.get('metric').split(',').includes('views'));
    // Two account contracts in both languages. One reports a measured zero
    // for the previous week. The other supplies no prior observation.
    if (count === 7 && end !== today && /992[13]\//.test(input))
      return Response.json({data:[]});
    return Response.json({data:[{name:'views',values:dates.map(d=>({
      end_time:d.toISOString(),value:end === today ? 5 : count === 7 ? 0 : 3,
    }))}]});
  };
}

function install(role) {
  assert(['backend','orchestrator','frontend'].includes(role));
  assert.equal(process.getuid()===0,false);
  assert.deepEqual(Object.keys(require('node:os').networkInterfaces()),['lo']);
  const file=join(process.env.HOME,role+'.origins');
  const seen=new Set();
  const record=label=>{
    if (seen.has(label)) return;
    seen.add(label);
    appendFileSync(file,label+'\n',{mode:0o600});
  };
  record('started');
  if (role === 'backend') globalThis.fetch = analyticsBoundary(globalThis.fetch);
  const connect=Socket.prototype.connect;
  Socket.prototype.connect=function (...args) {
    const input=Array.isArray(args[0])?args[0]:args;
    const first=input[0];
    if (first && typeof first==='object' && first.port!=null)
      record(destination(first.host??'localhost',first.port));
    else if (typeof first==='number' || (typeof first==='string' && /^\d+$/.test(first)))
      record(destination(typeof input[1]==='string'?input[1]:'localhost',first));
    return Reflect.apply(connect,this,args);
  };
  const origin=value=>{
    try {
      const url=new URL(value);
      record(destination(url.hostname,url.port));
    } catch { record('invalid'); }
  };
  subscribe('undici:request:create',({request})=>origin(request.origin));
  subscribe('http.client.request.start',({request})=>{
    if (!request.socketPath) record(destination(request.host, request.socket?.remotePort));
  });
}

if (process.env.POSTRAL_ORIGIN_PROBE) install(process.env.POSTRAL_ORIGIN_PROBE);
module.exports={destination};
