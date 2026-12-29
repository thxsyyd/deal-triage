import { describe, it, expect } from 'vitest';
import { getClientId } from './clientId';

function memory() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
}

describe('getClientId', () => {
  it('creates a UUID once and returns the same one after', () => {
    const s = memory();
    const a = getClientId(s);
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(getClientId(s)).toBe(a);
  });
  it('replaces a corrupted stored value', () => {
    const s = memory();
    s.setItem('deal-triage:client-id', 'not-a-uuid');
    expect(getClientId(s)).not.toBe('not-a-uuid');
  });
  it('still returns an id when storage throws', () => {
    const broken = { getItem: () => null, setItem: () => { throw new Error('quota'); } };
    expect(getClientId(broken)).toMatch(/^[0-9a-f-]{36}$/);
  });
  it('works with no storage at all', () => {
    expect(getClientId(null)).toMatch(/^[0-9a-f-]{36}$/);
  });
});
