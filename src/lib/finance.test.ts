import { describe, it, expect } from 'vitest';
import { monthlyPayment, analyzeFlip, analyzeRental } from './finance';
import { DEFAULT_ASSUMPTIONS, validateAssumptions } from './types';
import type { Property } from './types';
import seed from '../../data/properties.json';

const A = DEFAULT_ASSUMPTIONS;
const byId = (id: string) => (seed as Property[]).find((p) => p.id === id)!;

/**
 * Amortization is pinned to published mortgage-table values, not to this
 * file's own output: a wrong payment silently moves every cash-on-cash number.
 */
describe('monthlyPayment', () => {
  it('matches a published table: $100k at 7% over 30 years', () => {
    expect(monthlyPayment(100_000, 0.07, 30)).toBeCloseTo(665.30, 2);
  });
  it('matches a published table: $200k at 6% over 30 years', () => {
    expect(monthlyPayment(200_000, 0.06, 30)).toBeCloseTo(1199.10, 2);
  });
  it('matches a published table: $150k at 5.5% over 15 years', () => {
    expect(monthlyPayment(150_000, 0.055, 15)).toBeCloseTo(1225.63, 2);
  });
  it('spreads principal evenly when the rate is zero', () => {
    expect(monthlyPayment(120_000, 0, 10)).toBeCloseTo(1000, 6);
  });
  it('is zero when nothing is borrowed', () => {
    expect(monthlyPayment(0, 0.07, 30)).toBe(0);
  });
  it('refuses a zero-year term on a real loan instead of reporting no debt', () => {
    expect(() => monthlyPayment(117_000, 0.07, 0)).toThrow(RangeError);
  });
  it('treats a vanishingly small rate as zero instead of dividing by zero', () => {
    expect(monthlyPayment(120_000, 1e-16, 10)).toBeCloseTo(1000, 6);
  });
  it('refuses a term that rounds to zero months', () => {
    expect(() => monthlyPayment(117_000, 0.07, 0.01)).toThrow(RangeError);
  });
});

// Round numbers so every figure below can be checked by hand.
const sample: Property = {
  id: 'T001', address: '1 Test St', city: 'Dallas', state: 'TX', zip: '75201',
  property_type: 'Single Family', beds: 3, baths: 2, sqft: 1500,
  year_built: 1990, lot_sqft: 6000,
  list_price: 100_000, arv_estimate: 200_000, repair_estimate: 30_000,
  rent_estimate_monthly: 2_000, days_listed: 10, status: 'Active', source: 'Test',
};

describe('analyzeFlip', () => {
  const r = analyzeFlip(sample, A);

  it('applies the 70% rule as 0.70 x ARV - repairs (not (ARV - repairs) x 0.70)', () => {
    expect(r.maxOffer).toBeCloseTo(110_000, 6);
  });
  it('reports margin as ceiling minus asking price', () => {
    expect(r.margin).toBeCloseTo(10_000, 6);
    expect(r.passes).toBe(true);
  });
  it('passes a deal priced exactly at the ceiling', () => {
    const edge = analyzeFlip({ ...sample, list_price: 110_000 }, A);
    expect(edge.margin).toBeCloseTo(0, 6);
    expect(edge.passes).toBe(true);
  });
  it('fails a deal priced one dollar over the ceiling', () => {
    expect(analyzeFlip({ ...sample, list_price: 110_001 }, A).passes).toBe(false);
  });
  it('charges buy-side closing, same as the rental side does', () => {
    expect(r.closingCost).toBeCloseTo(3_000, 6);
  });
  it('charges holding cost per month on price + repairs', () => {
    expect(r.holdingCost).toBeCloseTo(6_500, 6); // 130k x 1% x 5
    const longer = analyzeFlip(sample, { ...A, holdingMonths: 10 });
    expect(longer.holdingCost).toBeCloseTo(13_000, 6);
  });
  it('takes selling cost off ARV, not off the purchase price', () => {
    expect(r.sellingCost).toBeCloseTo(16_000, 6); // 8% of 200k
  });
  it('adds up all-in cost and profit', () => {
    expect(r.allInCost).toBeCloseTo(139_500, 6);   // 130k + 3k + 6.5k
    expect(r.profit).toBeCloseTo(44_500, 6);       // 200k - 139.5k - 16k
    expect(r.roiPct).toBeCloseTo(31.90, 2);        // 44.5k / 139.5k
  });
});

