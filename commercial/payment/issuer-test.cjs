'use strict';

const assert = require('node:assert/strict');
const {randomBytes, createHash, createHmac} = require('node:crypto');
const catalog = require('../../libraries/helpers/src/commercial/catalog.json');
const {event,statement,importEvent,reconcile} = require('./issuer.cjs');

// Synthetic issuer only. ASCII literals below come only from the fixed fixture.
// Generate an actual one-page PDF with an xref table for owner download tests.
function document(kind,n,issuedAt) {
  const content = [
    'BT /F1 14 Tf 48 740 Td',
    '(Postral test '+kind+' #'+n+') Tj',
    '0 -28 Td (Issued '+issuedAt+') Tj',
    '0 -28 Td (Professional - monthly - USD 29.00) Tj',
    '0 -28 Td (TEST ONLY - NO MONEY COLLECTED - NOT A TAX DOCUMENT) Tj ET',
  ].join('\n')+'\n';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Length '+content.length+' >>\nstream\n'+content+'endstream',
  ];
  let pdf='%PDF-1.4\n';
  const offsets=[];
  for (const [i,obj] of objects.entries()) {
    offsets.push(pdf.length);
    pdf+=(i+1)+' 0 obj\n'+obj+'\nendobj\n';
  }
  const start=pdf.length;
  pdf+='xref\n0 6\n0000000000 65535 f \n';
  for (const offset of offsets) pdf+=String(offset).padStart(10,'0')+' 00000 n \n';
  pdf+='trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n';
  return Buffer.from(pdf,'ascii');
}

function fixture(org) {
  const subscription='offline-statement';
  const binding={org,subscription,key:randomBytes(32)};
  const timestamp=Date.now();
  const date=days=>new Date(timestamp+days*86400000).toISOString();
  const sign=(purpose,data,extra={})=>{
    const payload=Buffer.from(JSON.stringify({environment:'fixture',version:catalog.version,org,
      subscription,signedAt:date(0),purpose,data,...extra}));
    return {payload,signature:createHmac('sha256',binding.key).update(payload).digest('hex')};
  };
  const events=[];
  const files=[];
  for(const [index,kind] of ['activate','failed','renew','refund','cancel_at_end','resume'].entries()){
    const sequence=index+1;
    const details={kind,subscription};
    const attachments={};
    if(kind==='activate'||kind==='renew'){
      Object.assign(details,{plan:'professional',cycle:'monthly',ends:date(kind==='activate'?30:60)});
      for(const type of ['invoice','receipt']){
        const issuedAt=new Date(timestamp-10000+index*1000).toISOString();
        const pdf=document(type,sequence,issuedAt);
        attachments[type]=pdf;
        details[type]={id:type+'-'+sequence,currency:'USD',issuedAt,amountCents:2900,
          sha256:createHash('sha256').update(pdf).digest('hex')};
      }
    }
    if(kind==='refund') details.amountCents=350;
    events.push({id:'test-signed-'+sequence,details,sequence});
    files.push(attachments);
  }
  const summary={ends:date(60),state:'active',cycle:'monthly',plan:'professional',events};
  return {binding,events,files,sign,summary};
}

