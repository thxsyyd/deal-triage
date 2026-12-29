import { useEffect, useRef, useState } from 'react';
import type { Assumptions } from '../lib/types';
import type { Analyzed } from '../lib/rank';
import { verdict, passes } from '../lib/rank';
import type { ShortlistItem } from '../lib/api';
import { usd } from '../format';

export const VISIT_GOAL = 3;

/**
 * Picks with a note each. More than three is allowed (Daisy's call) but the
 * drawer says so, because the goal is three visits, not a longer list.
 */
export function Shortlist({
  items, byId, a, onClose, onRemove, onNote,
}: {
  items: ShortlistItem[];
  byId: Map<string, Analyzed>;
  a: Assumptions;
  onClose: () => void;
  onRemove: (id: string) => void;
  onNote: (id: string, note: string) => Promise<void>;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <aside className="sheet" role="dialog" aria-modal="true" aria-labelledby="sl-title" onClick={(e) => e.stopPropagation()}>
        <header className="sheet-head">
          <h2 id="sl-title">Shortlist · {items.length}</h2>
          <button ref={closeRef} className="link" onClick={onClose}>Close</button>
        </header>
        {items.length > VISIT_GOAL && (
          <p className="nudge">You planned to visit {VISIT_GOAL}. Drop {items.length - VISIT_GOAL} to stay on plan, or keep them as backups.</p>
        )}
        {items.length === 0 && <p className="status">Nothing yet. Star a listing to keep it here.</p>}
        <ol className="sl-list">
          {items.map((it) => {
            const x = byId.get(it.property_id);
            if (!x) return null;
            const ok = passes(x, it.strategy);
            return (
              <li key={it.property_id} className="sl-item">
                <div className="sl-top">
                  <div>
                    <strong>{x.property.address}</strong>
                    <span className="sub"> {x.property.city} · {usd(x.property.list_price)} · picked as a {it.strategy}</span>
                  </div>
                  <button className="link danger" onClick={() => onRemove(it.property_id)} aria-label={`Remove ${x.property.address}`}>Remove</button>
                </div>
                <p className={`verdict small ${ok ? 'pass' : 'fail'}`}>
                  {verdict(x, it.strategy, a)}
                  {!ok && ' (no longer passes with your current assumptions)'}
                </p>
                <NoteBox id={it.property_id} initial={it.note} onSave={onNote} />
              </li>
            );
          })}
        </ol>
      </aside>
    </div>
  );
}

function NoteBox({ id, initial, onSave }: { id: string; initial: string; onSave: (id: string, note: string) => Promise<void> }) {
  const [text, setText] = useState(initial);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const saved = useRef(initial);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const count = [...text].length;

  function commit(value: string) {
    clearTimeout(timer.current);
    if (value === saved.current || [...value].length > 500) return;
    setState('saving');
    onSave(id, value).then(
      () => { saved.current = value; setState('saved'); },
      () => setState('error'),
    );
  }
  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <div className="note">
      <label className="sub" htmlFor={`note-${id}`}>Note for the visit</label>
      <textarea
        id={`note-${id}`}
        rows={2}
        value={text}
        placeholder="e.g. check the roof; ask about the tenant"
        onChange={(e) => {
          const v = e.target.value;
          setText(v);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => commit(v), 800);
        }}
        onBlur={() => commit(text)}
        aria-invalid={count > 500}
      />
      <span className={`sub note-state ${count > 500 ? 'bad' : ''}`} aria-live="polite">
        {count > 500 ? `${count}/500, too long to save` : state === 'saving' ? 'Saving…' : state === 'saved' ? 'Saved' : state === 'error' ? 'Not saved' : ''}
      </span>
    </div>
  );
}
