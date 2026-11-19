import type { Card, Deck } from '../types';
import { shortNumber } from '../scan/parse';

export const DECK_SIZE = 50;
export const MAX_COPIES = 4;

export interface DeckReport {
  total: number;
  series: string[];
  problems: string[];
  missing: { card: Card; need: number }[];
  value: number;
}

/**
 * Union Arena construction rules checked here:
 *  - exactly 50 cards
 *  - at most 4 copies of any card number (reprints/alt-arts share a number)
 *  - all cards from a single series (title)
 * Trigger-specific limits (e.g. Final / Special / Color triggers capped at 4 each)
 * depend on trigger data that the catalog API does not reliably expose, so they are
 * reported only when the card's attributes include a trigger field.
 */
export function analyzeDeck(deck: Deck, cardCache: Record<string, Card>, owned: Record<string, { qty: number; foilQty: number }>): DeckReport {
  const problems: string[] = [];
  let total = 0;
  let value = 0;
  const byNumber: Record<string, number> = {};
  const series = new Set<string>();
  const triggers: Record<string, number> = {};
  const missing: DeckReport['missing'] = [];

  for (const [cardId, n] of Object.entries(deck.cards)) {
    const card = cardCache[cardId];
    total += n;
    if (!card) continue;
    value += (card.marketPrice ?? 0) * n;
    const key = shortNumber(card.number || card.name);
    byNumber[key] = (byNumber[key] ?? 0) + n;
    if (card.series) series.add(card.series);
    const trig = String((card.attributes as any)?.trigger ?? (card.attributes as any)?.Trigger ?? '').toLowerCase();
    for (const t of ['final', 'special', 'color']) if (trig.includes(t)) triggers[t] = (triggers[t] ?? 0) + n;
    const have = (owned[cardId]?.qty ?? 0) + (owned[cardId]?.foilQty ?? 0);
    if (have < n) missing.push({ card, need: n - have });
  }

  if (total !== DECK_SIZE) problems.push(`Deck has ${total}/${DECK_SIZE} cards.`);
  for (const [num, n] of Object.entries(byNumber)) if (n > MAX_COPIES) problems.push(`${num}: ${n} copies (max ${MAX_COPIES}).`);
  if (series.size > 1) problems.push(`Mixed series: ${[...series].join(', ')}. Decks must use one series.`);
  for (const [t, n] of Object.entries(triggers)) if (n > 4) problems.push(`${n} ${t} trigger cards (max 4).`);

  return { total, series: [...series], problems, missing, value };
}

export function deckToText(deck: Deck, cardCache: Record<string, Card>) {
  const lines = Object.entries(deck.cards)
    .map(([id, n]) => {
      const c = cardCache[id];
      return `${n} ${c?.name ?? id}${c?.number ? ` (${c.number})` : ''}`;
    })
    .sort();
  return `${deck.name}\n\n${lines.join('\n')}`;
}
