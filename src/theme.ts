/**
 * The app's colors. Every screen reads them from here; changing the theme (src/themes.ts) updates
 * these values in place, rebuilds the style sheets made with themed(), and redraws the app.
 */
export const colors = {
  /** The screen's background. */
  bg: '#0f1115',
  /** Boxes, the header and tab bar; surface2: buttons and chips on them. */
  surface: '#191c23',
  surface2: '#232733',
  border: '#2e3342',
  text: '#eef0f5',
  /** Secondary text. */
  muted: '#9097a8',
  accent: '#ff5a36',
  /** Text and icons on the accent color (and on the good / bad colors): buttons, badges. */
  onAccent: '#ffffff',
  /** Green, yellow and red: done or prices, check this, removed or wrong. */
  good: '#3ccf7a',
  warn: '#f4b740',
  bad: '#ef4b5b',
};

/** Bumped on every theme change, so themed() style sheets know to rebuild. */
let themeVersion = 0;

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
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

/**
 * A price: "$1.23", or "No Price Data" when TCGplayer has none. Prices are TCGplayer's Market Price
 * (its estimate from recent sales; the card page says so).
 */
export const formatPrice = (n?: number) => (n == null ? 'No Price Data' : `$${n.toFixed(2)}`);

/** What n copies of a card are worth (a card without a price counts as $0). */
export const copiesValue = (card: { marketPrice?: number } | undefined, n: number) => (card?.marketPrice ?? 0) * n;

/** A total, e.g. "Market value $45.67". */
export const marketValueText = (n: number) => `Market value ${formatPrice(n)}`;
