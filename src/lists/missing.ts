/**
 * The two automatic lists: what your decks need that you don't have. They never count toward
 * your collection; they're worked out from decks and collection whenever either changes.
 *
 * For a card, "have" is the copies already in the decks that want it plus copies free in your
 * binders; copies sitting in other decks are in use and don't count. "needed" is the total the
 * decks want. A card is listed while have < needed, e.g. "Edward Elric 5/6, needed in Purple
 * FMA, Blue Rem & Red Deck" (no deck is singled out as the one that's short).
 */
import { printingsOf } from '../deck/catalog';
import { inBinders, pulledEntries } from '../deck/copies';
import type { Card, CollectionEntry, Deck } from '../types';

/** A card on an automatic list: how many you have of how many needed. */
export interface MissingRow {
  card: Card;
  have: number;
  needed: number;
  /** Names of the decks that want it. */
  decks: string[];
}

/** What the decks want of one card (or printing), added up while going through them. */
type Want = { needed: number; inDecks: number; decks: Set<string>; card: Card; printingIds: string[] };

/** Copies of these printings free in binders. */
const freeInBinders = (collection: Record<string, CollectionEntry>, ids: string[]) =>
  ids.reduce((a, id) => a + inBinders(collection, id).reduce((b, x) => b + x.n, 0), 0);

/** A deck's slots (cards and Action Points) with how many of each it wants. */
function slotsOf(deck: Deck) {
  return [...Object.entries(deck.cards), ...Object.entries(deck.actionPoints ?? {})].filter(([, n]) => n > 0);
}

/** Missing Cards: per card (any printing). */
export function missingCards(decks: Deck[], cardCache: Record<string, Card>, collection: Record<string, CollectionEntry>): MissingRow[] {
  const wants = new Map<string, Want>();
  for (const deck of decks) {
    const pulled = pulledEntries(deck);
    for (const [slot, n] of slotsOf(deck)) {
      const printings = printingsOf(cardCache, slot);
      if (!printings.length) continue;
      const key = printings[0].id; // the card's regular printing
      const w = wants.get(key) ?? { needed: 0, inDecks: 0, decks: new Set<string>(), card: printings[0], printingIds: printings.map((p) => p.id) };
      w.needed += n;
      w.inDecks += pulled.filter((p) => p.slot === slot).reduce((a, p) => a + p.n, 0);
      w.decks.add(deck.name);
      wants.set(key, w);
    }
  }
  return rows(wants, collection);
}

/** Missing Alternate Printings: per alternate printing a deck asks for (not regular printings). */
export function missingPrintings(decks: Deck[], cardCache: Record<string, Card>, collection: Record<string, CollectionEntry>): MissingRow[] {
  const wants = new Map<string, Want>();
  for (const deck of decks) {
    const pulled = pulledEntries(deck);
    for (const [slot, n] of slotsOf(deck)) {
      const card = cardCache[slot];
      if (!card) continue;
      // Only alternate printings (★, promos…): a regular printing that's missing is in Missing Cards.
      if (printingsOf(cardCache, slot)[0]?.id === slot) continue;
      const w = wants.get(slot) ?? { needed: 0, inDecks: 0, decks: new Set<string>(), card, printingIds: [slot] };
      w.needed += n;
      // Only copies of this exact printing count (stand-ins don't).
      w.inDecks += pulled.filter((p) => p.slot === slot && p.cardId === slot).reduce((a, p) => a + p.n, 0);
      w.decks.add(deck.name);
      wants.set(slot, w);
    }
  }
  return rows(wants, collection);
}

/** The wants that aren't met, as list rows. */
function rows(wants: Map<string, Want>, collection: Record<string, CollectionEntry>): MissingRow[] {
  const out: MissingRow[] = [];
  for (const w of wants.values()) {
    const have = Math.min(w.needed, w.inDecks + freeInBinders(collection, w.printingIds));
    if (have < w.needed) out.push({ card: w.card, have, needed: w.needed, decks: [...w.decks] });
  }
  return out;
}

/** "Purple FMA", "Purple FMA & Blue Rem", "Purple FMA, Blue Rem & Red Deck" */
export function joinNames(names: string[]) {
  if (names.length <= 2) return names.join(' & ');
  return `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}`;
}
