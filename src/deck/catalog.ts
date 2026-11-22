/**
 * Sets (series) and colors for deck building, worked out from the catalog saved on the phone.
 *
 * A deck's "set" is the series code in the card number ("UE03BT/CGH-1-001" -> CGH). Volumes
 * of one franchise share it (Code Geass vol. 1 and 2 are both CGH) and can be played together.
 * A card's color comes from the data service (arena-box-data works it out from the data, the
 * card picture and a list of fixes). Older data without it: the generated energy color
 * ("P" -> Purple), else the activation energy color (Events). Every card has one color at most.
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

/** Generated-energy letters -> colors (Blue is written U or B). */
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
  /** The card's color; empty when no color is known yet (shown with an "unknown color" flag). */
  colors: string[];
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
    // Cards with no known color are always offered (flagged in the list), so none go missing.
    if (colors.length && cols.length && !cols.some((x) => colors.includes(x))) continue;
    out.push({ regular, printings, colors: cols.slice(0, 1) });
  }
  return out.sort((a, b) => compareCards(a.regular, b.regular));
}

/** A group on a set's page: "Action Points", a color ("Blue"), or "Unknown Color". */
export interface ColorSection {
  title: string;
  colors: string[];
  data: Card[];
}

const ACTION_POINTS = 'Action Points';
const UNKNOWN_COLOR = 'Unknown Color';

/**
 * Every card in a set (series), every printing, grouped: Action Points first, then each color
 * in alphabetical order, then "Unknown Color" last for any card with no color yet. Within a
 * group, by name then number.
 *
 * Union Arena cards have one color. A card's color comes from its regular printing, so a
 * mislabeled alt art lands with its card.
 */
export function setCardsByColor(cardCache: Record<string, Card>, series: string): ColorSection[] {
  const printings = Object.values(cardCache).filter((c) => seriesCode(c) === series);
  const groups = new Map<string, Card[]>();
  for (const c of printings) {
    const key = `${shortNumber(c.number)}|${baseName(c.name)}`;
    groups.set(key, [...(groups.get(key) ?? []), c]);
  }
  const sections = new Map<string, ColorSection>();
  const add = (title: string, color: string | undefined, cards: Card[]) => {
    const sec = sections.get(title) ?? { title, colors: color ? [color] : [], data: [] };
    sec.data.push(...cards);
    sections.set(title, sec);
  };
  for (const group of groups.values()) {
    const regular = [...group].sort((a, b) => variantScore(a) - variantScore(b))[0];
    if (isActionPoint(regular)) {
      add(ACTION_POINTS, undefined, group);
      continue;
    }
    const color = cardColors(regular)[0] ?? group.flatMap(cardColors)[0];
    add(color ?? UNKNOWN_COLOR, color, group);
  }
  const rank = (t: string) => (t === ACTION_POINTS ? 0 : t === UNKNOWN_COLOR ? 2 : 1);
  return [...sections.values()]
    .map((sec) => ({ ...sec, data: sec.data.sort(compareCards) }))
    .sort((a, b) => rank(a.title) - rank(b.title) || compareText(a.title, b.title));
}
