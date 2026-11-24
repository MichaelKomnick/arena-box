import type { Card, Deck } from '../types';
import { shortNumber } from '../scan/parse';
import { copiesValue } from '../theme';
import { LIMITED_TRIGGERS, MAX_COPIES, TRIGGER_LIMIT, triggerCounts } from './rules';

export const DECK_SIZE = 50;
export { MAX_COPIES } from './rules';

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
 *  - at most 4 cards each with the Color, Final and Special triggers (see deck/rules.ts)
 */
export function analyzeDeck(deck: Deck, cardCache: Record<string, Card>, owned: Record<string, { qty: number; foilQty: number }>): DeckReport {
  const problems: string[] = [];
  let total = 0;
  let value = 0;
  const byNumber: Record<string, number> = {};
  const series = new Set<string>();
  const missing: DeckReport['missing'] = [];
  // Owned copies per card number: any printing (alt art, promo…) plays as the same card.
  const ownedByNumber = ownedPerNumber(cardCache, owned);
  const usedByNumber: Record<string, number> = {};

  for (const [cardId, n] of Object.entries(deck.cards)) {
    const card = cardCache[cardId];
    total += n;
    if (!card) continue;
    value += copiesValue(card, n); // deck slots are counted as normal copies
    const key = shortNumber(card.number || card.name);
    byNumber[key] = (byNumber[key] ?? 0) + n;
    if (card.series) series.add(card.series);
    // Share the owned copies of a number between deck rows of that number.
    const left = (ownedByNumber[key] ?? 0) - (usedByNumber[key] ?? 0);
    usedByNumber[key] = (usedByNumber[key] ?? 0) + n;
    if (left < n) missing.push({ card, need: n - Math.max(0, left) });
  }

  if (total !== DECK_SIZE) problems.push(`Deck has ${total}/${DECK_SIZE} cards.`);
  for (const [num, n] of Object.entries(byNumber)) if (n > MAX_COPIES) problems.push(`${num}: ${n} copies (max ${MAX_COPIES}).`);
  if (series.size > 1) problems.push(`Mixed series: ${[...series].join(', ')}. Decks must use one series.`);
  const triggers = triggerCounts(deck.cards, cardCache);
  for (const t of LIMITED_TRIGGERS) if (triggers[t] > TRIGGER_LIMIT) problems.push(`Too many ${t} triggers: ${triggers[t]} cards. A deck can have at most ${TRIGGER_LIMIT}; remove ${triggers[t] - TRIGGER_LIMIT}.`);

  return { total, series: [...series], problems, missing, value };
}

/** Copies owned per card number, counting every printing. */
export function ownedPerNumber(cardCache: Record<string, Card>, owned: Record<string, { qty: number; foilQty: number }>) {
  const out: Record<string, number> = {};
  for (const [id, e] of Object.entries(owned)) {
    const c = cardCache[id];
    if (!c) continue;
    const key = shortNumber(c.number || c.name);
    out[key] = (out[key] ?? 0) + e.qty + e.foilQty;
  }
  return out;
}

export function deckToText(deck: Deck, cardCache: Record<string, Card>) {
  const lines = Object.entries(deck.cards)
    .map(([id, n]) => {
      const c = cardCache[id];
      return `${n} ${c?.name ?? id}${c?.number ? ` (${c.number})` : ''}`;
    })
    .sort();
  const aps = Object.entries(deck.actionPoints ?? {})
    .map(([id, n]) => {
      const c = cardCache[id];
      return `${n} ${c?.name ?? id}${c?.number ? ` (${c.number})` : ''}`;
    })
    .sort();
  return `${deck.name}\n\n${lines.join('\n')}${aps.length ? `\n\nAction Points:\n${aps.join('\n')}` : ''}`;
}
