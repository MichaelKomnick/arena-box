/**
 * Sets (series) and colors for deck building, worked out from the catalog saved on the phone.
 *
 * A deck's "set" is the series code in the card number ("UE03BT/CGH-1-001" -> CGH). Volumes
 * of one franchise share it (Code Geass vol. 1 and 2 are both CGH) and can be played together.
 * A card's color comes from the data service (arena-box-data works it out from the data, the
 * card picture and a list of fixes). Older data without it: the generated energy color
 * ("P" -> Purple), else the activation energy color (Events). Every card has one color at most.
 */
import { baseName, compareCards, normalizeNumber, shortNumber } from '../scan/parse';
import { variantScore } from '../scan/printings';
import { compareText } from '../textFormat';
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

/** A set, as the set lists show it. */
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

/** Energy letters in the card data -> colors (Blue is written U or B). */
export const ENERGY_LETTERS: Record<string, string> = { P: 'Purple', R: 'Red', U: 'Blue', B: 'Blue', G: 'Green', Y: 'Yellow' };

/** A card's color as a one-item list; empty for colorless cards (Action Points) or missing data. */
export function cardColors(card: Card): string[] {
  const a = (card.attributes as Record<string, unknown> | undefined) ?? {};
  if (typeof a.color === 'string' && a.color) return [a.color];
  const g = typeof a.generatedEnergy === 'string' ? ENERGY_LETTERS[a.generatedEnergy.trim()[0]] : undefined;
  if (g) return [g];
  // The activation energy is sometimes wrong (Chihiro 012 says "Red;Purple"), so it's only a fallback.
  const v = typeof a.activationEnergy === 'string' ? a.activationEnergy.split(/[;,/]/)[0]?.trim() : '';
  return v ? [v] : [];
}

/**
 * Action Point cards: a deck has 3, set aside (never drawn), from any set, colorless. Many newer
 * sets' APs have no card type in the source data, so also go by number ("TSK-1-AP01") and name.
 */
export const isActionPoint = (c: Card) =>
  String((c.attributes as any)?.type ?? '') === 'Action Point' || /-AP\d+\*?$/i.test(shortNumber(c.number)) || /^action point card/i.test(c.name);

/** Every Action Point card, any set, by name then number. */
export function actionPointCards(cardCache: Record<string, Card>): Card[] {
  return Object.values(cardCache).filter(isActionPoint).sort(compareCards);
}

/** The last result of seriesList, reused until the catalog changes (it's a new object then). */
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
    if (!code || isActionPoint(c)) continue;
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

/** A card and all its printings (regular first, then alternate printings and promos). */
interface PrintingGroup {
  regular: Card;
  printings: Card[];
}

/** A card that fits a deck, with all its printings. */
export interface DeckCard extends PrintingGroup {
  /** The card's color; empty when no color is known yet (shown with an "unknown color" flag). */
  colors: string[];
}

/**
 * Group printings of one card: same number and name (the source data sometimes files a
 * different card under another's number, hence the name too). Regular printing first.
 *
 * Action Points are all named "Action Point Card" and their art differs by product: the
 * booster's FMA-1-AP01 (UE09BT) and the starter deck's (UE09ST) are different cards. So for
 * them the product code before the "/" counts too; a booster's serial-numbered AP01★ shares it
 * and stays an alternate printing. Other cards reprinted in a starter deck are the same card.
 */
function printingGroups(cards: Card[]): PrintingGroup[] {
  const groups = new Map<string, Card[]>();
  for (const c of cards) {
    const product = isActionPoint(c) ? normalizeNumber(c.number).split('/')[0] : '';
    const key = `${product}|${shortNumber(c.number)}|${baseName(c.name)}`;
    groups.set(key, [...(groups.get(key) ?? []), c]);
  }
  return [...groups.values()].map((group) => {
    const printings = [...group].sort((a, b) => variantScore(a) - variantScore(b) || a.name.localeCompare(b.name));
    return { regular: printings[0], printings };
  });
}

/** A browsing list's rows: one per card (its regular printing), or every printing when `all`. */
export function printingRows(cards: Card[], all: boolean): { card: Card; printings: Card[] }[] {
  return printingGroups(cards).flatMap((g) => (all ? g.printings.map((p) => ({ card: p, printings: g.printings })) : [{ card: g.regular, printings: g.printings }]));
}

/**
 * A card's color, from its regular printing: the source data occasionally labels an alternate
 * printing with the wrong color (Edward Elric FMA-1-040 is Blue, its SR★ listed as Purple). Only
 * when the regular one has none do the others count. Empty when no color is known.
 */
const groupColors = ({ regular, printings }: PrintingGroup) => {
  const own = cardColors(regular);
  return own.length ? own : printings.flatMap(cardColors);
};

/** Whether a card of these colors can go in a deck of those. Unknown colors can, so none go missing. */
const colorsFit = (card: string[], deck: string[]) => !deck.length || !card.length || card.some((c) => deck.includes(c));

/**
 * Cards that fit a deck: the set, and any of the chosen colors. Printings of one card (number
 * and name) are grouped, regular printing first; the 4-copy limit counts the number across them.
 */
export function deckCards(cardCache: Record<string, Card>, series: string, colors: string[]): DeckCard[] {
  return printingGroups(Object.values(cardCache).filter((c) => seriesCode(c) === series && !isActionPoint(c)))
    .map((g) => ({ ...g, colors: groupColors(g).slice(0, 1) }))
    .filter((g) => colorsFit(groupColors(g), colors))
    .sort((a, b) => compareCards(a.regular, b.regular));
}

/** Cards by short number ("REZ-1-048"), built once per catalog and forgotten with it. */
const byNumberIndex = new WeakMap<Record<string, Card>, Map<string, Card[]>>();
function cardsWithNumber(cardCache: Record<string, Card>, short: string): Card[] {
  let index = byNumberIndex.get(cardCache);
  if (!index) {
    index = new Map();
    for (const c of Object.values(cardCache)) {
      const k = shortNumber(c.number);
      const list = index.get(k);
      if (list) list.push(c);
      else index.set(k, [c]);
    }
    byNumberIndex.set(cardCache, index);
  }
  return index.get(short) ?? [];
}

/** The card with all its printings, for one printing's id. */
function groupOf(cardCache: Record<string, Card>, cardId: string): PrintingGroup | undefined {
  const card = cardCache[cardId];
  if (!card) return undefined;
  return printingGroups(cardsWithNumber(cardCache, shortNumber(card.number))).find((g) => g.printings.some((p) => p.id === cardId));
}

/** Every printing of a card (same number and name), regular first; empty for an unknown id. */
export const printingsOf = (cardCache: Record<string, Card>, cardId: string): Card[] => groupOf(cardCache, cardId)?.printings ?? [];

/**
 * Why a card can't go in a deck, or undefined when it can. A deck plays one set (series code) in
 * its chosen colors, as Add Cards lists them; Action Points come from any set and have no color.
 * Decks made before set and colors existed take any card.
 */
export function deckMisfit(card: Card, deck: { series?: string; colors?: string[] }, cardCache: Record<string, Card>): string | undefined {
  if (isActionPoint(card)) return undefined;
  const series = seriesCode(card);
  if (deck.series && series !== deck.series) return `Other set: ${series ?? 'unknown'} (the deck is ${deck.series})`;
  const group = groupOf(cardCache, card.id);
  const cols = group ? groupColors(group) : cardColors(card);
  return colorsFit(cols, deck.colors ?? []) ? undefined : `${cols[0]} card (the deck is ${deck.colors!.join('/')})`;
}
