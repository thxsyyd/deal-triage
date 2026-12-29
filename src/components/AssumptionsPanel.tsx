import { useEffect, useRef, useState } from 'react';
import type { Assumptions, AssumptionKey, Strategy } from '../lib/types';
import { ASSUMPTION_KEYS, DEFAULT_ASSUMPTIONS, FIELDS, fieldErrors, fromDisplay, toDisplay } from '../lib/types';
import { share } from '../format';

export type SaveState = 'idle' | 'saving' | 'saved' | 'error';

const unitLabel = { percent: '%', months: 'mo', years: 'yr', times: '×' } as const;

/**
 * Collapsed: a one-line summary. Open: every field for the current strategy.
 * A field updates the numbers as soon as it holds a valid value; an invalid
 * value shows why and changes nothing.
 */
export function AssumptionsPanel({
  a, strategy, onChange, save, reset,
}: {
  a: Assumptions;
  strategy: Strategy;
  onChange: (next: Assumptions) => void;
  save: SaveState;
  reset: AssumptionKey[];
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Partial<Record<AssumptionKey, string>>>({});
  const [errors, setErrors] = useState<Partial<Record<AssumptionKey, string>>>({});

  // When values change from outside (load, reset), drop stale drafts.
  const last = useRef(a);
  useEffect(() => {
    if (last.current !== a) setDraft((d) => Object.fromEntries(Object.entries(d).filter(([k]) => errors[k as AssumptionKey])));
    last.current = a;
  }, [a, errors]);

  const keys = ASSUMPTION_KEYS.filter((k) => FIELDS[k].group === strategy || FIELDS[k].group === 'both');

  function edit(k: AssumptionKey, text: string) {
    setDraft((d) => ({ ...d, [k]: text }));
    const n = Number(text);
    const next = { ...a, [k]: text.trim() === '' ? NaN : fromDisplay(k, n) };
    const err = fieldErrors(next as unknown as Record<string, unknown>)[k];
    setErrors((e) => ({ ...e, [k]: err }));
    if (!err) onChange(next);
  }

  const summary =
    strategy === 'flip'
      ? [`${share(a.arvRule)} rule`, `${share(a.purchaseClosingPct)} buy closing`, `${share(a.sellingCostPct)} selling`, `${a.holdingMonths} mo hold`, `${share(a.holdingCostMonthlyPct)}/mo holding`]
      : [`${share(a.downPaymentPct)} down`, `${(a.mortgageRate * 100).toFixed(2)}% / ${a.loanYears}y`, `${share(a.vacancyPct)} vacancy`, `${share(a.opexPct)} opex`, `DSCR ≥ ${a.minDscr}`];
  const changed = ASSUMPTION_KEYS.some((k) => a[k] !== DEFAULT_ASSUMPTIONS[k]);

  return (
    <section className="strip" aria-label="Assumptions">
      <div className="strip-row">
        <span className="strip-label">Assumptions</span>
        <span className="strip-items">{summary.join(' · ')}</span>
        <span className={`save ${save}`} aria-live="polite">
          {save === 'saving' ? 'Saving…' : save === 'saved' ? 'Saved' : save === 'error' ? 'Not saved, will retry on next change' : ''}
        </span>
        <button className="link" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? 'Done' : 'Edit'}
        </button>
      </div>
      {reset.length > 0 && (
        <p className="notice">Some saved values were out of range and went back to defaults: {reset.map((k) => FIELDS[k].label).join(', ')}.</p>
      )}
      {open && (
        <div className="fields">
          {keys.map((k) => {
            const f = FIELDS[k];
            const id = `f-${k}`;
            return (
              <div className={`field ${errors[k] ? 'bad' : ''}`} key={k}>
                <label htmlFor={id}>
                  {f.label}
                  {f.help && <span className="sub"> {f.help}</span>}
                </label>
                <div className="input">
                  <input
                    id={id}
                    type="number"
                    inputMode="decimal"
                    step={f.unit === 'percent' ? +(f.step * 100).toFixed(4) : f.step}
                    value={draft[k] ?? String(toDisplay(k, a[k]))}
                    onChange={(e) => edit(k, e.target.value)}
                    aria-invalid={!!errors[k]}
                    aria-describedby={errors[k] ? `${id}-err` : undefined}
                  />
                  <span className="unit">{unitLabel[f.unit]}</span>
                </div>
                {errors[k] && <p className="err" id={`${id}-err`}>{errors[k]}</p>}
              </div>
            );
          })}
          <button className="link" disabled={!changed} onClick={() => { setDraft({}); setErrors({}); onChange({ ...DEFAULT_ASSUMPTIONS }); }}>
            Reset all to defaults
          </button>
        </div>
      )}
    </section>
  );
}
