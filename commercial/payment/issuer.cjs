'use strict';

// Internal controlled issuer only. No network route, production secret or merchant.
const {createHash, createHmac, timingSafeEqual} = require('node:crypto');
const {TextDecoder} = require('node:util');
const catalog = require('../../libraries/helpers/src/commercial/catalog.json');
const paid = new Set(['activate', 'renew']);
const other = new Set(['failed', 'refund', 'cancel_at_end', 'resume']);
const check = ok => { if (!ok) throw new Error('Invalid test issuer record'); };
const id = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value);
function instant(s) {
  check(typeof s === 'string' && Number.isFinite(Date.parse(s)) && new Date(s).toISOString() === s);
}
function shape(obj, names) {
  check(obj && typeof obj === 'object' && !Array.isArray(obj));
  const fields = names.split(' ');
  check(Object.keys(obj).length === fields.length && fields.every(k => Object.hasOwn(obj,k)));
}

function authenticate(message, binding, purpose) {
  const {payload, signature} = message;
  check(Buffer.isBuffer(binding.key) && binding.key.length === 32);
  check(Buffer.isBuffer(payload) && payload.length > 0 && payload.length <= 1024*1024);
  check(typeof signature === 'string' && /^[0-9a-f]{64}$/.test(signature));
  const expected = createHmac('sha256',binding.key).update(payload).digest();
  check(timingSafeEqual(expected,Buffer.from(signature,'hex')));
  const doc = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(payload));
  check(JSON.stringify(doc) === payload.toString('utf8')); // one unambiguous wire format
  shape(doc,'environment version org subscription signedAt purpose data');
  check(doc.environment === 'fixture' && doc.version === catalog.version && doc.purpose === purpose);
  check(id(doc.org) && doc.org === binding.org && id(doc.subscription) && doc.subscription === binding.subscription);
  instant(doc.signedAt);
  check(Math.abs(Date.now()-Date.parse(doc.signedAt)) <= 300000);
  return doc.data;
}

function validate(record, binding) {
  shape(record,'id sequence details');
  check(id(record.id) && Number.isSafeInteger(record.sequence) && record.sequence > 0);
  const d = record.details;
  check(d && d.subscription === binding.subscription);
  if (paid.has(d.kind)) {
    shape(d,'subscription kind ends plan cycle invoice receipt');
    instant(d.ends);
    check(typeof d.plan === 'string' && Object.hasOwn(catalog.plans,d.plan));
    check(d.cycle === 'monthly' || d.cycle === 'annual');
    const cents = catalog.plans[d.plan][d.cycle+'Cents'];
    check(Number.isSafeInteger(cents) && cents > 0);
    for (const file of [d.invoice,d.receipt]) {
      shape(file,'id currency amountCents issuedAt sha256');
      check(id(file.id) && file.currency === catalog.currency && file.amountCents === cents);
      instant(file.issuedAt);
      check(Date.parse(file.issuedAt) <= Date.now() && file.issuedAt < d.ends);
      check(typeof file.sha256 === 'string' && /^[0-9a-f]{64}$/.test(file.sha256));
    }
  } else {
    check(other.has(d.kind));
    if (d.kind === 'refund') {
      shape(d,'subscription kind amountCents');
      check(Number.isSafeInteger(d.amountCents) && d.amountCents > 0 && d.amountCents <= 2147483647);
    } else shape(d,'subscription kind');
  }
}

function event(message, binding, files) {
  const record = authenticate(message,binding,'event');
  validate(record,binding);
  const kinds = paid.has(record.details.kind) ? ['invoice','receipt'] : [];
  check(Object.keys(files).length === kinds.length);
  for (const kind of kinds) {
    const pdf = files[kind];
    check(Buffer.isBuffer(pdf) && pdf.length >= 16 && pdf.length <= 2097152);
    check(createHash('sha256').update(pdf).digest('hex') === record.details[kind].sha256);
  }
  return record;
}

function statement(message,binding) {
  const data = authenticate(message,binding,'statement');
  shape(data,'ends state plan cycle events');
  instant(data.ends);
  check(['active','grace','ending'].includes(data.state));
  check(typeof data.plan === 'string' && Object.hasOwn(catalog.plans,data.plan));
  check(['annual','monthly'].includes(data.cycle));
  check(Array.isArray(data.events) && data.events.length > 0);
  const ids = new Set();
  for (const [index,row] of data.events.entries()) {
    validate(row,binding);
    check(row.sequence === index+1 && !ids.has(row.id));
    ids.add(row.id);
  }
  return data;
}

// The database owns entitlement transitions and deduplication. A document
// failure must abort the same interactive transaction as the event.
async function importEvent(db,binding,message,attachments={}) {
  const files = {};
  for (const name of Object.keys(attachments)) {
    check(['invoice','receipt'].includes(name) && Buffer.isBuffer(attachments[name]) && attachments[name].length<=2097152);
    files[name] = Buffer.from(attachments[name]);
  }
  const {org} = binding;
  const {id,sequence,details} = event(message,binding,files);
  return db.$transaction(async tx => {
    const [contract] = await tx.$queryRaw`SELECT c.org FROM postral.contract c
      JOIN postral.catalog t USING(version) WHERE c.org=${org} AND t.body=${JSON.stringify(catalog)}::jsonb
      FOR UPDATE OF c`;
    check(contract?.org === org);
    const [row] = await tx.$queryRaw`SELECT postral.apply_event(${org},'fixture',${id},
      ${sequence}::bigint,${JSON.stringify(details)}::jsonb) AS outcome`;
    for (const [kind,pdf] of Object.entries(files)) {
      const m = details[kind];
      await tx.$queryRaw`SELECT postral.import_document(${org},'fixture',${id},${m.id},${kind},
        ${m.issuedAt}::timestamptz,${m.currency},${m.amountCents}::bigint,${pdf}::bytea)`;
    }
    return row.outcome;
  });
}

async function reconcile(db,binding,message) {
  const {org,subscription} = binding;
  const {ends,state,plan,cycle,events} = statement(message,binding);
  const rows = events.map(({id,details})=>({id,details}));
  const [row] = await db.$queryRaw`SELECT postral.compare_statement(${org},'fixture',${subscription},
    ${ends}::timestamptz,${state},${plan},${cycle},${JSON.stringify(rows)}::jsonb) AS result`;
  return row.result;
}

module.exports = {importEvent,reconcile,event,statement};
