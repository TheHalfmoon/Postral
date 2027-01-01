'use strict';
// Isolated paired test adapter. Never loosen the application network policy for local URLs.
const {networkInterfaces,homedir}=require('node:os');
const {appendFileSync}=require('node:fs');
const {join}=require('node:path');
const assert=require('node:assert/strict');
assert.deepEqual(Object.keys(networkInterfaces()),['lo']);
assert.notEqual(process.getuid(),0);
const direct=globalThis.fetch;
globalThis.fetch=async (url,options={})=>{
  if(typeof url!=='string' || !url.startsWith('https://news.example.invalid/')) return direct(url,options);
  const status=/^https:\/\/news\.example\.invalid\/api\/v1\/statuses\/(901|902)$/.exec(url);
  const valid=status && (options.method??'GET')==='GET' && !new Headers(options.headers).has('authorization');
  appendFileSync(join(homedir(),'paired-reads'), valid ? status[1]+'\n':'unexpected\n');
  assert(valid);
  const id=status[1];
  return Response.json({id,favourites_count:id==='901'?0:4,reblogs_count:3,replies_count:1});
};
