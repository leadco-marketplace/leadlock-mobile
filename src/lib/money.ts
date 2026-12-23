/** Format cents as currency. Negatives render as -$120.00, never $-120.00. */
export function formatMoney(cents: number): string {
  const n = Number(cents) || 0;
  const abs = (Math.abs(n) / 100).toFixed(2);
  return n < 0 ? `-$${abs}` : `$${abs}`;
}

/** History amounts: +$20.00 for credits, -$120.00 for debits. */
export function formatSignedMoney(cents: number): string {
  const n = Number(cents) || 0;
  if (n > 0) return `+${formatMoney(n)}`;
  return formatMoney(n);
}
