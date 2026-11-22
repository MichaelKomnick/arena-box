/**
 * Sets (series) and colors for deck building, worked out from the catalog saved on the phone.
 *
 * A deck's "set" is the series code in the card number ("UE03BT/CGH-1-001" -> CGH). Volumes
 * of one franchise share it (Code Geass vol. 1 and 2 are both CGH) and can be played together.
 * A card's color is its activation energy color; a few cards have two ("Red;Purple").
 */
import { baseName, compareCards, compareText, shortNumber } from '../scan/parse';
import { variantScore } from '../scan/printings';
import type { Card } from '../types';

/** The five Union Arena colors, in display order. */
export const DECK_COLORS = ['Red', 'Blue', 'Green', 'Yellow', 'Purple'] as const;

/** Swatches for the color chips. */
export const COLOR_SWATCH: Record<string, string> = {
  Red: '#e5484d',
  Blue: '#3e8ef7',
  Green: '#30a46c',
  Yellow: '#f5c518',
  Purple: '#8e4ec6',
};

export interface SeriesInfo {
  code: string;
  name: string;
  colors: string[];
  cardCount: number;
}

/** "UE03BT/CGH-1-001" -> "CGH"; undefined for oddities (AP cards, year-coded promos). */
export function seriesCode(card: Card): string | undefined {
  const code = shortNumber(card.number).split('-')[0];
  return /^[A-Z][A-Z0-9]{2}$/.test(code) ? code : undefined;
}

/** A card's colors ("Red;Purple" -> ["Red", "Purple"]); empty for colorless cards. */
export function cardColors(card: Card): string[] {
  const v = (card.attributes as Record<string, unknown> | undefined)?.activationEnergy;
  return typeof v === 'string' ? v.split(/[;,/]/).map((x) => x.trim()).filter(Boolean) : [];
}

/**
 * Action Point cards: a deck has 3, set aside (never drawn), from any set, colorless. Many newer
 * sets' APs have no card type in the source data, so also go by number ("TSK-1-AP01") and name.
 */
export const isActionPoint = (c: Card) =>
  String((c.attributes as any)?.type ?? '') === 'Action Point' || /-AP\d+\*?$/i.test(shortNumber(c.number)) || /^action point card/i.test(c.name);

/** Cards that go in the 50-card deck. */
const isDeckCard = (c: Card) => !isActionPoint(c);

/** Every Action Point card, any set, by name then number. */
export function actionPointCards(cardCache: Record<string, Card>): Card[] {
  return Object.values(cardCache).filter(isActionPoint).sort(compareCards);
}

let cache: { source: Record<string, Card>; series: SeriesInfo[] } | null = null;

/**
 * Every set with its colors, most cards first. A color counts only if at least 5% of the
 * set's cards have it, so a stray mislabeled promo doesn't add an option.
 */
export function seriesList(cardCache: Record<string, Card>): SeriesInfo[] {
  if (cache?.source === cardCache) return cache.series;
  const by = new Map<string, { names: Map<string, number>; colors: Map<string, number>; n: number }>();
  for (const c of Object.values(cardCache)) {
    const code = seriesCode(c);
    if (!code || !isDeckCard(c)) continue;
    const e = by.get(code) ?? { names: new Map(), colors: new Map(), n: 0 };
    e.n++;
    const name = String((c.attributes as any)?.series ?? '').trim();
    if (name) e.names.set(name, (e.names.get(name) ?? 0) + 1);
    for (const col of cardColors(c)) e.colors.set(col, (e.colors.get(col) ?? 0) + 1);
    by.set(code, e);
  }
  const series = [...by.entries()]
    .filter(([, e]) => e.names.size > 0)
    .map(([code, e]) => ({
      code,
      name: [...e.names.entries()].sort((a, b) => b[1] - a[1])[0][0],
      colors: DECK_COLORS.filter((col) => (e.colors.get(col) ?? 0) >= Math.max(1, e.n * 0.05)),
      cardCount: e.n,
    }))
    .sort((a, b) => compareText(a.name, b.name));
  cache = { source: cardCache, series };
  return series;
}

/** A card that fits a deck, with all its printings (regular first, then alt arts and promos). */
export interface DeckCard {
  regular: Card;
  printings: Card[];
}

/**
 * Cards that fit a deck: the set, and any of the chosen colors. Printings of one card (number
 * and name) are grouped, regular printing first; the 4-copy limit counts the number across them.
 *
 * A card's color comes from its regular printing: the source data occasionally labels an alt
 * art with the wrong color (Edward Elric FMA-1-040 is Blue, its SR★ listed as Purple), and
 * files a different card under another's number, hence grouping by name too.
 */
export function deckCards(cardCache: Record<string, Card>, series: string, colors: string[]): DeckCard[] {
  const groups = new Map<string, Card[]>();
  for (const c of Object.values(cardCache)) {
    if (seriesCode(c) !== series || !isDeckCard(c)) continue;
    const key = `${shortNumber(c.number)}|${baseName(c.name)}`;
    groups.set(key, [...(groups.get(key) ?? []), c]);
  }
  const out: DeckCard[] = [];
  for (const group of groups.values()) {
    const printings = [...group].sort((a, b) => variantScore(a) - variantScore(b) || a.name.localeCompare(b.name));
    const regular = printings[0];
    const cols = cardColors(regular).length ? cardColors(regular) : printings.flatMap(cardColors);
    if (colors.length && cols.length && !cols.some((x) => colors.includes(x))) continue;
    out.push({ regular, printings });
  }
  return out.sort((a, b) => compareCards(a.regular, b.regular));
}
