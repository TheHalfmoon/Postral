'use strict';

// Offline only. Normalize a price observed separately in the test environment,
// then serialize the request. No credentials, provider session or network access.
const catalog = require('../../libraries/helpers/src/commercial/catalog.json');

function check(valid) {
  if (!valid) throw new Error('Unsupported test offer');
}

function prepare(binding, observed, requestId) {
  const {provider, environment, version, plan, cycle, priceId} = binding;
  check(environment==='test' && version===catalog.version && observed.environment==='test');
  check(provider===observed.provider && observed.priceId===priceId &&
    typeof priceId==='string' && /^[A-Za-z0-9_-]{1,100}$/.test(priceId));
  check(typeof requestId==='string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(requestId));
  check(typeof plan==='string' && Object.hasOwn(catalog.plans,plan));
  check(cycle==='monthly' || cycle==='annual');
  const cents=catalog.plans[plan][cycle+'Cents'];
  check(Number.isSafeInteger(cents) && cents>0 && cents===observed.amountCents);
  check(observed.active===true && observed.currency===catalog.currency &&
    observed.cycle===cycle && observed.intervalCount===1 && observed.trialDays===0);
  // Use a reserved return URL. There is deliberately no configurable endpoint.
  const success='https://postral.invalid/billing';
  switch(provider){
    case 'stripe':
      check(/^price_[a-zA-Z0-9]+$/.test(priceId));
      return {path:'/v1/checkout/sessions',type:'application/x-www-form-urlencoded',
        body:new URLSearchParams({mode:'subscription','line_items[0][price]':priceId,
          'line_items[0][quantity]':'1',client_reference_id:requestId,success_url:success}).toString()};
    case 'paddle':
      check(/^pri_[a-z0-9]{26}$/.test(priceId));
      return {path:'/transactions',type:'application/json',
        body:JSON.stringify({items:[{price_id:priceId,quantity:1}],collection_mode:'automatic',
          custom_data:{request_id:requestId}})};
    case 'moyasar':
      return {path:'/v1/subscriptions',type:'application/json',
        body:JSON.stringify({plan_id:priceId,given_id:requestId,trial_days:0,success_url:success})};
    default:
      throw new Error('Unsupported test provider');
  }
}
module.exports={prepare};
