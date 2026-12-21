/**
 * The two automatic lists: what your decks need that you don't have. They never count toward
 * your collection; they're worked out from decks and collection whenever either changes.
 *
 * For a card, "have" is the copies already in the decks that want it plus copies free in your
 * binders; copies sitting in other decks are in use and don't count. "needed" is the total the
 * decks want. A card is listed while have < needed, e.g. "Edward Elric: Missing 1, needed in Purple
 * FMA, Blue Rem & Red Deck". Decks left out (deck.notInMissing) don't count.
 *
 * By deck (missingByDeck): each deck's own shortfall. A deck's copies count for it only, and
 * spare copies in your binders go to the decks in order (the Decks screen's), so one spare copy
 * isn't counted for two decks.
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

/** One deck's missing cards (By Deck), and its total copies missing. */
export interface DeckMissing {
  deck: Deck;
  rows: { card: Card; missing: number }[];
  missing: number;
}

/** Which list: per card (any printing), or per alternate printing (only that printing counts). */
export type MissingKind = 'cards' | 'printings';

/** Decks the lists count (not those left out). */
export const countedDecks = (decks: Deck[]) => decks.filter((d) => !d.notInMissing);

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
  for (const deck of countedDecks(decks)) {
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
  for (const deck of countedDecks(decks)) {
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

/**
 * Missing cards (or alternate printings) per deck, for decks in the order given (the Decks
 * screen's); decks with nothing missing are left out. See the top of the file for how spare
 * copies are shared.
 */
export function missingByDeck(kind: MissingKind, decks: Deck[], cardCache: Record<string, Card>, collection: Record<string, CollectionEntry>): DeckMissing[] {
  /** Spare copies in binders still unclaimed, per card (or printing). */
  const spare = new Map<string, number>();
  const out: DeckMissing[] = [];
  for (const deck of countedDecks(decks)) {
    const pulled = pulledEntries(deck);
    // This deck's wants, per card (any printing) or per alternate printing.
    const wants = new Map<string, { card: Card; needed: number; inDeck: number; ids: string[] }>();
    for (const [slot, n] of slotsOf(deck)) {
      const printings = printingsOf(cardCache, slot);
      if (!printings.length) continue;
      let key: string;
      let card: Card;
      let ids: string[];
      let inDeck: number;
      if (kind === 'cards') {
        key = printings[0].id;
        card = printings[0];
        ids = printings.map((p) => p.id);
        inDeck = pulled.filter((p) => p.slot === slot).reduce((a, p) => a + p.n, 0);
      } else {
        if (printings[0].id === slot || !cardCache[slot]) continue;
        key = slot;
        card = cardCache[slot];
        ids = [slot];
        inDeck = pulled.filter((p) => p.slot === slot && p.cardId === slot).reduce((a, p) => a + p.n, 0);
      }
      const w = wants.get(key) ?? { card, needed: 0, inDeck: 0, ids };
      w.needed += n;
      w.inDeck += Math.min(n, inDeck);
      wants.set(key, w);
    }
    const rows: DeckMissing['rows'] = [];
    for (const [key, w] of wants) {
      const short = Math.max(0, w.needed - w.inDeck);
      if (!short) continue;
      if (!spare.has(key)) spare.set(key, freeInBinders(collection, w.ids));
      const take = Math.min(short, spare.get(key)!);
      spare.set(key, spare.get(key)! - take);
      if (short > take) rows.push({ card: w.card, missing: short - take });
    }
    if (rows.length) out.push({ deck, rows, missing: rows.reduce((a, r) => a + r.missing, 0) });
  }
  return out;
}
