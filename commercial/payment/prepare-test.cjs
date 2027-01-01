'use strict';

const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {prepare}=require('./prepare.cjs');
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
