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
