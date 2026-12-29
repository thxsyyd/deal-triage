import type { Property, Assumptions } from './types';

/**
 * Monthly payment on a fully amortizing loan.
 *   M = P * [ r(1+r)^n ] / [ (1+r)^n - 1 ]
 * r is the monthly rate, n the number of monthly payments.
 * A zero rate degenerates to principal spread evenly, which the formula
 * above cannot express (it divides by zero), so it is handled separately.
 */
export function monthlyPayment(principal: number, annualRatePct: number, years: number): number {
  if (principal <= 0) return 0;
  const n = Math.round(years * 12);
  if (n <= 0) return 0;
  const r = annualRatePct / 100 / 12;
  if (r === 0) return principal / n;
  const growth = Math.pow(1 + r, n);
  return (principal * r * growth) / (growth - 1);
}

export interface FlipResult {
  /** Highest price the 70% rule allows, given ARV and repairs. */
  maxOffer: number;
  /** How far the asking price sits below that ceiling. Negative means overpriced. */
  margin: number;
  holdingCost: number;
  sellingCost: number;
  allInCost: number;
  profit: number;
  /** Profit over cash sunk in, not over ARV. */
  roiPct: number;
  passes: boolean;
}

export function analyzeFlip(p: Property, a: Assumptions): FlipResult {
  const maxOffer = p.arv_estimate * a.arvRule - p.repair_estimate;
  const margin = maxOffer - p.list_price;
  const basis = p.list_price + p.repair_estimate;
  const holdingCost = basis * a.holdingCostMonthlyPct * a.holdingMonths;
  const sellingCost = p.arv_estimate * a.sellingCostPct;
  const allInCost = basis + holdingCost;
  const profit = p.arv_estimate - allInCost - sellingCost;
  return {
    maxOffer,
    margin,
    holdingCost,
    sellingCost,
    allInCost,
    profit,
    roiPct: allInCost > 0 ? (profit / allInCost) * 100 : 0,
    passes: margin >= 0,
  };
}

export interface RentalResult {
  grossAnnualRent: number;
  effectiveRent: number;
  operatingExpenses: number;
  /** Net operating income: before debt, by definition. */
  noi: number;
  /** NOI over total project cost (price + repairs), not over the loan. */
  capRatePct: number;
  monthlyPayment: number;
  annualDebtService: number;
  annualCashFlow: number;
  cashInvested: number;
  cashOnCashPct: number;
  /** Below 1.0 the rent does not cover the loan. */
  dscr: number;
  /** Monthly rent over all-in cost: the "1% rule". */
  rentToPricePct: number;
  passes: boolean;
}

export function analyzeRental(p: Property, a: Assumptions): RentalResult {
  const allIn = p.list_price + p.repair_estimate;
  const grossAnnualRent = p.rent_estimate_monthly * 12;
  const effectiveRent = grossAnnualRent * (1 - a.vacancyPct);
  const operatingExpenses = grossAnnualRent * a.opexPct;
  const noi = effectiveRent - operatingExpenses;

  const down = p.list_price * a.downPaymentPct;
  const loan = p.list_price - down;
  const pmt = monthlyPayment(loan, a.mortgageRatePct, a.loanYears);
  const annualDebtService = pmt * 12;
  const cashInvested = down + p.repair_estimate + p.list_price * a.closingCostPct;
  const annualCashFlow = noi - annualDebtService;

  return {
    grossAnnualRent,
    effectiveRent,
    operatingExpenses,
    noi,
    capRatePct: allIn > 0 ? (noi / allIn) * 100 : 0,
    monthlyPayment: pmt,
    annualDebtService,
    annualCashFlow,
    cashInvested,
    cashOnCashPct: cashInvested > 0 ? (annualCashFlow / cashInvested) * 100 : 0,
    dscr: annualDebtService > 0 ? noi / annualDebtService : Infinity,
    rentToPricePct: allIn > 0 ? (p.rent_estimate_monthly / allIn) * 100 : 0,
    passes: annualCashFlow > 0,
  };
}
