import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Assumptions, AssumptionKey, Property, Strategy } from './lib/types';
import { DEFAULT_ASSUMPTIONS, normalizeAssumptions } from './lib/types';
import { analyzeAll, rank, verdict, passes, failingHeading } from './lib/rank';
import { dscr2 } from './lib/finance';
import type { Analyzed } from './lib/rank';
import { api } from './lib/api';
import { usd, pct, share } from './format';
import { AssumptionsPanel } from './components/AssumptionsPanel';
import { createSaver } from './lib/saver';
import type { SaveState } from './lib/saver';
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
  const [toast, setToast] = useState<Toast | null>(null);
  const say = useCallback((text: string, action?: Toast['action']) => setToast({ text, action, at: Date.now() }), []);
  const [locked, setLocked] = useState<string | null>(null);
  const [failingOpen, setFailingOpen] = useState(false);
  const [picksFailed, setPicksFailed] = useState(false);
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [dismissFailed, setDismissFailed] = useState(false);
  const [dismissedOpen, setDismissedOpen] = useState(false);

  // Ordered, debounced saves (see lib/saver.ts). A pending edit is flushed with
  // keepalive when the page is hidden, so "change one, refresh" never loses it.
  const saver = useMemo(
    () => createSaver<Assumptions>((value, { keepalive }) => api.putAssumptions(value, { keepalive }), setSave),
    [],
  );
  const latestAssumptions = useRef(assumptions);
  latestAssumptions.current = assumptions;
  useEffect(() => {
    const flush = () => {
      saver.flush(true);
      if (saver.busy) stashUnsaved(latestAssumptions.current);
    };
    const onHide = () => document.visibilityState === 'hidden' && flush();
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [saver]);
  useEffect(() => {
    let live = true;
    Promise.all([
      api.properties(),
      api.getAssumptions().catch(() => null),
      api.shortlist().catch(() => null),
      api.dismissed().catch(() => null),
    ])
      .then(([props, saved, list, gone]) => {
        if (!live) return;
        setProperties(props);
        if (gone) setDismissed(gone);
        else setDismissFailed(true);
        if (list) setPicks(list);
        else setPicksFailed(true); // starring now would show a count that does not match the server
        const unsaved = takeUnsaved();
        if (saved && unsaved) {
          // The page was left mid-save; the keepalive request may land after this
          // read. Trust the last edit and save it again.
          setAssumptions(unsaved);
          saver.schedule(unsaved);
        } else if (saved) {
          setAssumptions(saved.assumptions);
          setReset(saved.reset ?? []);
        } else {
          // Editing now would PUT defaults over whatever is stored. Show defaults, but read-only.
          setLocked('Could not load your saved assumptions, so these are the defaults and editing is paused. Reload to try again.');
        }
        setLoad({ state: 'ready' });
      })
      .catch((e: Error) => live && setLoad({ state: 'error', message: e.message }));
    return () => {
      live = false;
    };
  }, [saver]);

  const changeAssumptions = useCallback(
    (next: Assumptions) => {
      setAssumptions(next);
      setReset([]);
      saver.schedule(next);
    },
    [saver],
  );

  // Operations on one listing run in order, so a note save still in flight can
  // never land after a removal and bring the pick back.
  const queues = useRef(new Map<string, Promise<unknown>>());
  const enqueue = useCallback(<T,>(id: string, fn: () => Promise<T>): Promise<T> => {
    const run = (queues.current.get(id) ?? Promise.resolve()).catch(() => {}).then(fn);
    queues.current.set(id, run);
    return run;
  }, []);
  const picksRef = useRef(picks);
  picksRef.current = picks;

  // Optimistic: the star flips at once and rolls back if the server refuses.
  const togglePick = useCallback(
    (x: Analyzed) => {
      if (picksFailed) return;
      const id = x.property.id;
      const before = picksRef.current;
      if (before.some((p) => p.property_id === id)) {
        setPicks(before.filter((p) => p.property_id !== id));
        enqueue(id, () => api.removeFromShortlist(id)).catch(() => {
          setPicks((ps) => (ps.some((p) => p.property_id === id) ? ps : [...ps, before.find((p) => p.property_id === id)!]));
          say('Could not remove it. Try again.');
        });
        return;
      }
      const item: ShortlistItem = { property_id: id, strategy, note: '', created_at: new Date().toISOString() };
      const next = [...before, item];
      setPicks(next);
      if (next.length > VISIT_GOAL) say(`${next.length} picked. You planned to visit ${VISIT_GOAL}.`);
      enqueue(id, () => api.addToShortlist(id, strategy)).catch(() => {
        setPicks((ps) => ps.filter((p) => p.property_id !== id));
        say('Could not save that pick. Try again.');
      });
    },
    [strategy, picksFailed, enqueue],
  );

  // Reads the latest picks through a ref: the drawer may call this from an
  // unmount cleanup holding an old closure, after the pick was removed.
  const saveNote = useCallback(
    async (id: string, note: string, keepalive = false) => {
      const item = picksRef.current.find((p) => p.property_id === id);
      if (!item) return;
      await enqueue<unknown>(id, () => {
        if (!picksRef.current.some((p) => p.property_id === id)) return Promise.resolve();
        return api.addToShortlist(id, item.strategy, note, { keepalive });
      });
      setPicks((ps) => ps.map((p) => (p.property_id === id ? { ...p, note } : p)));
    },
    [enqueue],
  );
  const dismissedRef = useRef(dismissed);
  dismissedRef.current = dismissed;

  const restore = useCallback(
    (id: string) => {
      setDismissed((d) => d.filter((x) => x !== id));
      enqueue(`d:${id}`, () => api.undismiss(id)).catch(() => {
        setDismissed((d) => (d.includes(id) ? d : [...d, id]));
        say('Could not restore it. Try again.');
      });
    },
    [enqueue, say],
  );

  // "Not for me": out of the ranking whatever the math says, stored per browser.
  // A dismissed pick also leaves the shortlist; Undo restores the dismissal.
  const dismiss = useCallback(
    (x: Analyzed) => {
      if (dismissFailed) return;
      const id = x.property.id;
      if (dismissedRef.current.includes(id)) return;
      setDismissed((d) => [...d, id]);
      if (openId === id) setOpenId(null);
      const pick = picksRef.current.find((p) => p.property_id === id);
      const wasPicked = !!pick;
      if (pick) {
        setPicks((ps) => ps.filter((p) => p.property_id !== id));
        enqueue(id, () => api.removeFromShortlist(id)).catch(() => {});
      }
      enqueue(`d:${id}`, () => api.dismiss(id)).catch(() => {
        setDismissed((d) => d.filter((v) => v !== id));
        say('Could not dismiss it. Try again.');
      });
      say(`${x.property.address} dismissed${wasPicked ? ' and taken off your shortlist' : ''}.`, {
        label: 'Undo',
        run: () => {
          restore(id);
          // Undo means undo all of it: the pick comes back with its strategy and note.
          if (pick) {
            setPicks((ps) => (ps.some((p) => p.property_id === id) ? ps : [...ps, pick]));
            enqueue(id, () => api.addToShortlist(id, pick.strategy, pick.note)).catch(() => {
              setPicks((ps) => ps.filter((p) => p.property_id !== id));
              say('Could not put it back on your shortlist. Star it again.');
            });
          }
        },
      });
    },
    [dismissFailed, openId, enqueue, say, restore],
  );

  const closeList = useCallback(() => setShowList(false), []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.action ? 7000 : 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const picked = useMemo(() => new Set(picks.map((p) => p.property_id)), [picks]);

  const ranked = useMemo(
    () => rank(analyzeAll(properties, assumptions), strategy, dismissed),
    [properties, assumptions, strategy, dismissed],
  );

  // A card the user opened stays visible: if a strategy switch or an edit moves
  // it into the failing section, that section opens.
  // A strategy switch that moves the open card into the failing section opens
  // that section and scrolls to the card. An edit to an assumption only opens
  // the section: scrolling then would carry the input the user is typing in
  // off screen.
  const wasFailing = useRef(false);
  const lastStrategy = useRef(strategy);
  const [scrollTo, setScrollTo] = useState<string | null>(null);
  useEffect(() => {
    const failing = !!openId && ranked.failing.some((x) => x.property.id === openId);
    if (failing && !wasFailing.current) {
      setFailingOpen(true);
      if (lastStrategy.current !== strategy) setScrollTo(openId);
    }
    wasFailing.current = failing;
    lastStrategy.current = strategy;
  }, [openId, ranked, strategy]);
  // Runs after the render in which <details> is open, so the card exists to scroll to.
  useEffect(() => {
    if (!scrollTo || !failingOpen) return;
    document.getElementById(`card-${scrollTo}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    setScrollTo(null);
  }, [scrollTo, failingOpen]);

  const analyzedById = useMemo(
    () => new Map([...ranked.passing, ...ranked.failing, ...ranked.dismissed].map((x) => [x.property.id, x])),
    [ranked],
  );
  const cardProps = (x: Analyzed) => ({
    x, strategy, a: assumptions,
    open: openId === x.property.id,
    onToggle: () => setOpenId(openId === x.property.id ? null : x.property.id),
    picked: picked.has(x.property.id),
    onPick: () => togglePick(x),
    pickDisabled: picksFailed,
    onDismiss: () => dismiss(x),
    dismissDisabled: dismissFailed,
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
              {ranked.dismissed.length > 0 && <> · {ranked.dismissed.length} dismissed</>}
            </p>
          )}
        </div>
        <button className={`pill ${picks.length > VISIT_GOAL ? 'over' : ''}`} onClick={() => setShowList(true)} aria-haspopup="dialog">
          ★ Shortlist {picksFailed ? <span className="sub">unavailable</span> : <><strong>{picks.length}</strong><span className="sub">/{VISIT_GOAL}</span></>}
        </button>
        <div className="switch" role="group" aria-label="Strategy">
          {(['flip', 'rental'] as Strategy[]).map((s) => (
            <button key={s} aria-pressed={strategy === s} className={strategy === s ? 'on' : ''} onClick={() => setStrategy(s)}>
              {s === 'flip' ? 'Flip' : 'Rental'}
            </button>
          ))}
        </div>
      </header>

      {load.state === 'ready' ? (
        <AssumptionsPanel a={assumptions} strategy={strategy} onChange={changeAssumptions} save={save} reset={reset} locked={locked} />
      ) : (
        <section className="strip" aria-hidden="true"><span className="strip-label">Assumptions</span></section>
      )}

      {picksFailed && <p className="notice banner">Your shortlist could not be loaded, so starring is paused. Reload to try again.</p>}
      {dismissFailed && <p className="notice banner">Your dismissed listings could not be loaded, so dismissing is paused. Reload to try again.</p>}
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
            <details className="failing" open={failingOpen} onToggle={(e) => setFailingOpen((e.target as HTMLDetailsElement).open)}>
              <summary>
                {failingHeading(ranked.failing.length, strategy, assumptions, ranked.passing.length)}
                <span className="hint">closest miss first</span>
              </summary>
              <ol className="cards">
                {ranked.failing.map((x) => (
                  <Card key={x.property.id} {...cardProps(x)} />
                ))}
              </ol>
            </details>
          )}

          {ranked.dismissed.length > 0 && (
            <details className="failing dismissed" open={dismissedOpen} onToggle={(e) => setDismissedOpen((e.target as HTMLDetailsElement).open)}>
              <summary>
                {ranked.dismissed.length} dismissed by you
                <span className="hint">kept out of the ranking; restore any time</span>
              </summary>
              <ol className="cards">
                {ranked.dismissed.map((x) => (
                  <li key={x.property.id} className="card gone">
                    <div className="gone-row">
                      <div>
                        <strong>{x.property.address}</strong>
                        <span className="sub"> {x.property.city} · {usd(x.property.list_price)}</span>
                        <p className="sub gone-verdict">{verdict(x, strategy, assumptions)}</p>
                      </div>
                      <button className="link" onClick={() => restore(x.property.id)} aria-label={`Restore ${x.property.address}`}>
                        Restore
                      </button>
                    </div>
                  </li>
                ))}
              </ol>
            </details>
          )}
        </main>
      )}

      {toast && (
        <div className="toast" role="status">
          {toast.text}
          {toast.action && (
            <button className="toast-action" onClick={() => { toast.action!.run(); setToast(null); }}>
              {toast.action.label}
            </button>
          )}
        </div>
      )}
      {showList && (
        <Shortlist
          items={picks}
          byId={analyzedById}
          a={assumptions}
          onClose={closeList}
          onRemove={(id) => { const x = analyzedById.get(id); if (x) togglePick(x); }}
          onNote={saveNote}
          failed={picksFailed}
        />
      )}
    </div>
  );
}

function Card({ x, rank, strategy, a, open, onToggle, picked, onPick, pickDisabled, onDismiss, dismissDisabled }: {
  x: Analyzed; rank?: number; strategy: Strategy; a: Assumptions;
  open: boolean; onToggle: () => void; picked: boolean; onPick: () => void; pickDisabled: boolean;
  onDismiss: () => void; dismissDisabled: boolean;
}) {
  const p = x.property;
  const ok = passes(x, strategy);
  const pending = p.status === 'Pending';
  return (
    <li id={`card-${p.id}`} className={`card ${ok ? 'pass' : 'fail'}`}>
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
        <button className={`star ${picked ? 'on' : ''}`} aria-pressed={picked} onClick={onPick} disabled={pickDisabled}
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
            <Num label="Cash-on-cash" value={pct(x.rental.cashOnCashPct)} sub={`${usd(x.rental.annualCashFlow)}/yr on ${usd(x.rental.cashInvested)} in`} />
            <Num label="DSCR" value={x.rental.dscr === null ? 'no loan' : dscr2(x.rental.dscr).toFixed(2)} sub={`lender floor ${a.minDscr}`} />
          </>
        )}
      </dl>

      <p className="estimates">
        <span className="tag">estimates</span> ARV {usd(p.arv_estimate)} · repairs {usd(p.repair_estimate)} · rent {usd(p.rent_estimate_monthly)}/mo
        {pending && <span className="tag warn">Pending: likely under contract</span>}
        <span className="sub"> · {p.days_listed}d listed</span>
      </p>

      <div className="card-actions">
        <button className="link more" aria-expanded={open} onClick={onToggle} aria-label={`${open ? 'Hide' : 'Show'} the math for ${p.address}`}>
          {open ? 'Hide the math' : 'Show the math'}
        </button>
        <button className="link quiet" onClick={onDismiss} disabled={dismissDisabled} aria-label={`Not for me: dismiss ${p.address}`}>
          Not for me
        </button>
      </div>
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

const UNSAVED = 'deal-triage:unsaved-assumptions';
/** Called on page hide while a save is still in flight. */
function stashUnsaved(a: Assumptions) {
  try { sessionStorage.setItem(UNSAVED, JSON.stringify(a)); } catch { /* storage blocked */ }
}
/** Read once on load; only a valid object is trusted. */
function takeUnsaved(): Assumptions | null {
  try {
    const raw = sessionStorage.getItem(UNSAVED);
    sessionStorage.removeItem(UNSAVED);
    if (!raw) return null;
    const n = normalizeAssumptions(JSON.parse(raw));
    return n.ok ? n.value : null;
  } catch {
    return null;
  }
}

type Toast = { text: string; action?: { label: string; run: () => void }; at: number };
