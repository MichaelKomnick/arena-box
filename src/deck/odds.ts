/**
 * Deck Odds: the chance of having a card in hand, and of what your life cards hold, worked out
 * exactly (no simulation), so the numbers are the same every time.
 *
 * The setup (rule manual, Preparing to Play): shuffle the 50 cards, draw seven, mulligan once if
 * you like (the seven go to the bottom, draw seven new, reshuffle), then the next seven cards go
 * face down into your life area. Action Points aren't part of the 50.
 *
 * Everything comes from one formula: taking n cards from N, with k of the cards you want among
 * them, the chance of getting none is C(N-k, n) / C(N, n) (hypergeometric).
 */
import { triggerKind } from '../filters';
import type { Card } from '../types';

export const DECK_SIZE = 50;
export const HAND_SIZE = 7;
export const LIFE_SIZE = 7;
/** Cards left after the mulligan's first seven go to the bottom. */
const AFTER_MULLIGAN = DECK_SIZE - HAND_SIZE;

/**
 * Chance of none of k wanted cards in n cards taken from N: C(N-k, n) / C(N, n), worked out as
 * a product (N-k)/N × (N-k-1)/(N-1) × … so it never makes huge numbers.
 */
export function chanceOfNone(N: number, k: number, n: number): number {
  if (k <= 0 || n <= 0) return 1;
  if (n > N - k) return 0;
  let p = 1;
  for (let i = 0; i < n; i++) p *= (N - k - i) / (N - i);
  return p;
}

/** Chance of exactly j of k wanted cards in n cards from N: C(k, j) C(N-k, n-j) / C(N, n). */
export function chanceOfExactly(N: number, k: number, n: number, j: number): number {
  if (j < 0 || j > k || j > n || n - j > N - k) return 0;
  const lnC = (a: number, b: number) => lnFactorial(a) - lnFactorial(b) - lnFactorial(a - b);
  return Math.exp(lnC(k, j) + lnC(N - k, n - j) - lnC(N, n));
}

const lnFactorial = (n: number) => {
  let s = 0;
  for (let i = 2; i <= n; i++) s += Math.log(i);
  return s;
};

/**
 * Chance of at least one of k copies in hand once you've taken `more` cards after your opening
 * seven (draws of every kind, and life cards added to your hand: life cards are cards you haven't
 * seen, so each counts the same as a draw).
 *
 * Without a mulligan it's 7 + more cards from 50. With one, taken whenever the first seven has
 * no copy: the new seven come from the other 43, which hold all k; if that misses too, the deck
 * is reshuffled with 43 cards (the first seven, which had none, are back in it) and the next
 * `more` cards come from those.
 */
export function chanceInHand(k: number, more = 0): { plain: number; mulligan: number } {
  const plain = 1 - chanceOfNone(DECK_SIZE, k, HAND_SIZE + more);
  const first = 1 - chanceOfNone(DECK_SIZE, k, HAND_SIZE);
  const missAfter = chanceOfNone(AFTER_MULLIGAN, k, HAND_SIZE) * chanceOfNone(AFTER_MULLIGAN, k, more);
  return { plain, mulligan: first + (1 - first) * (1 - missAfter) };
}

/** Triggers that put a card in your hand when a life card shows them. */
export const HAND_TRIGGERS = ['Draw', 'Get', 'Raid'] as const;

/** One trigger kind's odds in your seven life cards and when you take damage. */
export interface TriggerOdds {
  kind: string;
  count: number;
  /** Expected number in your life cards. */
  expected: number;
  /** Chance your life cards hold at least one. */
  atLeastOne: number;
  /** Chance of exactly 0, 1, 2, … 7 in your life cards. */
  spread: number[];
  /** Chance that the first `damage` damage shows at least one. */
  byDamage: number;
}

/**
 * Life cards are the seven after your hand, which you never see, so they're seven random cards
 * from the deck; damage turns over random ones (the opponent picks, face down). This leaves out
 * the small shift a mulligan makes (keeping a hand with a card leaves fewer of it for life).
 */
export function triggerOdds(kind: string, count: number, damage: number): TriggerOdds {
  const spread = Array.from({ length: LIFE_SIZE + 1 }, (_, j) => chanceOfExactly(DECK_SIZE, count, LIFE_SIZE, j));
  return {
    kind,
    count,
    expected: (LIFE_SIZE * count) / DECK_SIZE,
    atLeastOne: 1 - chanceOfNone(DECK_SIZE, count, LIFE_SIZE),
    spread,
    byDamage: 1 - chanceOfNone(DECK_SIZE, count, damage),
  };
}

/** Copies in a deck by trigger kind ("Draw", "Get", "None", …), Action Points left out. */
export function triggerCounts(cards: Record<string, number>, cardCache: Record<string, Card>): Map<string, number> {
  const counts = new Map<string, number>();
  for (const [id, n] of Object.entries(cards)) {
    const c = cardCache[id];
    if (c) counts.set(triggerKind(c), (counts.get(triggerKind(c)) ?? 0) + n);
  }
  return counts;
}

/**
 * Cards to hand from damage: each point of damage turns over one life card, and a Draw, Get or
 * Raid trigger gives you a card (Raid only when you don't Raid instead, so it's "up to").
 */
export function cardsFromDamage(counts: Map<string, number>, damage: number) {
  const k = HAND_TRIGGERS.reduce((s, t) => s + (counts.get(t) ?? 0), 0);
  return {
    count: k,
    perHit: k / DECK_SIZE,
    expected: (damage * k) / DECK_SIZE,
    atLeastOne: 1 - chanceOfNone(DECK_SIZE, k, damage),
    raid: counts.get('Raid') ?? 0,
  };
}
