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
 * Defaults are the rules of thumb US investors actually quote; each one is
 * shown next to the result so nothing is hidden in the code.
 */
export interface Assumptions {
  // Flip
  arvRule: number;              // 0.70  -> the "70% rule"
  sellingCostPct: number;       // 0.08  agent fees + closing, as share of ARV
  holdingMonths: number;        // 5     rehab + days to sell
  holdingCostMonthlyPct: number;// 0.01  of (price + repair), per month
  // Rental
  downPaymentPct: number;       // 0.25  investor loans rarely go below this
  mortgageRatePct: number;      // 7.0   annual, percent
  loanYears: number;            // 30
  vacancyPct: number;           // 0.05
  opexPct: number;              // 0.45  tax, insurance, mgmt, maintenance
  closingCostPct: number;       // 0.03  of purchase price, paid in cash
}

export const DEFAULT_ASSUMPTIONS: Assumptions = {
  arvRule: 0.70,
  sellingCostPct: 0.08,
  holdingMonths: 5,
  holdingCostMonthlyPct: 0.01,
  downPaymentPct: 0.25,
  mortgageRatePct: 7.0,
  loanYears: 30,
  vacancyPct: 0.05,
  opexPct: 0.45,
  closingCostPct: 0.03,
};
