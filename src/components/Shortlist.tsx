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
  items, byId, a, onClose, onRemove, onNote, failed = false,
}: {
  items: ShortlistItem[];
  byId: Map<string, Analyzed>;
  a: Assumptions;
  onClose: () => void;
  onRemove: (id: string) => void;
  onNote: (id: string, note: string, keepalive?: boolean) => Promise<void>;
  /** The list failed to load: say so instead of showing an empty list. */
  failed?: boolean;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const sheetRef = useRef<HTMLElement>(null);
  // Latest onClose without re-running the mount effect: re-running it used to
  // refocus Close on every parent render, stealing focus from a note mid-typing.
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close.current();
        return;
      }
      if (e.key !== 'Tab' || !sheetRef.current) return;
      // Keep Tab inside the dialog, as aria-modal promises.
      const f = [...sheetRef.current.querySelectorAll<HTMLElement>('button, textarea, input, a[href]')].filter((el) => !el.hasAttribute('disabled'));
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      opener?.focus?.();
    };
  }, []);

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <aside ref={sheetRef} className="sheet" role="dialog" aria-modal="true" aria-labelledby="sl-title" onClick={(e) => e.stopPropagation()}>
        <header className="sheet-head">
          <h2 id="sl-title">Shortlist · {items.length}</h2>
          <button ref={closeRef} className="link" onClick={onClose}>Close</button>
        </header>
        {items.length > VISIT_GOAL && (
          <p className="nudge">You planned to visit {VISIT_GOAL}. Drop {items.length - VISIT_GOAL} to stay on plan, or keep them as backups.</p>
        )}
        {failed ? (
          <p className="status error">Your shortlist could not be loaded. Reload to try again.</p>
        ) : (
          items.length === 0 && <p className="status">Nothing yet. Star a listing to keep it here.</p>
        )}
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
                    {x.property.status === 'Pending' && <span className="tag warn">Pending: likely under contract</span>}
                  </div>
                  <button
                    className="link danger"
                    aria-label={`Remove ${x.property.address}`}
                    onClick={() => {
                      onRemove(it.property_id);
                      // The button is about to disappear; keep focus inside the dialog.
                      requestAnimationFrame(() => closeRef.current?.focus());
                    }}
                  >
                    Remove
                  </button>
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

function NoteBox({ id, initial, onSave }: { id: string; initial: string; onSave: (id: string, note: string, keepalive?: boolean) => Promise<void> }) {
  const [text, setText] = useState(initial);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const saved = useRef(initial);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const count = [...text].length;

  const latest = useRef(text);
  latest.current = text;
  const mounted = useRef(true);

  function commit(value: string, keepalive = false) {
    clearTimeout(timer.current);
    if (value === saved.current || [...value].length > 500) return;
    if (mounted.current) setState('saving');
    onSave(id, value, keepalive).then(
      () => { saved.current = value; if (mounted.current) setState('saved'); },
      () => { if (mounted.current) setState('error'); },
    );
  }
  // Closing the drawer (Esc included) or leaving the page must not drop a note
  // typed in the last 800 ms: commit whatever is unsaved.
  useEffect(() => {
    mounted.current = true; // StrictMode mounts twice in development
    const onHide = () => commit(latest.current, true);
    window.addEventListener('pagehide', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      mounted.current = false;
      commit(latest.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