describe('analyzeRental', () => {
  const r = analyzeRental(sample, A);

  it('computes NOI before debt, with opex on gross rent', () => {
    // 24k gross; 5% vacancy -> 22.8k effective; opex 45% of gross -> 10.8k
    expect(r.operatingExpenses).toBeCloseTo(10_800, 6);
    expect(r.noi).toBeCloseTo(12_000, 6);
  });
  it('keeps opex on gross when vacancy changes', () => {
    const v = analyzeRental(sample, { ...A, vacancyPct: 0.10 });
    expect(v.operatingExpenses).toBeCloseTo(10_800, 6);
    expect(v.noi).toBeCloseTo(10_800, 6); // 21.6k - 10.8k
  });
  it('reports standard cap rate on purchase price', () => {
    expect(r.capRatePct).toBeCloseTo(12.0, 6);
  });
  it('reports yield on cost on price + repairs', () => {
    expect(r.yieldOnCostPct).toBeCloseTo(9.2308, 3);
  });
  it('finances 75% of price', () => {
    // 0.75 x 665.30 from the $100k table row
    expect(r.monthlyPayment).toBeCloseTo(498.98, 2);
  });
  it('counts down payment, repairs and closing as cash invested', () => {
    expect(r.cashInvested).toBeCloseTo(58_000, 6); // 25k + 30k + 3k
  });
  it('computes cash-on-cash against cash invested, not all-in cost', () => {
    // (12,000 - 5,987.72) / 58,000
    expect(r.cashOnCashPct).toBeCloseTo(10.366, 2);
  });
  it('computes DSCR as NOI over debt service, not cash flow over debt', () => {
    expect(r.dscr!).toBeCloseTo(2.004, 2); // 12,000 / 5,987.72
  });
  it('leaves cap rate alone when only the loan changes', () => {
    const cheap = analyzeRental(sample, { ...A, mortgageRate: 0.03 });
    expect(cheap.capRatePct).toBeCloseTo(r.capRatePct, 6);
    expect(cheap.cashOnCashPct).toBeGreaterThan(r.cashOnCashPct);
  });
  it('reports no DSCR and no debt for an all-cash purchase', () => {
    const cash = analyzeRental(sample, { ...A, downPaymentPct: 1 });
    expect(cash.annualDebtService).toBe(0);
    expect(cash.dscr).toBeNull();
    expect(cash.annualCashFlow).toBeCloseTo(cash.noi, 6);
    expect(cash.passes).toBe(true);
  });
  it('fails a deal with positive cash flow but DSCR under the lender floor', () => {
    // rent 1,200: NOI 7,200, debt 5,987.72, DSCR 1.20 < 1.25
    const thin = analyzeRental({ ...sample, rent_estimate_monthly: 1_200 }, A);
    expect(thin.annualCashFlow).toBeGreaterThan(0);
    expect(thin.dscr!).toBeLessThan(1.25);
    expect(thin.passes).toBe(false);
  });
  it('passes a deal sitting exactly on the DSCR floor', () => {
    // Exact binary arithmetic: 0% loan of 75k over 25y = 3,000/yr;
    // rent 625 -> gross 7,500, no vacancy, opex 50% -> NOI 3,750; DSCR 1.25
    const r = analyzeRental(
      { ...sample, rent_estimate_monthly: 625 },
      { ...A, mortgageRate: 0, loanYears: 25, vacancyPct: 0, opexPct: 0.5 },
    );
    expect(r.annualDebtService).toBe(3_000);
    expect(r.dscr).toBe(1.25);
    expect(r.passes).toBe(true);
  });
  it('reads the 1% rule against price + repairs, not price alone', () => {
    expect(r.rentToCostPct).toBeCloseTo(1.5385, 3); // 2,000 / 130,000
  });
  it('fails a deal where rent cannot cover the loan', () => {
    const neg = analyzeRental({ ...sample, rent_estimate_monthly: 600 }, A);
    expect(neg.annualCashFlow).toBeLessThan(0);
    expect(neg.passes).toBe(false);
  });
});

/**
 * Regression on real seed rows. Expected values come from an independent
 * script written by a second reviewer that did not import this module.
 */
describe('seed data regression', () => {
  it('P001: overpriced as a flip, solid as a rental', () => {
    const p = byId('P001');
    const f = analyzeFlip(p, A);
    expect(f.maxOffer).toBeCloseTo(152_800, 6);
    expect(f.margin).toBeCloseTo(-3_200, 6);
    expect(f.passes).toBe(false);
    const r = analyzeRental(p, A);
    expect(r.noi).toBeCloseTo(15_960, 6);
    expect(r.yieldOnCostPct).toBeCloseTo(8.82, 2);
    expect(r.monthlyPayment).toBeCloseTo(778.40, 2);
    expect(r.cashOnCashPct).toBeCloseTo(9.64, 2);
    expect(r.dscr!).toBeCloseTo(1.71, 2);
  });
  it('P021: clears both strategies', () => {
    const p = byId('P021');
    expect(analyzeFlip(p, A).margin).toBeCloseTo(36_000, 6);
    const r = analyzeRental(p, A);
    expect(r.noi).toBeCloseTo(23_040, 6);
    expect(r.cashOnCashPct).toBeCloseTo(14.67, 2);
    expect(r.dscr!).toBeCloseTo(2.036, 3);
  });
});

