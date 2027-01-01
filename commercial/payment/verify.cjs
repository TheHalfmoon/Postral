'use strict';

// Run directly with Node and the repository dependencies. Evaluate the
// inherited classes in memory without booting Nest, Prisma or a worker.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
require('reflect-metadata');
const root = path.resolve(__dirname, '../..');
const catalog = require('../../libraries/helpers/src/commercial/catalog.json');
const services = '@postral/nestjs-libraries/services/';
const routes = '@postral/backend/api/routes/';
const counters = { denied: 0, reads: 0, unbilledDeletionPreflights: 0, sideEffects: 0 };

function unexpected() {
  counters.sideEffects++;
  throw new Error('Unexpected provider, tracking or persistence call');
}

function fixture(env) {
  const modules = new Map();
  const readOnly = (target = {}) => new Proxy(target, {
    get(obj, key) {
      return Object.hasOwn(obj, key) ? obj[key] : unexpected;
    },
  });
  function load(name) {
    if (modules.has(name)) return modules.get(name);
    if (['@nestjs/common', '@nestjs/swagger', 'lodash', 'dayjs'].includes(name)) {
      return require(name);
    }
    if (name === '@postral/helpers/commercial/catalog.json') return catalog;
    if (name === '@postral/helpers/auth/auth.service') {
      return { AuthService: readOnly() };
    }
    // A new SDK import, real HTTP transport or application bootstrap is
    // outside this fixture. Do not resolve arbitrary native modules.
    assert.match(name, /^@postral\/(nestjs-libraries|backend)\//);
    const relative = name
      .replace('@postral/nestjs-libraries/', 'libraries/nestjs-libraries/src/')
      .replace('@postral/backend/', 'apps/backend/src/') + '.ts';
    const file = path.join(root, relative);
    const { outputText, diagnostics } = ts.transpileModule(
      fs.readFileSync(file, 'utf8'),
      {
        fileName: file,
        reportDiagnostics: true,
        compilerOptions: {
          target: ts.ScriptTarget.ES2022,
          module: ts.ModuleKind.CommonJS,
          experimentalDecorators: true,
          esModuleInterop: true,
        },
      }
    );
    assert.deepEqual(diagnostics, []);
    const exports = {};
    modules.set(name, exports);
    vm.compileFunction(outputText, ['exports', 'require', 'process', 'fetch'], {
      filename: file,
    })(exports, load, { env }, unexpected);
    return exports;
  }
  const { StripeService } = load(services + 'stripe.service');
  const { RevenueCatProvider } = load(services + 'payment/providers/revenuecat.provider');
  const { PaymentService } = load(services + 'payment/payment.service');
  const { PaymentProviderManager } = load(services + 'payment/payment.provider.manager');
  const { StripeController } = load(routes + 'stripe.controller');
  const { PaymentController } = load(routes + 'payment.controller');
  const { BillingController } = load(routes + 'billing.controller');

  const state = { row: null, paymentId: null };
  const subscriptions = readOnly({
    async getSubscriptionByOrganizationId(id) {
      assert.equal(id, 'org');
      return state.row;
    },
  });
  const organizations = readOnly({
    async getOrgById(id) {
      assert.equal(id, 'org');
      return { id, paymentId: state.paymentId };
    },
  });
  const users = readOnly({ async getUserWithActiveSubscriptionByEmail() { return null; } });
  const stripe = new StripeService(subscriptions, organizations, users, readOnly(), readOnly());
  const store = new RevenueCatProvider(subscriptions, organizations);
  const instances = new Map([[StripeService, stripe], [RevenueCatProvider, store]]);
  const manager = new PaymentProviderManager({ get: (cls) => instances.get(cls) });
  const payments = new PaymentService(manager, subscriptions);
  return {
    state,
    stripe,
    store,
    payments,
    billing: new BillingController(subscriptions, readOnly(), users, payments),
    legacyHook: new StripeController(payments),
    genericHook: new PaymentController(payments),
  };
}

async function denied(fn, code = 'BILLING_DISABLED') {
  await assert.rejects(async () => fn(), (error) => {
    assert.equal(error.getStatus?.(), 503, error.stack);
    assert.equal(error.getResponse().code, code);
    return true;
  });
  counters.denied++;
}

async function verify(env) {
  const { stripe, store, payments, state, billing, legacyHook, genericHook } = fixture(env);
  const org = { id: 'org', allowTrial: true };
  const user = { id: 'owner', isSuperAdmin: true };
  const body = { billing: 'STANDARD', period: 'MONTHLY' };
  const req = { rawBody: Buffer.from('{}'), headers: { authorization: 'synthetic' } };

  const offers = await payments.getDefaultProvider('web').getPackages();
  assert.equal(offers.checkoutEnabled, false);
  assert.deepEqual(offers.trial, { plan: catalog.trialPlan, days: catalog.trialDays, autoCharge: false });
  assert.equal(offers.catalogVersion, catalog.version);
  assert.equal(offers.year.length, 0);
  assert.deepEqual(offers.month.map((item) => [item.name, item.amountCents, item.channels]),
    Object.entries(catalog.plans).filter(([, plan]) => plan.monthlyCents > 0)
      .map(([name, plan]) => [name, plan.monthlyCents, plan.limits.channels]));
  counters.reads++;

  for (const name of ['stripe', 'revenuecat']) {
    await denied(() => genericHook.webhook(name, req));
  }
  await denied(() => legacyHook.stripe(req));
  await denied(() => billing.subscribe(org, user, body, req));
  await denied(() => billing.embedded(org, user, body, req));
  await denied(() => billing.finishTrial(org));
  await denied(() => billing.sync(org, user, { provider: 'revenuecat' }));
  assert.deepEqual(Reflect.getMetadata('check_policy', billing.sync), [['create', 'admin']]);
  await denied(() => billing.addSubscription({ subscription: 'STANDARD' }, user, org));
  await denied(() => billing.refundCharges(user, org, { chargeIds: ['fixture'] }));

  for (const livemode of [false, true]) {
    for (const type of ['customer.subscription.created', 'customer.subscription.updated',
      'customer.subscription.deleted', 'invoice.payment_succeeded']) {
      const event = { type, livemode, data: { object: { metadata: { service: 'gitroom' } } } };
      await denied(() => stripe.processWebhook(event));
    }
    const storeEvent = { event: {
      type: 'INITIAL_PURCHASE', app_user_id: 'org',
      environment: livemode ? 'PRODUCTION' : 'SANDBOX',
    } };
    await denied(() => store.processWebhook(storeEvent));
  }
  await denied(() => payments.syncSubscription('revenuecat', 'org'));
  for (const method of [
    'createSubscription', 'updateSubscription', 'deleteSubscription', 'paymentSucceeded',
    'checkValidCard', 'finishTrial', 'applyDiscount', 'checkDiscount', 'setToCancel',
    'getInvoices', 'getCharges', 'getRenewalDate', 'portalLink', 'applyCoupon',
    'cancelCoupon', 'cancelSubscription', 'refundCharges', 'chatbaseRefund',
    'chatbaseRefundPreview', 'lifetimeDeal', 'createOrGetCustomer',
  ]) {
    await denied(() => stripe[method](org));
  }
  for (const [plan, period, code] of [
    ['STANDARD', 'MONTHLY'], ['ULTIMATE', 'YEARLY'], ['creator', 'YEARLY'],
    ['unknown', 'MONTHLY'], ['enterprise', 'MONTHLY'], ['community', 'MONTHLY'],
    [catalog.trialPlan, 'MONTHLY', 'BILLING_PRICE_UNMAPPED'],
  ]) {
    const quote = { billing: plan, period };
    await denied(() => stripe.prorate('org', quote), code);
    await denied(() => stripe.embedded('id', 'org', 'owner', quote, true), code);
    await denied(() => stripe.subscribe('id', 'org', 'owner', quote, false), code);
  }
  await payments.syncCustomerEmailsAfterSwitch([{ id: user.id, email: 'user@example.invalid' }]);
  await payments.cancelAllSubscriptions('org');
  counters.unbilledDeletionPreflights++;
  assert.equal(await billing.getCurrentBilling(org), null);
  counters.reads++;
  state.paymentId = 'cus_fixture';
  await denied(() => payments.cancelAllSubscriptions('org'));
  state.row = { provider: 'stripe', subscriptionTier: 'TEAM' };
  assert.deepEqual(await billing.getCurrentBilling(org), { ...state.row, platform: 'web' });
  counters.reads++;
  await denied(() => payments.cancelAllSubscriptions('org'));
  state.paymentId = null;
  await denied(() => payments.cancelAllSubscriptions('org'));
  state.row = { provider: 'revenuecat', subscriptionTier: 'PRO' };
  assert.deepEqual(await billing.getCurrentBilling(org), { ...state.row, platform: 'mobile' });
  counters.reads++;
  // Store cancellation remains a device-side action.
  await payments.cancelAllSubscriptions('org');
  assert.equal(counters.sideEffects, 0);
}

(async () => {
  require('./prepare-test.cjs');
  const modes = ['unset', 'test', 'live'];
  for (const mode of modes) {
    await verify(mode === 'unset' ? {} : {
      POSTRAL_PAYMENT_MODE: mode,
      STRIPE_SECRET_KEY: ['sk', mode, 'synthetic'].join('_'),
      STRIPE_PUBLISHABLE_KEY: ['pk', mode, 'synthetic'].join('_'),
      STRIPE_SIGNING_KEY: 'synthetic',
      REVENUECAT_WEBHOOK_SECRET: 'synthetic',
      REVENUECAT_SECRET_KEY: 'synthetic',
    });
  }
  console.log(JSON.stringify({
    result: 'OFFLINE_TESTED', catalog: catalog.version, modes, ...counters,
    scope: 'Controller and service calls with synthetic dependencies, no HTTP, database or provider qualification',
  }, null, 2));
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
