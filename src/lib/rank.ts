import type { Property, Assumptions, Strategy } from './types';
import { analyzeFlip, analyzeRental, cents, dscr2 } from './finance';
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
export const isPending = (x: Analyzed) => x.property.status === 'Pending';

const byId = (x: Analyzed, y: Analyzed) => x.property.id.localeCompare(y.property.id);

/**
 * Passing order. Pending listings go after every available one (Daisy's call:
 * Maya has three visits and should not spend one on a house that is probably
 * under contract). Then flip by margin under the ceiling, then profit; rental
 * by cash-on-cash, then DSCR, with an all-cash buy (no DSCR) as the safest.
 */
function passingOrder(s: Strategy) {
  return (x: Analyzed, y: Analyzed) =>
    Number(isPending(x)) - Number(isPending(y)) ||
    (s === 'flip'
      ? y.flip.margin - x.flip.margin || cents(y.flip.profit) - cents(x.flip.profit)
      : y.rental.cashOnCashPct - x.rental.cashOnCashPct ||
        (y.rental.dscr ?? Infinity) - (x.rental.dscr ?? Infinity)) ||
    byId(x, y);
}

/**
 * Failing order: closest miss first. Flip fails either by asking too much
 * (margin below zero) or by losing money (profit below zero); the shortfall is
 * whichever is worse, so a house losing $89k never sorts above one $3k over.
 * Rental: highest DSCR, the gate a lender actually applies, then cash flow.
 * An all-cash buy that still loses money has no DSCR and sorts last.
 */
const flipShortfall = (x: Analyzed) => Math.min(x.flip.margin, cents(x.flip.profit));
function missOrder(s: Strategy) {
  return (x: Analyzed, y: Analyzed) =>
    (s === 'flip'
      ? flipShortfall(y) - flipShortfall(x) || y.flip.margin - x.flip.margin
      : (y.rental.dscr ?? -Infinity) - (x.rental.dscr ?? -Infinity) ||
        y.rental.annualCashFlow - x.rental.annualCashFlow) || byId(x, y);
}

export interface Ranked {
  passing: Analyzed[];
  failing: Analyzed[];
  /** Ruled out by hand, in the order they were dismissed, whatever the math says. */
  dismissed: Analyzed[];
}

/**
 * Splits the week into passing, failing and dismissed. A dismissed listing
 * leaves the ranking entirely, so rank numbers and counts only cover what is
 * still in play.
 */
export function rank(list: Analyzed[], s: Strategy, dismissedIds: readonly string[] = []): Ranked {
  const out = new Set(dismissedIds);
  const live = list.filter((x) => !out.has(x.property.id));
  const byIdMap = new Map(list.map((x) => [x.property.id, x]));
  return {
    passing: live.filter((x) => passes(x, s)).sort(passingOrder(s)),
    failing: live.filter((x) => !passes(x, s)).sort(missOrder(s)),
    dismissed: dismissedIds.map((id) => byIdMap.get(id)).filter((x): x is Analyzed => !!x),
  };
}

const usd = (n: number) => `$${Math.abs(Math.round(n)).toLocaleString('en-US')}`;
/** 0.70 -> "70%", 0.699 -> "69.9%": never round a rule the user typed. */
export const sharePct = (n: number) => `${+(n * 100).toFixed(4)}%`;

/**
 * One sentence that says why. Every branch keys off the same rounded figures
 * that `passes` uses, so the text can never contradict the verdict colour.
 */
export function verdict(x: Analyzed, s: Strategy, a: Assumptions): string {
  if (s === 'flip') {
    const f = x.flip;
    const rule = `${sharePct(a.arvRule)} ceiling`;
    if (f.margin < 0) {
      const over = `Asking ${usd(Math.min(f.margin, -1))} over the ${rule}`;
      return cents(f.profit) <= 0 ? `${over}, and loses ${usd(f.profit)} after costs` : over;
    }
    if (!f.passes) return `Under the ${rule}, but loses ${usd(f.profit)} after costs`;
    return Math.round(f.margin) === 0 ? `Asking right at the ${rule}` : `Asking ${usd(f.margin)} under the ${rule}`;
  }
  const r = x.rental;
  const cf = cents(r.annualCashFlow);
  const after = r.annualDebtService > 0 ? 'after the mortgage' : 'after operating costs';
  if (cf <= 0) {
    return Math.round(cf) === 0 ? `No cash flow ${after}` : `Loses ${usd(cf)} a year ${after}`;
  }
  // The card already shows cash-on-cash and DSCR, so a passing verdict says
  // what those numbers mean in dollars rather than repeating them.
  if (r.dscr === null) return `Clears ${usd(cf)} a year, bought with cash`;
  if (!r.passes) return `DSCR ${dscr2(r.dscr).toFixed(2)}, under the ${a.minDscr} lender floor`;
  return `Clears ${usd(cf)} a year after the mortgage`;
}

/** Heading for the collapsed section of listings that did not pass. */
export function failingHeading(n: number, s: Strategy, a: Assumptions, passing = 1): string {
  const lead = passing > 0 ? `${n} more` : `All ${n}`;
  return s === 'flip'
    ? `${lead} ask above the ${sharePct(a.arvRule)} ceiling or lose money after costs`
    : `${lead} lose money or miss the ${a.minDscr} DSCR floor`;
}
