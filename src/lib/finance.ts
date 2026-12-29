import type { Property, Assumptions } from './types';

/** Money is compared in cents so float noise (35999.99999999997) cannot flip a verdict. */
export const cents = (n: number) => Math.round(n * 100) / 100;
/** DSCR is shown to two decimals; pass/fail uses the same figure the user sees. */
export const dscr2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Monthly payment on a fully amortizing loan.
 *   M = P * [ r(1+r)^n ] / [ (1+r)^n - 1 ]
 * annualRate is a decimal (0.07). A zero rate degenerates to principal spread
 * evenly, which the formula cannot express (division by zero).
 */
export function monthlyPayment(principal: number, annualRate: number, years: number): number {
  if (principal <= 0) return 0;
  const n = Math.round(years * 12);
  if (!(n > 0)) throw new RangeError('loan term must be at least one month when money is borrowed');
  const r = annualRate / 12;
  // Below ~1e-12, 1 + r rounds to 1 in floating point and the formula divides by zero.
  if (Math.abs(r) < 1e-12) return principal / n;
  const growth = Math.pow(1 + r, n);
  return (principal * r * growth) / (growth - 1);
}

export interface FlipResult {
  /** Highest price the 70% rule allows: arvRule x ARV - repairs. */
  maxOffer: number;
  /** Ceiling minus asking price. Negative means overpriced. */
  margin: number;
  closingCost: number;
  holdingCost: number;
  sellingCost: number;
  /** Price + repairs + buy-side closing + holding: all cash sunk before the sale. */
  allInCost: number;
  profit: number;
  /** Profit over all-in cost, assuming an all-cash purchase. Not annualized. */
  roiPct: number;
  passes: boolean;
}

export function analyzeFlip(p: Property, a: Assumptions): FlipResult {
  const maxOffer = p.arv_estimate * a.arvRule - p.repair_estimate;
  const margin = cents(maxOffer - p.list_price);
  const basis = p.list_price + p.repair_estimate;
  const closingCost = p.list_price * a.purchaseClosingPct;
  const holdingCost = basis * a.holdingCostMonthlyPct * a.holdingMonths;
  const sellingCost = p.arv_estimate * a.sellingCostPct;
  const allInCost = basis + closingCost + holdingCost;
  const profit = p.arv_estimate - allInCost - sellingCost;
  return {
    maxOffer,
    margin,
    closingCost,
    holdingCost,
    sellingCost,
    allInCost,
    profit,
    roiPct: allInCost > 0 ? (profit / allInCost) * 100 : 0,
    // Profit must also be positive: a user who loosens the ceiling past ~85%
    // could otherwise "pass" a flip that loses money after costs.
    passes: margin >= 0 && cents(profit) > 0,
  };
}

export interface RentalResult {
  grossAnnualRent: number;
  effectiveRent: number;
  operatingExpenses: number;
  /** Net operating income: before any debt, by definition. */
  noi: number;
  /** Standard cap rate: NOI over purchase price. */
  capRatePct: number;
  /** NOI over price + repairs. What the deal yields on everything you put in. */
  yieldOnCostPct: number;
  monthlyPayment: number;
  annualDebtService: number;
  annualCashFlow: number;
  cashInvested: number;
  /** Annual pre-tax cash flow over cash invested (down + repairs + closing). */
  cashOnCashPct: number;
  /** NOI over debt service. null when nothing is borrowed. */
  dscr: number | null;
  /** Monthly rent over price + repairs: the "1% rule", read strictly. */
  rentToCostPct: number;
  passes: boolean;
}

export function analyzeRental(p: Property, a: Assumptions): RentalResult {
  const allIn = p.list_price + p.repair_estimate;
  const grossAnnualRent = p.rent_estimate_monthly * 12;
  const effectiveRent = grossAnnualRent * (1 - a.vacancyPct);
  // Opex on gross rent, not effective: the conservative reading, and with 5%
  // vacancy it reproduces the "50% rule" investors quote.
  const operatingExpenses = grossAnnualRent * a.opexPct;
  const noi = effectiveRent - operatingExpenses;

  const down = p.list_price * a.downPaymentPct;
  const loan = p.list_price - down;
  const pmt = monthlyPayment(loan, a.mortgageRate, a.loanYears);
  const annualDebtService = pmt * 12;
  const cashInvested = down + p.repair_estimate + p.list_price * a.purchaseClosingPct;
  const annualCashFlow = noi - annualDebtService;
  const dscr = annualDebtService > 0 ? noi / annualDebtService : null;

  return {
    grossAnnualRent,
    effectiveRent,
    operatingExpenses,
    noi,
    capRatePct: p.list_price > 0 ? (noi / p.list_price) * 100 : 0,
    yieldOnCostPct: allIn > 0 ? (noi / allIn) * 100 : 0,
    monthlyPayment: pmt,
    annualDebtService,
    annualCashFlow,
    cashInvested,
    cashOnCashPct: cashInvested > 0 ? (annualCashFlow / cashInvested) * 100 : 0,
    dscr,
    rentToCostPct: allIn > 0 ? (p.rent_estimate_monthly / allIn) * 100 : 0,
    passes: cents(annualCashFlow) > 0 && (dscr === null || dscr2(dscr) >= a.minDscr),
  };
}
