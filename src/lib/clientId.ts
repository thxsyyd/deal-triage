const KEY = 'deal-triage:client-id';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let memo: string | undefined;

/**
 * One random id per browser, kept in localStorage. It is identity only: the
 * shortlist and assumptions it points to live in Postgres. When storage is
 * blocked (Safari private mode, some embedded browsers) the id is kept in
 * memory for the life of the page, so every request in a session still
 * carries the same id.
 */
export function getClientId(storage: Pick<Storage, 'getItem' | 'setItem'> | null = safeStorage()): string {
  let existing: string | null = null;
  try {
    existing = storage?.getItem(KEY) ?? null;
  } catch {
    /* blocked: fall through to memo */
  }
  if (existing && UUID.test(existing)) return (memo = existing);
  if (!memo) memo = newUuid();
  try {
    storage?.setItem(KEY, memo);
  } catch {
    /* quota or privacy mode: keep the in-memory id */
  }
  return memo;
}

/** For tests: forget the in-memory id. */
export function resetClientIdMemo() {
  memo = undefined;
}

/** crypto.randomUUID only exists on https and localhost; build a v4 by hand elsewhere. */
function newUuid(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}
