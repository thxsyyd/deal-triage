import type { Assumptions, Strategy } from '../lib/types';
import type { Analyzed } from '../lib/rank';
import { dscr2 } from '../lib/finance';
import { usd, pct, share } from '../format';

type Line = { label: string; how: string; value: string; strong?: boolean; neg?: boolean };

/**
 * The full math behind a card, one line per step, each naming the formula and
 * the assumption it used, so a reviewer can check any figure by hand.
 */
export function Breakdown({ x, strategy, a }: { x: Analyzed; strategy: Strategy; a: Assumptions }) {
  const p = x.property;
  const lines: Line[] = strategy === 'flip' ? flipLines(x, a) : rentalLines(x, a);
  return (
    <div className="breakdown">
      <table>
        <tbody>
          {lines.map((l) => (
            <tr key={l.label} className={[l.strong && 'strong', l.neg && 'neg'].filter(Boolean).join(' ')}>
              <th scope="row">{l.label}</th>
              <td className="how">{l.how}</td>
              <td className="val">{l.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="fine">
        ARV {usd(p.arv_estimate)}, repairs {usd(p.repair_estimate)} and rent {usd(p.rent_estimate_monthly)}/mo are
        estimates from {p.source}, not facts. Change the assumptions above to see how the verdict moves.
      </p>
    </div>
  );
}

function flipLines({ property: p, flip: f }: Analyzed, a: Assumptions): Line[] {
  return [
    { label: 'Max offer', how: `${share(a.arvRule)} × ARV ${usd(p.arv_estimate)} − repairs ${usd(p.repair_estimate)}`, value: usd(f.maxOffer) },
    { label: 'Margin', how: `max offer − asking ${usd(p.list_price)}`, value: usd(f.margin), strong: true },
    { label: 'Buy closing', how: `${share(a.purchaseClosingPct)} × asking`, value: usd(f.closingCost) },
    { label: 'Holding', how: `${share(a.holdingCostMonthlyPct)}/mo × (asking + repairs) × ${a.holdingMonths} mo`, value: usd(f.holdingCost) },
    { label: 'All-in cost', how: 'asking + repairs + closing + holding', value: usd(f.allInCost) },
    { label: 'Selling costs', how: `${share(a.sellingCostPct)} × ARV`, value: usd(f.sellingCost) },
    { label: 'Profit', how: 'ARV − all-in − selling', value: usd(f.profit), strong: true, neg: Math.round(f.profit) < 0 },
    { label: 'ROI', how: 'profit ÷ all-in, all cash, not annualized', value: pct(f.roiPct) },
  ];
}

function rentalLines({ property: p, rental: r }: Analyzed, a: Assumptions): Line[] {
  const loan = p.list_price * (1 - a.downPaymentPct);
  return [
    { label: 'Gross rent', how: `${usd(p.rent_estimate_monthly)}/mo × 12`, value: usd(r.grossAnnualRent) },
    { label: 'Vacancy', how: `− ${share(a.vacancyPct)} of gross`, value: `−${usd(r.grossAnnualRent - r.effectiveRent)}` },
    { label: 'Operating costs', how: `− ${share(a.opexPct)} of gross: tax, insurance, management, upkeep`, value: `−${usd(r.operatingExpenses)}` },
    { label: 'NOI', how: 'net operating income, before the mortgage', value: usd(r.noi), strong: true },
    { label: 'Cap rate', how: 'NOI ÷ asking', value: pct(r.capRatePct) },
    { label: 'Yield on cost', how: 'NOI ÷ (asking + repairs)', value: pct(r.yieldOnCostPct) },
    { label: 'Mortgage', how: loan > 0 ? `${usd(loan)} at ${share(a.mortgageRate)} over ${a.loanYears}y = ${usd(r.monthlyPayment)}/mo` : 'all cash, no loan', value: `−${usd(r.annualDebtService)}` },
    { label: 'Cash flow', how: 'NOI − mortgage, per year', value: usd(r.annualCashFlow), strong: true },
    { label: 'Cash in', how: `${share(a.downPaymentPct)} down + repairs + ${share(a.purchaseClosingPct)} closing`, value: usd(r.cashInvested) },
    { label: 'Cash-on-cash', how: 'cash flow ÷ cash in', value: pct(r.cashOnCashPct), strong: true },
    { label: 'DSCR', how: `NOI ÷ mortgage; lenders want ≥ ${a.minDscr}`, value: r.dscr === null ? 'no loan' : dscr2(r.dscr).toFixed(2) },
    { label: '1% rule', how: 'monthly rent ÷ (asking + repairs)', value: pct(r.rentToCostPct, 2) },
  ];
}
