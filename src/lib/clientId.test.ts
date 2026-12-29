import { describe, it, expect, beforeEach } from 'vitest';
import { getClientId, resetClientIdMemo } from './clientId';

function memory() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}
const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

beforeEach(() => resetClientIdMemo());

describe('getClientId', () => {
  it('creates a v4 UUID once and returns the same one after', () => {
    const s = memory();
    const a = getClientId(s);
    expect(a).toMatch(V4);
    expect(getClientId(s)).toBe(a);
  });
  it('replaces a corrupted stored value', () => {
    const s = memory();
    s.setItem('deal-triage:client-id', 'not-a-uuid');
    expect(getClientId(s)).toMatch(V4);
  });
  it('keeps one id for the whole page when storage throws', () => {
    const broken = { getItem: () => { throw new Error('SecurityError'); }, setItem: () => { throw new Error('quota'); } };
    const a = getClientId(broken);
    expect(a).toMatch(V4);
    expect(getClientId(broken)).toBe(a);
    expect(getClientId(broken)).toBe(a);
  });
  it('keeps one id with no storage at all', () => {
    const a = getClientId(null);
    expect(getClientId(null)).toBe(a);
  });
});
