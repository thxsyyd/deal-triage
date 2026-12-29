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
import { Shortlist, VISIT_GOAL } from './components/Shortlist';
import type { ShortlistItem } from './lib/api';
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
  const [picks, setPicks] = useState<ShortlistItem[]>([]);
  const [showList, setShowList] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    Promise.all([api.properties(), api.getAssumptions().catch(() => null), api.shortlist().catch(() => [])])
      .then(([props, saved, list]) => {
        if (!live) return;
        setProperties(props);
        setPicks(list);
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

  // Optimistic: the star flips at once and rolls back if the server refuses.
  const togglePick = useCallback(
    (x: Analyzed) => {
      const id = x.property.id;
      const had = picks.some((p) => p.property_id === id);
      if (had) {
        setPicks((ps) => ps.filter((p) => p.property_id !== id));
        api.removeFromShortlist(id).catch(() => {
          setPicks(picks);
          setToast('Could not remove it. Try again.');
        });
        return;
      }
      const item: ShortlistItem = { property_id: id, strategy, note: '', created_at: new Date().toISOString() };
      const next = [...picks, item];
      setPicks(next);
      if (next.length > VISIT_GOAL) setToast(`${next.length} picked. You planned to visit ${VISIT_GOAL}.`);
      api.addToShortlist(id, strategy).catch(() => {
        setPicks((ps) => ps.filter((p) => p.property_id !== id));
        setToast('Could not save that pick. Try again.');
      });
    },
    [picks, strategy],
  );

  const saveNote = useCallback(
    async (id: string, note: string) => {
      const item = picks.find((p) => p.property_id === id);
      if (!item) return;
      await api.addToShortlist(id, item.strategy, note);
      setPicks((ps) => ps.map((p) => (p.property_id === id ? { ...p, note } : p)));
    },
    [picks],
  );

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const picked = useMemo(() => new Set(picks.map((p) => p.property_id)), [picks]);

  const ranked = useMemo(() => rank(analyzeAll(properties, assumptions), strategy), [properties, assumptions, strategy]);

  const analyzedById = useMemo(() => new Map([...ranked.passing, ...ranked.failing].map((x) => [x.property.id, x])), [ranked]);
  const cardProps = (x: Analyzed) => ({
    x, strategy, a: assumptions,
    open: openId === x.property.id,
    onToggle: () => setOpenId(openId === x.property.id ? null : x.property.id),
    picked: picked.has(x.property.id),
    onPick: () => togglePick(x),
  });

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
        <button className={`pill ${picks.length > VISIT_GOAL ? 'over' : ''}`} onClick={() => setShowList(true)} aria-haspopup="dialog">
          ★ Shortlist <strong>{picks.length}</strong>
          <span className="sub">/{VISIT_GOAL}</span>
        </button>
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
              <Card key={x.property.id} rank={i + 1} {...cardProps(x)} />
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
                  <Card key={x.property.id} {...cardProps(x)} />
                ))}
              </ol>
            </details>
          )}
        </main>
      )}

      {toast && <div className="toast" role="status">{toast}</div>}
      {showList && (
        <Shortlist
          items={picks}
          byId={analyzedById}
          a={assumptions}
          onClose={() => setShowList(false)}
          onRemove={(id) => { const x = analyzedById.get(id); if (x) togglePick(x); }}
          onNote={saveNote}
        />
      )}
    </div>
  );
}

function Card({ x, rank, strategy, a, open, onToggle, picked, onPick }: {
  x: Analyzed; rank?: number; strategy: Strategy; a: Assumptions;
  open: boolean; onToggle: () => void; picked: boolean; onPick: () => void;
}) {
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
        <button className={`star ${picked ? 'on' : ''}`} aria-pressed={picked} onClick={onPick}
          aria-label={picked ? `Remove ${p.address} from shortlist` : `Add ${p.address} to shortlist`}>
          {picked ? '★' : '☆'}
        </button>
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
