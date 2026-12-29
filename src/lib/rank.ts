import type { Property, Assumptions, Strategy } from './types';
import { analyzeFlip, analyzeRental } from './finance';
import type { FlipResult, RentalResult } from './finance';

export interface Analyzed {
  property: Property;
  flip: FlipResult;
  rental: RentalResult;
}

export function analyzeAll(properties: Property[], a: Assumptions): Analyzed[] {
  return properties.map((property) => ({
    property,
    flip: analyzeFlip(property, a),
    rental: analyzeRental(property, a),
  }));
}

export const passes = (x: Analyzed, s: Strategy) => (s === 'flip' ? x.flip.passes : x.rental.passes);

/**
 * Flip: margin under the ceiling, then profit. Rental: cash-on-cash, then DSCR
 * (an all-cash buy has no DSCR and sorts as the safest). Id breaks any tie so
 * the order never depends on input order.
 */
function compare(s: Strategy) {
  return (x: Analyzed, y: Analyzed) => {
    const d =
      s === 'flip'
        ? y.flip.margin - x.flip.margin || y.flip.profit - x.flip.profit
        : y.rental.cashOnCashPct - x.rental.cashOnCashPct ||
          (y.rental.dscr ?? Infinity) - (x.rental.dscr ?? Infinity);
    return d || x.property.id.localeCompare(y.property.id);
  };
}

export interface Ranked {
  passing: Analyzed[];
  /** Closest miss first, so a near-deal is the first thing she sees when she expands. */
  failing: Analyzed[];
}

export function rank(list: Analyzed[], s: Strategy): Ranked {
  const sorted = [...list].sort(compare(s));
  return { passing: sorted.filter((x) => passes(x, s)), failing: sorted.filter((x) => !passes(x, s)) };
}

const usd = (n: number) => `$${Math.round(Math.abs(n)).toLocaleString('en-US')}`;
const pct = (n: number) => `${Math.round(n * 100)}%`;

/** One sentence that says why, not just a score. */
export function verdict(x: Analyzed, s: Strategy, a: Assumptions): string {
  if (s === 'flip') {
    const m = Math.round(x.flip.margin);
    const rule = `${pct(a.arvRule)} ceiling`;
    if (m === 0) return `Asking right at the ${rule}`;
    return m > 0 ? `Asking ${usd(m)} under the ${rule}` : `Asking ${usd(m)} over the ${rule}`;
  }
  const r = x.rental;
  const coc = `${r.cashOnCashPct.toFixed(1)}% cash-on-cash`;
  if (r.annualCashFlow <= 0) return `Loses ${usd(r.annualCashFlow)} a year after the mortgage`;
  if (r.dscr === null) return `${coc}, bought with cash`;
  if (r.dscr < a.minDscr) return `DSCR ${r.dscr.toFixed(2)}, under the ${a.minDscr} lender floor`;
  return `${coc}, DSCR ${r.dscr.toFixed(2)}`;
}
