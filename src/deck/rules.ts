/**
 * Deck limits enforced while building: at most 4 copies of a card number (every printing counts
 * toward the same number), and at most 4 cards with each of the Color, Final and Special
 * triggers. Adding past either is refused (decks saved before these limits may still be over;
 * the deck screen warns about those). The app never calls a deck "legal": it can't know about
 * banned cards.
 */
import { triggerKind } from '../filters';
import { shortNumber } from '../scan/parse';
import type { Card, Deck } from '../types';

/** Copies of one card number a deck can hold (every printing counts). */
export const MAX_COPIES = 4;

export const LIMITED_TRIGGERS = ['Color', 'Final', 'Special'] as const;
export type LimitedTrigger = (typeof LIMITED_TRIGGERS)[number];
export const TRIGGER_LIMIT = 4;

/** Cards in the deck (not Action Points) with each limited trigger. */
export function triggerCounts(cards: Record<string, number>, cardCache: Record<string, Card>): Record<LimitedTrigger, number> {
  const out: Record<LimitedTrigger, number> = { Color: 0, Final: 0, Special: 0 };
  for (const [id, n] of Object.entries(cards)) {
    const c = cardCache[id];
    if (!c) continue;
    const t = triggerKind(c) as LimitedTrigger;
    if (t in out) out[t] += n;
  }
  return out;
}

/** Copies of a card's number in a deck, across all its printings. */
export function copiesOfNumber(cards: Record<string, number>, cardCache: Record<string, Card>, cardId: string) {
  const card = cardCache[cardId];
  if (!card) return cards[cardId] ?? 0;
  const key = shortNumber(card.number);
  return Object.entries(cards).reduce((a, [id, n]) => a + (cardCache[id] && shortNumber(cardCache[id].number) === key ? n : 0), 0);
}

/** The limited trigger a card has (Color, Final or Special), if any. */
export function limitedTrigger(card?: Card): LimitedTrigger | undefined {
  const t = card ? triggerKind(card) : '';
  return (LIMITED_TRIGGERS as readonly string[]).includes(t) ? (t as LimitedTrigger) : undefined;
}

/**
 * How many of `delta` copies can be added: not past 4 of the card's number, nor past 4 cards
 * with its trigger (if Color, Final or Special).
 */
export function allowedAdd(cards: Record<string, number>, cardCache: Record<string, Card>, cardId: string, delta: number) {
  if (delta <= 0) return delta;
  let room = MAX_COPIES - copiesOfNumber(cards, cardCache, cardId);
  const t = limitedTrigger(cardCache[cardId]);
  if (t) room = Math.min(room, TRIGGER_LIMIT - triggerCounts(cards, cardCache)[t]);
  return Math.max(0, Math.min(delta, room));
}

/** Why a card can't be added any more: its number has 4 copies, or its trigger has 4 cards. */
export function addBlockedBy(cards: Record<string, number>, cardCache: Record<string, Card>, cardId: string): 'copies' | LimitedTrigger | undefined {
  if (copiesOfNumber(cards, cardCache, cardId) >= MAX_COPIES) return 'copies';
  const t = limitedTrigger(cardCache[cardId]);
  if (t && triggerCounts(cards, cardCache)[t] >= TRIGGER_LIMIT) return t;
  return undefined;
}

/** Triggers over the limit, e.g. ["5 Final trigger cards"], for the deck's warning. */
export function triggerProblems(deck: Deck, cardCache: Record<string, Card>) {
  const counts = triggerCounts(deck.cards, cardCache);
  return LIMITED_TRIGGERS.filter((t) => counts[t] > TRIGGER_LIMIT).map((t) => `${counts[t]} ${t} trigger cards`);
}
