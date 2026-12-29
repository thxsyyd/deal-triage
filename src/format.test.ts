import { describe, it, expect } from 'vitest';
import { usd, pct, share } from './format';

describe('format', () => {
  it('never shows a minus on a value that rounds to $0', () => {
    expect(usd(-0.4)).toBe('$0');
    expect(usd(-0.6)).toBe('\u2212$1');
    expect(usd(98_730.2)).toBe('$98,730');
  });
  it('uses one minus sign for money and percentages', () => {
    expect(pct(-20.84)).toBe('\u221220.8%');
    expect(pct(-0.01)).toBe('0.0%');
    expect(pct(42.47)).toBe('42.5%');
  });
  it('shows a typed rate exactly', () => {
    expect(share(0.0225)).toBe('2.25%');
    expect(share(0.06875)).toBe('6.875%');
    expect(share(0.7)).toBe('70%');
  });
});
