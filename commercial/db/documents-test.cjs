'use strict';

const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');

module.exports=async function documents(db,billing,org,owner,member,rejected){
  await require('../payment/issuer-test.cjs')(db,billing,org,owner);
  const pdf=Buffer.from('%PDF-1.4\n%TEST ONLY\n%%EOF\n');
  const digest=createHash('sha256').update(pdf).digest('hex');
  const issuedAt=new Date(Date.now()-10000).toISOString();
  const metadata={id:'issuer-test-only',currency:'USD',amountCents:2900,sha256:digest,issuedAt};
  const event={subscription:'synthetic-account',kind:'activate',plan:'professional',cycle:'monthly',
    ends:new Date(Date.now()+30*86400000).toISOString(),invoice:metadata};
  const rollback=new Error('discard test contract');
  await assert.rejects(db.$transaction(async tx=>{
    const api=new billing.constructor(tx);
    await tx.$queryRaw`SELECT postral.apply_event(${org.id},'fixture','document-test',1,${JSON.stringify(event)}::jsonb)`;
    const save=async(value=pdf,amount=2900)=>{
      const [row]=await tx.$queryRaw`SELECT postral.import_document(${org.id},'fixture','document-test',
        'issuer-test-only','invoice',${issuedAt}::timestamptz,'USD',${amount}::bigint,${value}::bytea) AS id`;
      return row.id;
    };
    for(const wrong of [()=>save(pdf,0),()=>save(Buffer.from('altered')),()=>save(pdf,3000)]){
      await tx.$executeRaw`SAVEPOINT invalid_document`;
      await assert.rejects(wrong,e=>e.meta?.code==='P0001');
      await tx.$executeRaw`ROLLBACK TO SAVEPOINT invalid_document`;
    }
    const compare=async()=>{
      const [row]=await tx.$queryRaw`SELECT postral.compare_statement(${org.id},'fixture','synthetic-account',
        ${event.ends}::timestamptz,'active','professional','monthly',
        ${JSON.stringify([{id:'document-test',details:event}])}::jsonb) AS result`;
      return row.result;
    };
    assert.deepEqual(await compare(),{status:'review',eventDifferences:0,documentDifferences:1,contractMismatch:false});
    const id=await save();
    assert.deepEqual(await compare(),{status:'ok',eventDifferences:0,documentDifferences:0,contractMismatch:false});
    assert.equal(await save(),id);
    const view=await api.subscription(org,owner);
    assert.equal(view.documents.length,1);
    assert.equal(view.reconciliation.status,'ok');
    assert(!JSON.stringify(view).includes(metadata.id));
    const [doc]=view.documents;
    assert.equal(Date.parse(doc.issuedAt),Date.parse(issuedAt));
    assert.deepEqual(doc,{id,kind:'invoice',issuedAt:doc.issuedAt,currency:'USD',amountCents:2900,digest});
    const body={expectedOrg:org.id,documentId:id};
    const get=(who,changes={})=>()=>api.document(org,who,'billing-document',{...body,...changes});
    await rejected(403,get(member));
    await rejected(409,get(owner,{expectedOrg:'other'}));
    await rejected(404,get(owner,{documentId:require('node:crypto').randomUUID()}));
    await rejected(400,get(owner,{provider:'fixture'}));
    const file=await get(owner)();
    assert.equal(file.getHeaders().type,'application/pdf');
    const chunks=[];
    for await(const chunk of file.getStream())chunks.push(chunk);
    assert.deepEqual(Buffer.concat(chunks),pdf);
    throw rollback;
  }),e=>{if(e!==rollback)throw e;return true;});
  console.log('PASS issuer document binding, duplicate import, changed bytes and amounts, owner download and member denial');
};
