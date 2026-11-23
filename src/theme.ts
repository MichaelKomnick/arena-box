export const colors = {
  bg: '#0f1115',
  surface: '#191c23',
  surface2: '#232733',
  border: '#2e3342',
  text: '#eef0f5',
  muted: '#9097a8',
  accent: '#ff5a36',
  good: '#3ccf7a',
  warn: '#f4b740',
  bad: '#ef4b5b',
};

/** "$1.23", or "No Price Data" when TCGplayer has no Market Price for it. */
export const formatPrice = (n?: number) => (n == null ? 'No Price Data' : `$${n.toFixed(2)}`);

/**
 * Prices are TCGplayer's Market Price (TCGplayer's estimate from recent sales; the card page says
 * so). In lists a card shows its price, e.g. "$1.23", or "Normal $0.10 · Foil $158.22" when the
 * same card also comes in foil (Action Points). Totals read "Market value $45.67".
 */
export const priceText = (n?: number, foil?: number) => (foil != null ? `Normal ${formatPrice(n)} · Foil ${formatPrice(foil)}` : formatPrice(n));
export const marketValueText = (n: number) => `Market value ${formatPrice(n)}`;
