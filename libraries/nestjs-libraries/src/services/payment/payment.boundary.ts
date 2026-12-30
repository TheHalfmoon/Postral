import { ServiceUnavailableException } from '@nestjs/common';
import catalog from '@postral/helpers/commercial/catalog.json';

// No transport has a qualified merchant, test account and product mapping.
// A key, an environment label or an incoming event cannot open this boundary.
export function paymentUnavailable() {
  return new ServiceUnavailableException({
    statusCode: 503,
    code: 'BILLING_DISABLED',
    message: 'Payment processing is disabled.',
  });
}

export function requirePaymentTransport(): void {
  throw paymentUnavailable();
}

// A display quote is never a checkout authorization. Keep the existing
// month/year response shape and use the catalog's exact integer amounts.
export function paymentPackages() {
  const packages = (recurring: 'month' | 'year') =>
    Object.entries(catalog.plans).flatMap(([name, plan]) => {
      const cents =
        recurring === 'month' ? plan.monthlyCents : plan.annualCents;
      if (typeof cents !== 'number' || !Number.isSafeInteger(cents) || cents <= 0) {
        return [];
      }
      return [{
        name,
        recurring,
        price: cents / 100,
        amountCents: cents,
        currency: catalog.currency,
        channels: plan.limits.channels,
      }];
    });
  return {
    month: packages('month'),
    year: packages('year'),
    catalogVersion: catalog.version,
    experimental: catalog.experimental,
    checkoutEnabled: false,
    trial: {
      plan: catalog.trialPlan,
      days: catalog.trialDays,
      autoCharge: false,
    },
  };
}

// A legacy tier, price match or nickname cannot establish an approved SKU.
// A future sandbox adapter must resolve a versioned catalog entry to a
// verified, test-only price ID. No price IDs are registered in this release.
export function mappedCheckoutPrice(
  plan: string,
  period: string
): { id: string } {
  const packages = paymentPackages();
  const offers =
    period === 'MONTHLY' ? packages.month :
    period === 'YEARLY' ? packages.year : [];
  if (!offers.some((offer) => offer.name === plan)) {
    throw paymentUnavailable();
  }
  throw new ServiceUnavailableException({
    statusCode: 503,
    code: 'BILLING_PRICE_UNMAPPED',
    message: 'No verified sandbox price is available.',
  });
}
