export interface Property {
  id: string;
  address: string;
  city: string;
  state: string;
  zip: string;
  property_type: string;
  beds: number;
  baths: number;
  sqft: number;
  year_built: number;
  lot_sqft: number;
  list_price: number;
  arv_estimate: number;
  repair_estimate: number;
  rent_estimate_monthly: number;
  days_listed: number;
  status: string;
  source: string;
}

export type Strategy = 'flip' | 'rental';

/**
 * Every number the user is allowed to disagree with lives here.
 * All rates are decimals: 0.07 means 7%. The UI converts for display.
 */
export interface Assumptions {
  // Both strategies
  purchaseClosingPct: number;   // 0.03 of purchase price, paid in cash
  // Flip
  arvRule: number;              // 0.70, the "70% rule"
  sellingCostPct: number;       // 0.08 of ARV: agent fees + seller closing
  holdingMonths: number;        // 5, rehab plus time to sell
  holdingCostMonthlyPct: number;// 0.01 of (price + repair), per month
  // Rental
  downPaymentPct: number;       // 0.25, investor loans rarely go lower
  mortgageRate: number;         // 0.07 annual
  loanYears: number;            // 30
  vacancyPct: number;           // 0.05
  opexPct: number;              // 0.45 of gross rent: tax, insurance, mgmt, upkeep
  minDscr: number;              // 1.25, a typical lender floor
}

export const DEFAULT_ASSUMPTIONS: Assumptions = {
  purchaseClosingPct: 0.03,
  arvRule: 0.70,
  sellingCostPct: 0.08,
  holdingMonths: 5,
  holdingCostMonthlyPct: 0.01,
  downPaymentPct: 0.25,
  mortgageRate: 0.07,
  loanYears: 30,
  vacancyPct: 0.05,
  opexPct: 0.45,
  minDscr: 1.25,
};

/** Inclusive bounds. Anything outside is rejected, not clamped, so a typo is visible. */
export const ASSUMPTION_LIMITS: Record<keyof Assumptions, [number, number]> = {
  purchaseClosingPct: [0, 0.2],
  arvRule: [0.4, 1],
  sellingCostPct: [0, 0.2],
  holdingMonths: [0, 36],
  holdingCostMonthlyPct: [0, 0.05],
  downPaymentPct: [0, 1],
  mortgageRate: [0, 0.25],
  loanYears: [1, 40],
  vacancyPct: [0, 0.5],
  opexPct: [0, 0.9],
  minDscr: [0, 3],
};

export function validateAssumptions(a: Assumptions): string[] {
  const errors: string[] = [];
  for (const key of Object.keys(ASSUMPTION_LIMITS) as (keyof Assumptions)[]) {
    const v = a[key];
    const [lo, hi] = ASSUMPTION_LIMITS[key];
    if (typeof v !== 'number' || !Number.isFinite(v)) errors.push(`${key} must be a number`);
    else if (v < lo || v > hi) errors.push(`${key} must be between ${lo} and ${hi}`);
  }
  return errors;
}

export type Normalized =
  | { ok: true; value: Assumptions }
  | { ok: false; errors: string[] };

/**
 * Turn untrusted input (a request body, a stored row) into a full Assumptions
 * object. Missing keys take the default, unknown keys are dropped, and anything
 * out of range is refused rather than clamped. The API and the UI both call
 * this, so the server never stores a value the client would reject.
 */
export function normalizeAssumptions(input: unknown): Normalized {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return { ok: false, errors: ['assumptions must be an object'] };
  }
  const src = input as Record<string, unknown>;
  const value = { ...DEFAULT_ASSUMPTIONS };
  for (const key of Object.keys(DEFAULT_ASSUMPTIONS) as (keyof Assumptions)[]) {
    if (Object.prototype.hasOwnProperty.call(src, key)) value[key] = src[key] as number;
  }
  const errors = validateAssumptions(value);
  return errors.length ? { ok: false, errors } : { ok: true, value };
}
