import { describe, it, expect } from 'vitest';
import { loadStrategy, saveStrategy } from './strategyPref';

function memory() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}

describe('strategy preference', () => {
  it('opens on Flip the first time', () => {
    expect(loadStrategy(memory())).toBe('flip');
  });
  it('remembers the last choice', () => {
    const s = memory();
    saveStrategy('rental', s);
    expect(loadStrategy(s)).toBe('rental');
    saveStrategy('flip', s);
    expect(loadStrategy(s)).toBe('flip');
  });
  it('falls back to Flip on anything unexpected', () => {
    const s = memory();
    s.setItem('deal-triage:strategy', 'condo');
    expect(loadStrategy(s)).toBe('flip');
  });
  it('survives blocked storage', () => {
    const broken = { getItem: () => { throw new Error('SecurityError'); }, setItem: () => { throw new Error('quota'); } };
    expect(loadStrategy(broken)).toBe('flip');
    expect(() => saveStrategy('rental', broken)).not.toThrow();
    expect(loadStrategy(null)).toBe('flip');
  });
});