describe('validateAssumptions', () => {
  it('accepts the defaults', () => {
    expect(validateAssumptions(A)).toEqual([]);
  });
  it('catches a percent typed as a whole number', () => {
    expect(validateAssumptions({ ...A, vacancyPct: 5 })).toHaveLength(1);
    expect(validateAssumptions({ ...A, mortgageRate: 7 })).toHaveLength(1);
  });
  it('rejects a down payment over 100% and a zero-year loan', () => {
    expect(validateAssumptions({ ...A, downPaymentPct: 1.2, loanYears: 0 })).toHaveLength(2);
  });
  it('rejects non-numbers', () => {
    expect(validateAssumptions({ ...A, opexPct: NaN })).toHaveLength(1);
  });
});

import { normalizeAssumptions, salvageAssumptions, fieldErrors, toDisplay, fromDisplay } from './types';

describe('normalizeAssumptions', () => {
  it('fills missing keys with defaults', () => {
    const r = normalizeAssumptions({ vacancyPct: 0.08 });
    expect(r.ok && r.value).toEqual({ ...A, vacancyPct: 0.08 });
  });
  it('drops unknown keys, including prototype tricks', () => {
    const r = normalizeAssumptions(JSON.parse('{"evil": 1, "__proto__": {"x": 1}, "opexPct": 0.4}'));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(Object.keys(r.value).sort()).toEqual(Object.keys(A).sort());
      expect(r.value.opexPct).toBe(0.4);
    }
  });
  it('refuses strings that look like numbers rather than coercing them', () => {
    const r = normalizeAssumptions({ mortgageRate: '0.07' });
    expect(r.ok).toBe(false);
  });
  it('refuses out-of-range values and lists every problem', () => {
    const r = normalizeAssumptions({ vacancyPct: 5, loanYears: 0 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors).toHaveLength(2);
  });
  it('refuses non-objects', () => {
    for (const bad of [null, 'x', 3, [1, 2]]) expect(normalizeAssumptions(bad).ok).toBe(false);
  });
});

describe('field messages and display units', () => {
  it('speaks in the units the user typed', () => {
    expect(fieldErrors({ ...A, vacancyPct: 5 }).vacancyPct).toBe('Vacancy must be between 0% and 50%');
    expect(fieldErrors({ ...A, loanYears: 0 }).loanYears).toBe('Loan term must be between 1 years and 40 years');
  });
  it('wants whole months and whole years', () => {
    expect(fieldErrors({ ...A, holdingMonths: 2.5 }).holdingMonths).toBe('Months to rehab and sell must be a whole number');
    expect(fieldErrors({ ...A, loanYears: 15.5 }).loanYears).toBe('Loan term must be a whole number');
    expect(fieldErrors({ ...A, loanYears: 15 }).loanYears).toBeUndefined();
  });
  it('caps the 70% rule at 85%', () => {
    expect(fieldErrors({ ...A, arvRule: 0.9 }).arvRule).toMatch(/between 40% and 85%/);
    expect(fieldErrors({ ...A, arvRule: 0.85 }).arvRule).toBeUndefined();
  });
  it('accepts both ends of every range', () => {
    const lo = normalizeAssumptions({ ...A, downPaymentPct: 0, minDscr: 0, loanYears: 1 });
    const hi = normalizeAssumptions({ ...A, downPaymentPct: 1, minDscr: 3, loanYears: 40 });
    expect(lo.ok && hi.ok).toBe(true);
  });
  it('round-trips percent display without float drift', () => {
    expect(toDisplay('mortgageRate', 0.07)).toBe(7);
    expect(fromDisplay('mortgageRate', 7.125)).toBe(0.07125);
    expect(toDisplay('loanYears', 30)).toBe(30);
  });
});

describe('salvageAssumptions', () => {
  it('keeps valid fields and resets only the bad one', () => {
    const r = salvageAssumptions({ ...A, vacancyPct: 0.08, arvRule: 0.95 });
    expect(r.value.vacancyPct).toBe(0.08);
    expect(r.value.arvRule).toBe(A.arvRule);
    expect(r.reset).toEqual(['arvRule']);
  });
  it('fills keys an older version never stored, without calling them reset', () => {
    const { minDscr: _drop, ...old } = A;
    const r = salvageAssumptions(old);
    expect(r.value.minDscr).toBe(A.minDscr);
    expect(r.reset).toEqual([]);
  });
  it('resets everything for a row that is not an object', () => {
    expect(salvageAssumptions('junk').reset).toHaveLength(Object.keys(A).length);
  });
});
