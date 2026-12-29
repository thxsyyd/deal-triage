const MINUS = '\u2212';

/** Whole dollars. A value that rounds to $0 never shows a minus sign. */
export const usd = (n: number) => {
  const r = Math.round(n);
  return `${r < 0 ? MINUS : ''}$${Math.abs(r).toLocaleString('en-US')}`;
};
/** A computed percentage, with the same minus sign as money. */
export const pct = (n: number, digits = 1) => {
  const t = n.toFixed(digits);
  return `${t.startsWith('-') && Number(t) !== 0 ? MINUS + t.slice(1) : t.replace(/^-/, '')}%`;
};
/** A rate the user typed, shown exactly as typed: 0.0225 -> "2.25%", 0.06875 -> "6.875%". */
export const share = (n: number) => `${+(n * 100).toFixed(4)}%`;