function verify() {
  const {binding,events,files,sign,summary}=fixture('controlled');
  const first=events[0];
  const signed=sign('event',first);
  assert.deepEqual(event(signed,binding,files[0]),first);
  assert.deepEqual(statement(sign('statement',summary),binding),summary);
  for(const invalid of [{environment:'live'},{version:'expired'},{org:'other'},
      {subscription:'foreign'},{signedAt:new Date(Date.now()-600000).toISOString()},
      {signedAt:new Date(Date.now()+600000).toISOString()},{purpose:'statement'}]){
    assert.throws(()=>event(sign('event',first,invalid),binding,files[0]));
  }
  for(const invalid of [{cycle:'annual'},{kind:'unexpected'},{plan:'enterprise'},
      {plan:'creator'},{invoice:{...first.details.invoice,amountCents:2901}},
      {receipt:{...first.details.receipt,currency:'EUR'}}]){
    const bad={...first,details:{...first.details,...invalid}};
    assert.throws(()=>event(sign('event',bad),binding,files[0]));
  }
  assert.throws(()=>event(signed,{...binding,key:randomBytes(32)},files[0]));
  assert.throws(()=>event({...signed,payload:Buffer.concat([signed.payload,Buffer.from(' ')])},binding,files[0]));
  assert.throws(()=>event(signed,binding,{...files[0],receipt:files[0].invoice}));
  assert.throws(()=>event(signed,binding,{}));
  for(const rows of [[events[1]],[],[first,first],[...events,{...first,sequence:7}]]){
    assert.throws(()=>statement(sign('statement',{...summary,events:rows}),binding));
  }
  console.log('PASS offline issuer signature, scope, catalog, document hashes, sequence and freshness');
}

module.exports=async function exercise(db,billing,org,owner){
  verify();
  const {binding,events,files,sign,summary}=fixture(org.id);
  const finished=new Error('rollback isolated issuer');
  await assert.rejects(db.$transaction(async tx=>{
    const api=new billing.constructor(tx);
    const local={
      async $transaction(run){
        await tx.$executeRaw`SAVEPOINT issuer_event`;
        try {
          const result=await run(tx);
          await tx.$executeRaw`RELEASE SAVEPOINT issuer_event`;
          return result;
        } catch(error) {
          await tx.$executeRaw`ROLLBACK TO SAVEPOINT issuer_event`;
          throw error;
        }
      },
    };
    const apply=(index,row=events[index])=>importEvent(local,binding,sign('event',row),files[index]);
    const compare=(changes={})=>reconcile(tx,binding,sign('statement',{...summary,...changes}));
    const failed=fn=>assert.rejects(fn,error=>error.meta?.code==='P0001');
    await failed(()=>apply(1));
    for(const [i,state] of ['active','grace','active','active','ending','active'].entries()){
      if(i===2){
        const renewal=structuredClone(events[2]);
        renewal.details.receipt.id=events[0].details.receipt.id;
        await failed(()=>apply(2,renewal));
        const view=await api.subscription(org,owner);
        assert.equal(view.documents.length,2);
        assert.equal(view.contract.state,'grace');
      }
      assert.equal(await apply(i),'applied');
      assert.equal(await apply(i),'duplicate');
      assert.equal((await api.subscription(org,owner)).contract.state,state);
    }
    assert.deepEqual(await compare(),{status:'ok',contractMismatch:false,eventDifferences:0,documentDifferences:0});
    const mismatch=structuredClone(events);
    mismatch[3].details.amountCents++;
    await failed(()=>apply(3,mismatch[3]));
    assert.equal((await compare({events:mismatch})).eventDifferences,1);
    assert.equal((await compare({state:'ending'})).contractMismatch,true);
    assert.equal((await compare({events:events.slice(0,-1)})).status,'review');
    assert.equal((await compare()).status,'ok');
    const view=await api.subscription(org,owner);
    assert.equal(view.history.length,7);
    assert.equal(view.documents.length,4);
    for(const d of view.documents){
      const response=await api.document(org,owner,'billing-document',{expectedOrg:org.id,documentId:d.id});
      const chunks=[];
      for await(const chunk of response.getStream())chunks.push(chunk);
      const bytes=Buffer.concat(chunks);
      assert.equal(createHash('sha256').update(bytes).digest('hex'),d.digest);
      assert(files.some(pair=>pair[d.kind]?.equals(bytes)));
    }
    throw finished;
  },{timeout:15000}),error=>{if(error!==finished)throw error;return true;});
  console.log('PASS signed fixture lifecycle, atomic issuer files, owner downloads, replay and independent statement drift');
};
if(require.main===module) verify();
