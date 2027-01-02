'use strict';

const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {prepare,estimateTax}=require('./prepare.cjs');
const catalog=require('../../libraries/helpers/src/commercial/catalog.json');
const ids={stripe:'price_synthetic',paddle:'pri_'+'a'.repeat(26),moyasar:randomUUID()};

for(const [provider,priceId] of Object.entries(ids)){
  for(const [plan,tier] of Object.entries(catalog.plans)){
    if(!tier.monthlyCents) continue;
    const key=randomUUID();
    const binding={provider,priceId,environment:'test',version:catalog.version,plan,cycle:'monthly'};
    const observed={provider,priceId,environment:'test',active:true,currency:catalog.currency,
      amountCents:tier.monthlyCents,cycle:'monthly',intervalCount:1,trialDays:0};
    const request=prepare(binding,observed,key);
    assert.deepEqual(prepare(binding,observed,key),request);
    const data=provider==='stripe'?Object.fromEntries(new URLSearchParams(request.body)):JSON.parse(request.body);
    if(provider==='stripe'){
      assert.equal(data.mode,'subscription');
      assert.equal(data['line_items[0][price]'],priceId);
      assert.equal(data.client_reference_id,key);
    }else if(provider==='paddle'){
      assert.deepEqual(data.items,[{price_id:priceId,quantity:1}]);
      assert.equal(data.custom_data.request_id,key);
    }else{
      assert.equal(data.plan_id,priceId);
      assert.equal(data.given_id,key);
      assert.equal(data.trial_days,0);
      assert(!('token' in data));
    }
    for(const change of [{environment:'live'},{provider:'other'},{priceId:'other'},
      {active:false},{currency:'SAR'},{amountCents:tier.monthlyCents+1},{cycle:'annual'},
      {intervalCount:2},{trialDays:1}]){
      assert.throws(()=>prepare(binding,{...observed,...change},key),/Unsupported test/);
    }
    for(const change of [{version:'expired'},{cycle:'annual'},{environment:'live'},
      {plan:'enterprise'},{plan:'community'},{plan:'constructor'}]){
      assert.throws(()=>prepare({...binding,...change},observed,key),/Unsupported test/);
    }
    assert.throws(()=>prepare(binding,observed,'invalid'),/Unsupported test/);
  }
}

// CP-09-25: Lemon Squeezy is explicitly refused for new enrollment per eligibility.md.
assert.throws(
  ()=>prepare(
    {provider:'lemonsqueezy',priceId:'ls_123',environment:'test',version:catalog.version,plan:'creator',cycle:'monthly'},
    {provider:'lemonsqueezy',priceId:'ls_123',environment:'test',active:true,currency:catalog.currency,amountCents:1500,cycle:'monthly',intervalCount:1,trialDays:0},
    randomUUID()
  ),
  /excluded from new enrollment/
);

// CP-09-18: Deterministic tax computation for VAT/ZATCA (15% = 1500 bps) exclusive and inclusive.
assert.deepEqual(estimateTax(1500, 1500, false), { netCents: 1500, taxCents: 225, totalCents: 1725 });
assert.deepEqual(estimateTax(1725, 1500, true), { netCents: 1500, taxCents: 225, totalCents: 1725 });
assert.deepEqual(estimateTax(2900, 0, false), { netCents: 2900, taxCents: 0, totalCents: 2900 });
assert.throws(()=>estimateTax(1500, 3500, false), /Unsupported test/);
