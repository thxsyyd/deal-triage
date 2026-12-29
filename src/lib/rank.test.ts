import { describe, it, expect } from 'vitest';
import { analyzeAll, rank, verdict } from './rank';
import { DEFAULT_ASSUMPTIONS as A } from './types';
import type { Property } from './types';
import seed from '../../data/properties.json';

/**
 * Expected ids and counts come from a separate Python script that re-derives
 * the math without importing this code (kept in the AI log), so these tests
 * check the module against an outside answer rather than against itself.
 */
const all = analyzeAll(seed as Property[], A);
const ids = (xs: { property: Property }[]) => xs.map((x) => x.property.id);

describe('rank on seed data', () => {
  const flip = rank(all, 'flip');
  const rental = rank(all, 'rental');

  it('passes 8 listings as flips and 13 as rentals', () => {
    expect(flip.passing).toHaveLength(8);
    expect(rental.passing).toHaveLength(13);
    expect(flip.passing.length + flip.failing.length).toBe(30);
  });

  it('orders flips by margin under the ceiling', () => {
    expect(ids(flip.passing)).toEqual(['P021', 'P023', 'P029', 'P004', 'P011', 'P017', 'P024', 'P022']);
  });

  it('orders rentals by cash-on-cash', () => {
    expect(ids(rental.passing).slice(0, 5)).toEqual(['P021', 'P004', 'P022', 'P024', 'P001']);
  });

  it('gives a flipper and a landlord different top three (one shared)', () => {
    const f = ids(flip.passing).slice(0, 3);
    const r = ids(rental.passing).slice(0, 3);
    expect(f.filter((id) => r.includes(id))).toEqual(['P021']);
  });

  it('puts the closest miss first among failing flips', () => {
    const margins = flip.failing.map((x) => x.flip.margin);
    expect(margins).toEqual([...margins].sort((a, b) => b - a));
    expect(margins.every((m) => m < 0)).toBe(true);
  });

  it('does not depend on input order', () => {
    const shuffled = [...all].reverse();
    expect(ids(rank(shuffled, 'rental').passing)).toEqual(ids(rental.passing));
  });
});

const base: Property = {
  id: 'X', address: '', city: '', state: 'TX', zip: '', property_type: 'Single Family',
  beds: 3, baths: 2, sqft: 1500, year_built: 1990, lot_sqft: 6000,
  list_price: 100_000, arv_estimate: 200_000, repair_estimate: 30_000,
  rent_estimate_monthly: 2_000, days_listed: 10, status: 'Active', source: '',
};

describe('rank tie-breaks', () => {
  it('breaks an equal flip margin by profit, then by id', () => {
    // Same margin (ARV x 0.7 - repair - price = 10k); B has higher ARV so more profit.
    const a = { ...base, id: 'A' };
    const b = { ...base, id: 'B', arv_estimate: 210_000, repair_estimate: 37_000 };
    const c = { ...base, id: 'C' };
    const r = rank(analyzeAll([c, a, b], A), 'flip');
    expect(ids(r.passing)).toEqual(['B', 'A', 'C']);
  });
});

describe('verdict text', () => {
  const by = (id: string) => all.find((x) => x.property.id === id)!;

  it('flip pass and fail name the dollar gap to the ceiling', () => {
    expect(verdict(by('P021'), 'flip', A)).toBe('Asking $36,000 under the 70% ceiling');
    expect(verdict(by('P001'), 'flip', A)).toBe('Asking $3,200 over the 70% ceiling');
  });

  it('follows the ceiling the user set, not a hard-coded 70%', () => {
    expect(verdict(by('P021'), 'flip', { ...A, arvRule: 0.75 })).toMatch(/under the 75% ceiling$/);
  });

  it('says exactly-at-ceiling in words', () => {
    const [x] = analyzeAll([{ ...base, list_price: 110_000 }], A);
    expect(verdict(x, 'flip', A)).toBe('Asking right at the 70% ceiling');
  });

  it('rental pass shows cash-on-cash and DSCR', () => {
    expect(verdict(by('P021'), 'rental', A)).toBe('14.7% cash-on-cash, DSCR 2.04');
  });

  it('rental fail below the lender floor names the floor', () => {
    expect(verdict(by('P007'), 'rental', A)).toBe('DSCR 1.02, under the 1.25 lender floor');
  });

  it('rental fail with negative cash flow names the yearly loss', () => {
    expect(verdict(by('P010'), 'rental', A)).toBe('Loses $3,689 a year after the mortgage');
  });

  it('an all-cash rental says so instead of showing a DSCR', () => {
    const [x] = analyzeAll([base], { ...A, downPaymentPct: 1 });
    expect(verdict(x, 'rental', { ...A, downPaymentPct: 1 })).toMatch(/cash-on-cash, bought with cash$/);
  });
});
