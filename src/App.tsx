import { useEffect, useMemo, useState } from 'react';
import type { Assumptions, Property, Strategy } from './lib/types';
import { DEFAULT_ASSUMPTIONS } from './lib/types';
import { analyzeAll, rank, verdict, passes } from './lib/rank';
import type { Analyzed } from './lib/rank';
import { api } from './lib/api';
import { usd, pct, share } from './format';
import './styles.css';

type Load = { state: 'loading' } | { state: 'error'; message: string } | { state: 'ready' };

export default function App() {
  const [properties, setProperties] = useState<Property[]>([]);
  const [assumptions, setAssumptions] = useState<Assumptions>(DEFAULT_ASSUMPTIONS);
  const [strategy, setStrategy] = useState<Strategy>('flip');
  const [load, setLoad] = useState<Load>({ state: 'loading' });

  useEffect(() => {
    let live = true;
    Promise.all([api.properties(), api.getAssumptions().catch(() => null)])
      .then(([props, saved]) => {
        if (!live) return;
        setProperties(props);
        if (saved) setAssumptions(saved.assumptions);
        setLoad({ state: 'ready' });
      })
      .catch((e: Error) => live && setLoad({ state: 'error', message: e.message }));
    return () => {
      live = false;
    };
  }, []);

  const ranked = useMemo(() => rank(analyzeAll(properties, assumptions), strategy), [properties, assumptions, strategy]);

  return (
    <div className="page">
      <header className="top">
        <div className="brand">
          <h1>Deal Triage</h1>
          {load.state === 'ready' && (
            <p className="tally">
              <strong>{properties.length}</strong> in · <strong>{ranked.passing.length}</strong> pass as a{' '}
              {strategy === 'flip' ? 'flip' : 'rental'}
            </p>
          )}
        </div>
        <div className="switch" role="radiogroup" aria-label="Strategy">
          {(['flip', 'rental'] as Strategy[]).map((s) => (
            <button key={s} role="radio" aria-checked={strategy === s} className={strategy === s ? 'on' : ''} onClick={() => setStrategy(s)}>
              {s === 'flip' ? 'Flip' : 'Rental'}
            </button>
          ))}
        </div>
      </header>

      <AssumptionStrip a={assumptions} strategy={strategy} />

      {load.state === 'loading' && <p className="status">Loading listings…</p>}
      {load.state === 'error' && (
        <p className="status error">
          Could not load listings: {load.message}. <button onClick={() => location.reload()}>Retry</button>
        </p>
      )}

      {load.state === 'ready' && (
        <main>
          <ol className="cards">
            {ranked.passing.map((x, i) => (
              <Card key={x.property.id} x={x} rank={i + 1} strategy={strategy} a={assumptions} />
            ))}
          </ol>
          {ranked.passing.length === 0 && <p className="status">Nothing passes with these assumptions.</p>}

          {ranked.failing.length > 0 && (
            <details className="failing">
              <summary>
                {ranked.failing.length} more {strategy === 'flip'
                  ? `don't clear the ${share(assumptions.arvRule)} rule`
                  : `lose money or miss the ${assumptions.minDscr} DSCR floor`}
                <span className="hint">closest miss first</span>
              </summary>
              <ol className="cards">
                {ranked.failing.map((x) => (
                  <Card key={x.property.id} x={x} strategy={strategy} a={assumptions} />
                ))}
              </ol>
            </details>
          )}
        </main>
      )}
    </div>
  );
}

function AssumptionStrip({ a, strategy }: { a: Assumptions; strategy: Strategy }) {
  const items =
    strategy === 'flip'
      ? [`${share(a.arvRule)} rule`, `${share(a.purchaseClosingPct)} buy closing`, `${share(a.sellingCostPct)} selling`, `${a.holdingMonths} mo hold`, `${share(a.holdingCostMonthlyPct)}/mo holding`]
      : [`${share(a.downPaymentPct)} down`, `${(a.mortgageRate * 100).toFixed(2)}% / ${a.loanYears}y`, `${share(a.vacancyPct)} vacancy`, `${share(a.opexPct)} opex`, `DSCR ≥ ${a.minDscr}`];
  return (
    <section className="strip" aria-label="Assumptions">
      <span className="strip-label">Assumptions</span>
      <span className="strip-items">{items.join(' · ')}</span>
    </section>
  );
}

function Card({ x, rank, strategy, a }: { x: Analyzed; rank?: number; strategy: Strategy; a: Assumptions }) {
  const p = x.property;
  const ok = passes(x, strategy);
  const pending = p.status === 'Pending';
  return (
    <li className={`card ${ok ? 'pass' : 'fail'}`}>
      <div className="card-head">
        {rank !== undefined && <span className="rank">{rank}</span>}
        <div className="where">
          <h2>{p.address}</h2>
          <p className="sub">
            {p.city}, {p.state} {p.zip} · {p.property_type} · {p.beds} bd / {p.baths} ba · {p.sqft.toLocaleString()} sqft
          </p>
        </div>
        <div className="price">
          {usd(p.list_price)}
          <span className="sub">asking</span>
        </div>
      </div>

      <p className={`verdict ${ok ? 'pass' : 'fail'}`}>{verdict(x, strategy, a)}</p>

      <dl className="numbers">
        {strategy === 'flip' ? (
          <>
            <Num label={`Max offer (${share(a.arvRule)} rule)`} value={usd(x.flip.maxOffer)} />
            <Num label="Profit if bought at asking" value={usd(x.flip.profit)} sub={`${pct(x.flip.roiPct)} ROI`} />
          </>
        ) : (
          <>
            <Num label="Cash flow / year" value={usd(x.rental.annualCashFlow)} sub={`on ${usd(x.rental.cashInvested)} cash in`} />
            <Num label="Cap rate" value={pct(x.rental.capRatePct)} sub="on asking price" />
          </>
        )}
      </dl>

      <p className="estimates">
        <span className="tag">estimates</span> ARV {usd(p.arv_estimate)} · repairs {usd(p.repair_estimate)} · rent {usd(p.rent_estimate_monthly)}/mo
        {pending && <span className="tag warn">Pending: likely under contract</span>}
        <span className="sub"> · {p.days_listed}d listed</span>
      </p>
    </li>
  );
}

function Num({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="num">
      <dt>{label}</dt>
      <dd>
        {value}
        {sub && <span className="sub"> {sub}</span>}
      </dd>
    </div>
  );
}
