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

export type AssumptionKey = keyof Assumptions;

export interface FieldSpec {
  label: string;
  /** How the UI shows it: a share is typed as a percent (0.05 shown as 5). */
  unit: 'percent' | 'months' | 'years' | 'times';
  min: number;
  max: number;
  step: number;
  group: 'both' | 'flip' | 'rental';
  help?: string;
  integer?: true;
}

/**
 * Inclusive bounds, in stored units. Anything outside is refused, not clamped,
 * so a typo is visible. The 70% rule tops out at 85%: past that, a listing can
 * clear the ceiling and still lose money after selling and holding costs.
 */
export const FIELDS: Record<AssumptionKey, FieldSpec> = {
  purchaseClosingPct:    { label: 'Buy-side closing',        unit: 'percent', min: 0,   max: 0.2,  step: 0.005, group: 'both',   help: 'of purchase price' },
  arvRule:               { label: 'Max offer as % of ARV',   unit: 'percent', min: 0.4, max: 0.85, step: 0.01,  group: 'flip',   help: 'the 70% rule' },
  sellingCostPct:        { label: 'Selling costs',           unit: 'percent', min: 0,   max: 0.2,  step: 0.005, group: 'flip',   help: 'of ARV' },
  holdingMonths:         { label: 'Months to rehab and sell', unit: 'months', min: 0,   max: 36,   step: 1,     group: 'flip',   integer: true },
  holdingCostMonthlyPct: { label: 'Holding cost per month',  unit: 'percent', min: 0,   max: 0.05, step: 0.001, group: 'flip',   help: 'of price + repairs' },
  downPaymentPct:        { label: 'Down payment',            unit: 'percent', min: 0,   max: 1,    step: 0.05,  group: 'rental' },
  mortgageRate:          { label: 'Mortgage rate',           unit: 'percent', min: 0,   max: 0.25, step: 0.00125, group: 'rental', help: 'annual' },
  loanYears:             { label: 'Loan term',               unit: 'years',   min: 1,   max: 40,   step: 1,     group: 'rental', integer: true },
  vacancyPct:            { label: 'Vacancy',                 unit: 'percent', min: 0,   max: 0.5,  step: 0.01,  group: 'rental' },
  opexPct:               { label: 'Operating expenses',      unit: 'percent', min: 0,   max: 0.9,  step: 0.01,  group: 'rental', help: 'of gross rent' },
  minDscr:               { label: 'Lender DSCR floor',       unit: 'times',   min: 0,   max: 3,    step: 0.05,  group: 'rental' },
};

export const ASSUMPTION_KEYS = Object.keys(FIELDS) as AssumptionKey[];

/** Stored value -> what the user types, and back. */
export const toDisplay = (k: AssumptionKey, v: number) => (FIELDS[k].unit === 'percent' ? +(v * 100).toFixed(4) : v);
export const fromDisplay = (k: AssumptionKey, v: number) => (FIELDS[k].unit === 'percent' ? +(v / 100).toFixed(8) : v);

const suffix = { percent: '%', months: ' months', years: ' years', times: '×' } as const;
const shown = (k: AssumptionKey, v: number) => `${toDisplay(k, v)}${suffix[FIELDS[k].unit]}`;

/** Per-field messages in the units the user sees, e.g. "Vacancy must be between 0% and 50%". */
export function fieldErrors(a: Record<string, unknown>): Partial<Record<AssumptionKey, string>> {
  const out: Partial<Record<AssumptionKey, string>> = {};
  for (const k of ASSUMPTION_KEYS) {
    const v = a[k];
    const f = FIELDS[k];
    if (typeof v !== 'number' || !Number.isFinite(v)) out[k] = `${f.label} must be a number`;
    else if (v < f.min || v > f.max) out[k] = `${f.label} must be between ${shown(k, f.min)} and ${shown(k, f.max)}`;
    else if (f.integer && !Number.isInteger(v)) out[k] = `${f.label} must be a whole number`;
  }
  return out;
}

export function validateAssumptions(a: Assumptions): string[] {
  return Object.values(fieldErrors(a as unknown as Record<string, unknown>)) as string[];
}

export type Normalized =
  | { ok: true; value: Assumptions }
  | { ok: false; errors: string[]; fields: Partial<Record<AssumptionKey, string>> };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Untrusted input (a request body) -> a full Assumptions object. Missing keys
 * take the default, unknown keys are dropped, anything out of range is refused.
 * The API and the UI both use this, so the server never stores a value the
 * client would reject. A PUT is a full replace: send every field.
 */
export function normalizeAssumptions(input: unknown): Normalized {
  if (!isRecord(input)) return { ok: false, errors: ['assumptions must be an object'], fields: {} };
  const value = { ...DEFAULT_ASSUMPTIONS };
  for (const k of ASSUMPTION_KEYS) if (Object.prototype.hasOwnProperty.call(input, k)) value[k] = input[k] as number;
  const fields = fieldErrors(value as unknown as Record<string, unknown>);
  const errors = Object.values(fields) as string[];
  return errors.length ? { ok: false, errors, fields } : { ok: true, value };
}

/**
 * A stored row -> usable assumptions, keeping every valid field and resetting
 * only the bad ones. Used on read, so tightening a limit later resets one
 * field for an old user instead of silently wiping all eleven.
 */
export function salvageAssumptions(stored: unknown): { value: Assumptions; reset: AssumptionKey[] } {
  if (!isRecord(stored)) return { value: { ...DEFAULT_ASSUMPTIONS }, reset: [...ASSUMPTION_KEYS] };
  const value = { ...DEFAULT_ASSUMPTIONS };
  const reset: AssumptionKey[] = [];
  const bad = fieldErrors(stored);
  for (const k of ASSUMPTION_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(stored, k)) continue; // new key: default, not a reset
    if (bad[k]) reset.push(k);
    else value[k] = stored[k] as number;
  }
  return { value, reset };
}
