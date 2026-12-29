import { describe, it, expect } from 'vitest';
import { analyzeAll, rank, verdict, failingHeading } from './rank';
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

  it('orders rentals by cash-on-cash, with Pending listings after every available one', () => {
    expect(ids(rental.passing)).toEqual([
      'P021', 'P004', 'P024', 'P001', 'P029', 'P023', 'P027', 'P026', 'P015', 'P006', // available
      'P022', 'P028', 'P012', // Pending, still by cash-on-cash
    ]);
  });

  it('keeps a Pending flip last even though its numbers pass', () => {
    expect(ids(flip.passing).at(-1)).toBe('P022');
  });

  it('gives a flipper and a landlord different top three (one shared)', () => {
    const f = ids(flip.passing).slice(0, 3);
    const r = ids(rental.passing).slice(0, 3);
    expect(f.filter((id) => r.includes(id))).toEqual(['P021']);
  });

  it('orders failing rentals by how close they came to the DSCR floor', () => {
    const d = rental.failing.map((x) => x.rental.dscr ?? -Infinity);
    expect(d).toEqual([...d].sort((a, b) => b - a));
    // From the independent script: P017 1.207, P011 1.190, P003 1.149
    expect(ids(rental.failing).slice(0, 3)).toEqual(['P017', 'P011', 'P003']);
  });

  it('puts the closest miss first among failing flips', () => {
    const shortfall = flip.failing.map((x) => Math.min(x.flip.margin, x.flip.profit));
    expect(shortfall).toEqual([...shortfall].sort((a, b) => b - a));
    expect(shortfall.every((m) => m < 0)).toBe(true);
  });

  it('ranks a money-losing flip by its loss, not by its margin', () => {
    // Loosen the rule so some listings clear the ceiling yet lose money.
    const loose = { ...A, arvRule: 0.85, sellingCostPct: 0.15 };
    const r = rank(analyzeAll(seed as Property[], loose), 'flip');
    const s = r.failing.map((x) => Math.min(x.flip.margin, x.flip.profit));
    expect(s).toEqual([...s].sort((a, b) => b - a));
    expect(r.failing.some((x) => x.flip.margin >= 0)).toBe(true); // the case exists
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

describe('assumptions move the verdicts', () => {
  it('a lower DSCR floor lets more rentals through', () => {
    const loose = { ...A, minDscr: 1.0 };
    const n = rank(analyzeAll(seed as Property[], loose), 'rental').passing.length;
    expect(n).toBeGreaterThan(13);
  });
  it('a stricter 70% rule lets fewer flips through', () => {
    const strict = { ...A, arvRule: 0.65 };
    expect(rank(analyzeAll(seed as Property[], strict), 'flip').passing.length).toBeLessThan(8);
  });
  it('even at the loosest allowed ceiling, no passing flip loses money', () => {
    const loosest = { ...A, arvRule: 0.85 };
    for (const x of rank(analyzeAll(seed as Property[], loosest), 'flip').passing) expect(x.flip.profit).toBeGreaterThan(0);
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

  it('rental pass says what the numbers mean in dollars', () => {
    expect(verdict(by('P021'), 'rental', A)).toBe('Clears $11,723 a year after the mortgage');
  });

  it('rental fail below the lender floor names the floor', () => {
    expect(verdict(by('P007'), 'rental', A)).toBe('DSCR 1.02, under the 1.25 lender floor');
  });

  it('rental fail with negative cash flow names the yearly loss', () => {
    expect(verdict(by('P010'), 'rental', A)).toBe('Loses $3,689 a year after the mortgage');
  });

  it('a DSCR that rounds to the floor passes, and says so (no "1.15 under 1.15")', () => {
    const a = { ...A, minDscr: 1.15 };
    const [x] = analyzeAll([by('P003').property], a);
    expect(x.rental.passes).toBe(true);
    expect(verdict(x, 'rental', a)).toMatch(/^Clears \$[\d,]+ a year after the mortgage$/);
  });

  it('never says "right at" for a listing that fails by cents', () => {
    const [x] = analyzeAll([{ ...base, list_price: 110_000.4 }], A);
    expect(x.flip.passes).toBe(false);
    expect(verdict(x, 'flip', A)).toBe('Asking $1 over the 70% ceiling');
  });

  it('treats a price equal to a non-integer ceiling as passing despite float noise', () => {
    // 0.7 x 163,850 - 30,000 = 84,695 exactly on paper; in floats it is 84,694.99999999999
    const [x] = analyzeAll([{ ...base, arv_estimate: 163_850, repair_estimate: 30_000, list_price: 84_695 }], A);
    expect(x.flip.passes).toBe(true);
    expect(verdict(x, 'flip', A)).toBe('Asking right at the 70% ceiling');
  });

  it('shows a fractional ceiling as typed, not rounded', () => {
    expect(verdict(by('P001'), 'flip', { ...A, arvRule: 0.699 })).toMatch(/69\.9% ceiling$/);
    expect(verdict(by('P001'), 'flip', { ...A, arvRule: 0.6875 })).toMatch(/68\.75% ceiling$/);
  });

  it('names a flip that clears the ceiling but loses money after costs', () => {
    // A year of 2%/month holding plus 20% selling: 120k - (80k + 2.4k + 19.2k) - 24k = -5.6k
    const a = { ...A, sellingCostPct: 0.2, holdingMonths: 12, holdingCostMonthlyPct: 0.02 };
    const [x] = analyzeAll([{ ...base, arv_estimate: 120_000, repair_estimate: 0, list_price: 80_000 }], a);
    expect(x.flip.margin).toBeGreaterThan(0);
    expect(x.flip.passes).toBe(false);
    expect(verdict(x, 'flip', a)).toBe('Under the 70% ceiling, but loses $5,600 after costs');
  });

  it('names both problems when a flip is over the ceiling and loses money', () => {
    const a = { ...A, sellingCostPct: 0.2, holdingMonths: 12, holdingCostMonthlyPct: 0.02 };
    const [x] = analyzeAll([{ ...base, arv_estimate: 120_000, repair_estimate: 0, list_price: 90_000 }], a);
    // margin 84k - 90k = -6k; profit 120k - (90k + 2.7k + 21.6k) - 24k = -18.3k
    expect(verdict(x, 'flip', a)).toBe('Asking $6,000 over the 70% ceiling, and loses $18,300 after costs');
  });

  it('says "no cash flow" instead of "loses $0"', () => {
    // 0% loan of 75k over 25y = 3,000/yr; rent 500 at 50% opex, no vacancy -> NOI 3,000
    const a = { ...A, mortgageRate: 0, loanYears: 25, vacancyPct: 0, opexPct: 0.5 };
    const [x] = analyzeAll([{ ...base, rent_estimate_monthly: 500 }], a);
    expect(verdict(x, 'rental', a)).toBe('No cash flow after the mortgage');
  });

  it('an all-cash rental that loses money blames operating costs, not a mortgage', () => {
    const a = { ...A, downPaymentPct: 1, opexPct: 0.9, vacancyPct: 0.2 };
    const [x] = analyzeAll([base], a);
    expect(x.rental.passes).toBe(false);
    expect(verdict(x, 'rental', a)).toMatch(/^Loses \$[\d,]+ a year after operating costs$/);
  });

  it('an all-cash rental says so instead of showing a DSCR', () => {
    const [x] = analyzeAll([base], { ...A, downPaymentPct: 1 });
    expect(verdict(x, 'rental', { ...A, downPaymentPct: 1 })).toMatch(/^Clears \$[\d,]+ a year, bought with cash$/);
  });
});

describe('failingHeading', () => {
  it('uses the user\'s rule and floor', () => {
    expect(failingHeading(22, 'flip', { ...A, arvRule: 0.75 })).toBe('22 more ask above the 75% ceiling or lose money after costs');
    expect(failingHeading(17, 'rental', { ...A, minDscr: 1.2 })).toBe('17 more lose money or miss the 1.2 DSCR floor');
  });
  it('says "all" rather than "more" when nothing passes', () => {
    expect(failingHeading(30, 'rental', A, 0)).toBe('All 30 lose money or miss the 1.25 DSCR floor');
  });
});

describe('rental tie-break', () => {
  it('breaks equal cash-on-cash by DSCR, all-cash first', () => {
    const cashA = { ...A, downPaymentPct: 1 };
    // Same property twice under all-cash: equal CoC, both DSCR null -> id order.
    const r = rank(analyzeAll([{ ...base, id: 'B' }, { ...base, id: 'A' }], cashA), 'rental');
    expect(r.passing.map((x) => x.property.id)).toEqual(['A', 'B']);
  });
});

describe('dismissed listings', () => {
  it('leave the ranking, and the next one moves up', () => {
    const r = rank(all, 'flip', ['P021']);
    expect(ids(r.passing)).toEqual(['P023', 'P029', 'P004', 'P011', 'P017', 'P024', 'P022']);
    expect(ids(r.dismissed)).toEqual(['P021']);
  });
  it('are kept out of both strategies', () => {
    const r = rank(all, 'rental', ['P021', 'P003']);
    expect(ids(r.passing)).not.toContain('P021');
    expect(ids(r.failing)).not.toContain('P003');
    expect(r.passing.length + r.failing.length + r.dismissed.length).toBe(30);
  });
  it('keep the order they were dismissed in', () => {
    expect(ids(rank(all, 'flip', ['P010', 'P002', 'P021']).dismissed)).toEqual(['P010', 'P002', 'P021']);
  });
  it('ignore ids that are not in the week', () => {
    const r = rank(all, 'flip', ['NOPE']);
    expect(r.dismissed).toEqual([]);
    expect(r.passing).toHaveLength(8);
  });
});
