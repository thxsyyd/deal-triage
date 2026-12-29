export const usd = (n: number) =>
  `${n < 0 ? '−' : ''}$${Math.round(Math.abs(n)).toLocaleString('en-US')}`;
export const pct = (n: number, digits = 1) => `${n.toFixed(digits)}%`;
export const share = (n: number) => `${+(n * 100).toFixed(1)}%`;
