import { useEffect, useRef, useState } from 'react';
import type { Assumptions, AssumptionKey, Strategy } from '../lib/types';
import { ASSUMPTION_KEYS, DEFAULT_ASSUMPTIONS, FIELDS, fieldErrors, fromDisplay, toDisplay } from '../lib/types';
import type { SaveState } from '../lib/saver';
import { share } from '../format';

const unitShort = { percent: '%', months: 'mo', years: 'yr', times: '×' } as const;
const unitSpoken = { percent: 'percent', months: 'months', years: 'years', times: 'times' } as const;

/**
 * Collapsed: a one-line summary. Open: every field for the current strategy.
 *
 * Each field keeps the text the user is typing ("7.0", "1.") as a draft until
 * it loses focus, so a valid intermediate value can update the numbers without
 * the input rewriting itself. A value out of range shows why and changes
 * nothing. Switching strategy or closing the panel drops invalid drafts.
 */
export function AssumptionsPanel({
  a, strategy, onChange, save, reset, locked,
}: {
  a: Assumptions;
  strategy: Strategy;
  onChange: (next: Assumptions) => void;
  save: SaveState;
  reset: AssumptionKey[];
  /** Saved values could not be loaded; editing would overwrite them with defaults. */
  locked: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Partial<Record<AssumptionKey, string>>>({});
  const [errors, setErrors] = useState<Partial<Record<AssumptionKey, string>>>({});

  // The value a field held when the user started typing in it. An invalid
  // keystroke puts this back, so typing "500" never leaves "50" applied on the
  // way: out-of-range input really does change nothing.
  const origin = useRef<Partial<Record<AssumptionKey, number>>>({});

  const discardInvalid = () => {
    setDraft({});
    setErrors({});
  };
  useEffect(discardInvalid, [strategy]);

  const keys = ASSUMPTION_KEYS.filter((k) => FIELDS[k].group === strategy || FIELDS[k].group === 'both');

  function edit(k: AssumptionKey, text: string) {
    setDraft((d) => ({ ...d, [k]: text }));
    // Accept what people actually type: "7.05", "7,05", "5%", " 8 ".
    const clean = text.trim().replace(',', '.').replace(/%$/, '');
    const n = /^-?(\d+\.?\d*|\.\d+)$/.test(clean) ? Number(clean) : NaN;
    const next = { ...a, [k]: fromDisplay(k, n) };
    const err = fieldErrors(next as unknown as Record<string, unknown>)[k];
    setErrors((e) => ({ ...e, [k]: err }));
    if (!err) onChange(next);
    else {
      const base = origin.current[k] ?? a[k];
      if (a[k] !== base) onChange({ ...a, [k]: base });
    }
  }

  function blur(k: AssumptionKey) {
    // A valid draft is now in `a`; show it in its tidy form. An invalid one stays so the user can fix it.
    if (!errors[k]) setDraft(({ [k]: _drop, ...rest }) => rest);
  }

  const summary =
    strategy === 'flip'
      ? [`${share(a.arvRule)} rule`, `${share(a.purchaseClosingPct)} buy closing`, `${share(a.sellingCostPct)} selling`, `${a.holdingMonths} mo hold`, `${share(a.holdingCostMonthlyPct)}/mo holding`]
      : [`${share(a.downPaymentPct)} down`, `${share(a.purchaseClosingPct)} closing`, `${share(a.mortgageRate)} / ${a.loanYears}y`, `${share(a.vacancyPct)} vacancy`, `${share(a.opexPct)} opex`, `DSCR ≥ ${a.minDscr}`];
  const dirty = ASSUMPTION_KEYS.some((k) => a[k] !== DEFAULT_ASSUMPTIONS[k]) || Object.keys(draft).length > 0;
  const badCount = Object.values(errors).filter(Boolean).length;

  return (
    <section className="strip" aria-label="Assumptions">
      <div className="strip-row">
        <span className="strip-label">Assumptions</span>
        <span className="strip-items">{summary.join(' · ')}</span>
        <span className={`save ${save}`} aria-live="polite">
          {save === 'saving' ? 'Saving…' : save === 'saved' ? 'Saved' : save === 'error' ? 'Not saved; will retry on your next change' : ''}
        </span>
        <button
          className="link"
          aria-expanded={open}
          disabled={!!locked}
          onClick={() => {
            if (open) discardInvalid();
            setOpen((o) => !o);
          }}
        >
          {open ? 'Done' : 'Edit'}
        </button>
      </div>
      {locked && <p className="notice">{locked}</p>}
      {reset.length > 0 && (
        <p className="notice">Some saved values were out of range and went back to defaults: {reset.map((k) => FIELDS[k].label).join(', ')}.</p>
      )}
      {open && !locked && (
        <div className="fields">
          {keys.map((k) => {
            const f = FIELDS[k];
            const id = `f-${k}`;
            return (
              <div className={`field ${errors[k] ? 'bad' : ''}`} key={k}>
                <label htmlFor={id}>
                  {f.label}
                  <span className="sr-only"> in {unitSpoken[f.unit]}</span>
                  {f.help && <span className="sub"> {f.help}</span>}
                </label>
                <div className="input">
                  {/* type="text", not "number": number inputs report half-typed values like
                      "7." differently in Chrome, Firefox and Safari. Validation is ours anyway. */}
                  <input
                    id={id}
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    spellCheck={false}
                    value={draft[k] ?? String(toDisplay(k, a[k]))}
                    onChange={(e) => edit(k, e.target.value)}
                    onFocus={() => { origin.current[k] = a[k]; }}
                    onBlur={() => blur(k)}
                    aria-invalid={!!errors[k]}
                    aria-describedby={errors[k] ? `${id}-err` : undefined}
                  />
                  <span className="unit" aria-hidden="true">{unitShort[f.unit]}</span>
                </div>
                {errors[k] && <p className="err" id={`${id}-err`}>{errors[k]}</p>}
              </div>
            );
          })}
          {badCount > 0 && <p className="err">{badCount === 1 ? 'One field is' : `${badCount} fields are`} not applied until fixed.</p>}
          <button className="link" disabled={!dirty} onClick={() => { discardInvalid(); onChange({ ...DEFAULT_ASSUMPTIONS }); }}>
            Reset all to defaults
          </button>
        </div>
      )}
    </section>
  );
}
