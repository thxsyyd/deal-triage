import type { Strategy } from './types';

const KEY = 'deal-triage:strategy';
type Store = Pick<Storage, 'getItem' | 'setItem'> | null;

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/**
 * The strategy the page opens on. A first visit, or anything unreadable,
 * opens on Flip (Daisy's call: the triage is most visible there); after that
 * the browser remembers the last choice. A view preference, so it stays in
 * the browser rather than the database.
 */
export function loadStrategy(store: Store = safeStorage()): Strategy {
  try {
    const v = store?.getItem(KEY);
    return v === 'rental' ? 'rental' : 'flip';
  } catch {
    return 'flip';
  }
}

export function saveStrategy(s: Strategy, store: Store = safeStorage()): void {
  try {
    store?.setItem(KEY, s);
  } catch {
    /* storage blocked: the choice just won't carry over */
  }
}
