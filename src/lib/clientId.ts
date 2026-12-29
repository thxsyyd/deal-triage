const KEY = 'deal-triage:client-id';

/**
 * One random id per browser, kept in localStorage. It is identity only: the
 * shortlist and assumptions it points to live in Postgres. Falls back to a
 * per-tab id when storage is blocked (Safari private mode), which still works,
 * it just will not survive closing the tab.
 */
export function getClientId(storage: Pick<Storage, 'getItem' | 'setItem'> | null = safeStorage()): string {
  const existing = storage?.getItem(KEY);
  if (existing && /^[0-9a-f-]{36}$/i.test(existing)) return existing;
  const id = crypto.randomUUID();
  try {
    storage?.setItem(KEY, id);
  } catch {
    /* quota or privacy mode: keep the in-memory id */
  }
  return id;
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}
