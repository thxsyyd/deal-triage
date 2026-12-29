import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Assumptions, AssumptionKey, Property, Strategy } from './lib/types';
import { DEFAULT_ASSUMPTIONS } from './lib/types';
import { analyzeAll, rank, verdict, passes, failingHeading } from './lib/rank';
import type { Analyzed } from './lib/rank';
import { api } from './lib/api';
import { usd, pct, share } from './format';
import { AssumptionsPanel } from './components/AssumptionsPanel';
import type { SaveState } from './components/AssumptionsPanel';
import { Breakdown } from './components/Breakdown';
import './styles.css';

type Load = { state: 'loading' } | { state: 'error'; message: string } | { state: 'ready' };

export default function App() {
  const [properties, setProperties] = useState<Property[]>([]);
  const [assumptions, setAssumptions] = useState<Assumptions>(DEFAULT_ASSUMPTIONS);
  const [strategy, setStrategy] = useState<Strategy>('flip');
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [save, setSave] = useState<SaveState>('idle');
  const [reset, setReset] = useState<AssumptionKey[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    Promise.all([api.properties(), api.getAssumptions().catch(() => null)])
      .then(([props, saved]) => {
        if (!live) return;
        setProperties(props);
        if (saved) {
          setAssumptions(saved.assumptions);
          setReset(saved.reset ?? []);
        }
        setLoad({ state: 'ready' });
      })
      .catch((e: Error) => live && setLoad({ state: 'error', message: e.message }));
    return () => {
      live = false;
    };
  }, []);

  // Save 600 ms after the last valid edit. Each save gets a number; a response
  // that arrives after a newer save started is ignored, so the status shown
  // always belongs to the latest values.
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const seq = useRef(0);
  const changeAssumptions = useCallback((next: Assumptions) => {
    setAssumptions(next);
    setReset([]);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const mine = ++seq.current;
      setSave('saving');
      api.putAssumptions(next).then(
        () => mine === seq.current && setSave('saved'),
        () => mine === seq.current && setSave('error'),
      );
    }, 600);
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

      <AssumptionsPanel a={assumptions} strategy={strategy} onChange={changeAssumptions} save={save} reset={reset} />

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
              <Card key={x.property.id} x={x} rank={i + 1} strategy={strategy} a={assumptions} open={openId === x.property.id} onToggle={() => setOpenId(openId === x.property.id ? null : x.property.id)} />
            ))}
          </ol>
          {ranked.passing.length === 0 && <p className="status">Nothing passes with these assumptions.</p>}

          {ranked.failing.length > 0 && (
            <details className="failing">
              <summary>
                {failingHeading(ranked.failing.length, strategy, assumptions)}
                <span className="hint">closest miss first</span>
              </summary>
              <ol className="cards">
                {ranked.failing.map((x) => (
                  <Card key={x.property.id} x={x} strategy={strategy} a={assumptions} open={openId === x.property.id} onToggle={() => setOpenId(openId === x.property.id ? null : x.property.id)} />
                ))}
              </ol>
            </details>
          )}
        </main>
      )}
    </div>
  );
}

function Card({ x, rank, strategy, a, open, onToggle }: { x: Analyzed; rank?: number; strategy: Strategy; a: Assumptions; open: boolean; onToggle: () => void }) {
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

      <button className="link more" aria-expanded={open} onClick={onToggle}>
        {open ? 'Hide the math' : 'Show the math'}
      </button>
      {open && <Breakdown x={x} strategy={strategy} a={a} />}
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
