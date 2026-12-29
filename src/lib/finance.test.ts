import { describe, it, expect } from 'vitest';
import { monthlyPayment, analyzeFlip, analyzeRental } from './finance';
import { DEFAULT_ASSUMPTIONS } from './types';
import type { Property, Assumptions } from './types';

/**
 * The amortization cases below are checked against published mortgage tables,
 * not against this file's own output. Getting this wrong quietly moves every
 * cash-on-cash number on the site, so it is pinned to outside values.
 */
describe('monthlyPayment', () => {
  it('matches a published table: $100k at 7% over 30 years', () => {
    expect(monthlyPayment(100_000, 7, 30)).toBeCloseTo(665.30, 1);
  });

  it('matches a published table: $200k at 6% over 30 years', () => {
    expect(monthlyPayment(200_000, 6, 30)).toBeCloseTo(1199.10, 1);
  });

  it('matches a published table: $150k at 5.5% over 15 years', () => {
    expect(monthlyPayment(150_000, 5.5, 15)).toBeCloseTo(1225.63, 1);
  });

  it('spreads principal evenly when the rate is zero', () => {
    expect(monthlyPayment(120_000, 0, 10)).toBeCloseTo(1000, 6);
  });

  it('is zero when nothing is borrowed', () => {
    expect(monthlyPayment(0, 7, 30)).toBe(0);
  });

  it('total paid exceeds principal once interest applies', () => {
    const p = monthlyPayment(100_000, 7, 30) * 360;
    expect(p).toBeGreaterThan(100_000);
    expect(p).toBeLessThan(300_000);
  });
});

const sample: Property = {
  id: 'T001', address: '1 Test St', city: 'Dallas', state: 'TX', zip: '75201',
  property_type: 'Single Family', beds: 3, baths: 2, sqft: 1500,
  year_built: 1990, lot_sqft: 6000,
  list_price: 100_000, arv_estimate: 200_000, repair_estimate: 30_000,
  rent_estimate_monthly: 2_000, days_listed: 10, status: 'Active', source: 'Test',
};

describe('analyzeFlip', () => {
  const r = analyzeFlip(sample, DEFAULT_ASSUMPTIONS);

  it('applies the 70% rule: 0.70 x 200k - 30k = 110k', () => {
    expect(r.maxOffer).toBe(110_000);
  });

  it('reports margin as ceiling minus asking price', () => {
    expect(r.margin).toBe(10_000);
    expect(r.passes).toBe(true);
  });

  it('flags a deal as failing when the asking price is above the ceiling', () => {
    const over = analyzeFlip({ ...sample, list_price: 150_000 }, DEFAULT_ASSUMPTIONS);
    expect(over.margin).toBe(-40_000);
    expect(over.passes).toBe(false);
  });

  it('charges holding cost per month, not once', () => {
    // 130k basis x 1% x 5 months
    expect(r.holdingCost).toBeCloseTo(6_500, 6);
    const longer = analyzeFlip(sample, { ...DEFAULT_ASSUMPTIONS, holdingMonths: 10 });
    expect(longer.holdingCost).toBeCloseTo(13_000, 6);
    expect(longer.profit).toBeLessThan(r.profit);
  });

  it('subtracts selling cost from ARV, not from the purchase price', () => {
    expect(r.sellingCost).toBeCloseTo(16_000, 6); // 8% of 200k
    // 200k - (100k + 30k + 6.5k) - 16k
    expect(r.profit).toBeCloseTo(47_500, 6);
  });

  it('measures ROI against cash in, so it beats the raw margin on paper', () => {
    expect(r.roiPct).toBeCloseTo((47_500 / 136_500) * 100, 6);
  });
});

describe('analyzeRental', () => {
  const r = analyzeRental(sample, DEFAULT_ASSUMPTIONS);

  it('computes NOI before debt service', () => {
    // 24k gross; 5% vacancy -> 22.8k; opex 45% of gross -> 10.8k
    expect(r.noi).toBeCloseTo(12_000, 6);
  });

  it('divides NOI by price plus repairs, not by price alone', () => {
    expect(r.capRatePct).toBeCloseTo((12_000 / 130_000) * 100, 6);
  });

  it('leaves cap rate untouched when only the loan terms change', () => {
    const cheaper = analyzeRental(sample, { ...DEFAULT_ASSUMPTIONS, mortgageRatePct: 3 });
    expect(cheaper.capRatePct).toBeCloseTo(r.capRatePct, 6);
    expect(cheaper.cashOnCashPct).toBeGreaterThan(r.cashOnCashPct);
  });

  it('counts down payment, repairs and closing as cash invested', () => {
    // 25k down + 30k repair + 3k closing
    expect(r.cashInvested).toBeCloseTo(58_000, 6);
  });

  it('drops debt service when the purchase is all cash', () => {
    const cash = analyzeRental(sample, { ...DEFAULT_ASSUMPTIONS, downPaymentPct: 1 });
    expect(cash.annualDebtService).toBe(0);
    expect(cash.annualCashFlow).toBeCloseTo(cash.noi, 6);
    expect(cash.dscr).toBe(Infinity);
  });

  it('reads the 1% rule against all-in cost', () => {
    expect(r.rentToPricePct).toBeCloseTo((2_000 / 130_000) * 100, 6);
  });

  it('calls a deal failing when rent cannot cover the loan', () => {
    const thin = analyzeRental(
      { ...sample, rent_estimate_monthly: 600 },
      DEFAULT_ASSUMPTIONS,
    );
    expect(thin.annualCashFlow).toBeLessThan(0);
    expect(thin.passes).toBe(false);
    expect(thin.dscr).toBeLessThan(1);
  });
});

describe('the two strategies disagree', () => {
  const a: Assumptions = DEFAULT_ASSUMPTIONS;
  it('ranks a strong flip below a weak one for a landlord', () => {
    // Big spread, poor rent: good flip, bad rental.
    const flipper: Property = { ...sample, arv_estimate: 260_000, rent_estimate_monthly: 900 };
    // Thin spread, strong rent: bad flip, good rental.
    const landlord: Property = { ...sample, arv_estimate: 150_000, rent_estimate_monthly: 2_400 };

    expect(analyzeFlip(flipper, a).margin).toBeGreaterThan(analyzeFlip(landlord, a).margin);
    expect(analyzeRental(landlord, a).capRatePct).toBeGreaterThan(analyzeRental(flipper, a).capRatePct);
  });
});
