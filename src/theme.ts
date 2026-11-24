/**
 * The app's colors. Every screen reads them from here; changing the theme (src/themes.ts) updates
 * these values in place, rebuilds the style sheets made with themed(), and redraws the app.
 */
export const colors = {
  bg: '#0f1115',
  surface: '#191c23',
  surface2: '#232733',
  border: '#2e3342',
  text: '#eef0f5',
  muted: '#9097a8',
  accent: '#ff5a36',
  /** Text and icons on the accent color (and on the good / bad colors): buttons, badges. */
  onAccent: '#ffffff',
  good: '#3ccf7a',
  warn: '#f4b740',
  bad: '#ef4b5b',
};

/** Bumped on every theme change, so themed() style sheets know to rebuild. */
let themeVersion = 0;
export const currentThemeVersion = () => themeVersion;

/** Put a theme's colors in place (see src/themes.ts). Screens redraw afterwards to show them. */
export function setColors(next: Partial<typeof colors>) {
  Object.assign(colors, next);
  themeVersion++;
}

/**
 * A style sheet that follows the theme: made from the current colors, and made again after the
 * theme changes. Use instead of a plain StyleSheet.create when the styles use colors:
 *   const s = themed(() => StyleSheet.create({ ... }));
 */
export function themed<T extends object>(make: () => T): T {
  let made: T | undefined;
  let version = -1;
  const current = () => {
    if (version !== themeVersion || !made) {
      made = make();
      version = themeVersion;
    }
    return made;
  };
  return new Proxy({} as T, {
    get: (_, key) => (current() as any)[key],
    has: (_, key) => key in current(),
    ownKeys: () => Reflect.ownKeys(current()),
    getOwnPropertyDescriptor: (_, key) => Object.getOwnPropertyDescriptor(current(), key),
  });
}

/** "#ff5a36" + 0.12 -> "rgba(255,90,54,0.12)". */
export function withAlpha(hex: string, alpha: number) {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h.slice(0, 6);
  const n = parseInt(full, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

/** "$1.23", or "No Price Data" when TCGplayer has no Market Price for it. */
export const formatPrice = (n?: number) => (n == null ? 'No Price Data' : `$${n.toFixed(2)}`);

/**
 * Prices are TCGplayer's Market Price (TCGplayer's estimate from recent sales; the card page says
 * so). In lists a card shows its price, e.g. "$1.23", or "Normal $0.10 · Foil $158.22" when the
 * same card also comes in foil (Action Points). Totals read "Market value $45.67".
 */
export const priceText = (n?: number, foil?: number) => (foil != null ? `Normal ${formatPrice(n)} · Foil ${formatPrice(foil)}` : formatPrice(n));
/**
 * What copies are worth: normal copies at the card's main price, foil copies at its Foil price
 * (Action Points and other cards TCGplayer also lists in foil). Cards that only come in foil have
 * the foil price as their main price, so every copy counts at it. Missing prices count as $0.
 */
export const copiesValue = (card: { marketPrice?: number; foilPrice?: number } | undefined, qty: number, foilQty = 0) =>
  (card?.marketPrice ?? 0) * qty + (card?.foilPrice ?? card?.marketPrice ?? 0) * foilQty;

export const marketValueText = (n: number) => `Market value ${formatPrice(n)}`;
