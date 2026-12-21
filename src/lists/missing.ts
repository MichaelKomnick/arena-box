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
import { binderCopies, copiesInSlot, PulledCopies, pulledEntries } from '../deck/copies';
import { joinWords } from '../textFormat';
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

/**
 * What one deck slot asks for on a list: the card (or alternate printing) it counts toward, its
 * printings whose spare copies cover it, and the copies already in the deck that count. Missing
 * Cards counts any printing; Missing Alternate Printings only alternate printings, and only
 * copies of that exact printing (stand-ins don't). Undefined: not on this list.
 */
function slotWant(kind: MissingKind, slot: string, pulled: PulledCopies[], cardCache: Record<string, Card>) {
  const printings = printingsOf(cardCache, slot);
  if (!printings.length) return undefined;
  if (kind === 'cards') return { key: printings[0].id, card: printings[0], ids: printings.map((p) => p.id), inDeck: copiesInSlot(pulled, slot) };
  // Only alternate printings (★, promos…): a regular printing that's missing is in Missing Cards.
  if (printings[0].id === slot || !cardCache[slot]) return undefined;
  return { key: slot, card: cardCache[slot], ids: [slot], inDeck: copiesInSlot(pulled, slot, true) };
}

/** Spare copies of these printings in binders. */
const spareCopies = (collection: Record<string, CollectionEntry>, ids: string[]) => ids.reduce((a, id) => a + binderCopies(collection, id), 0);

/** A deck's slots (cards and Action Points) with how many of each it wants. */
function slotsOf(deck: Deck) {
  return [...Object.entries(deck.cards), ...Object.entries(deck.actionPoints ?? {})].filter(([, n]) => n > 0);
}

/**
 * Every counted deck's wants added up per card (or printing): a card is listed while the copies
 * in those decks plus spare copies fall short of what they need.
 */
export function missingAll(kind: MissingKind, decks: Deck[], cardCache: Record<string, Card>, collection: Record<string, CollectionEntry>): MissingRow[] {
  const wants = new Map<string, { card: Card; ids: string[]; needed: number; inDecks: number; decks: Set<string> }>();
  for (const deck of countedDecks(decks)) {
    const pulled = pulledEntries(deck);
    for (const [slot, n] of slotsOf(deck)) {
      const want = slotWant(kind, slot, pulled, cardCache);
      if (!want) continue;
      const w = wants.get(want.key) ?? { card: want.card, ids: want.ids, needed: 0, inDecks: 0, decks: new Set<string>() };
      w.needed += n;
      w.inDecks += want.inDeck;
      w.decks.add(deck.name);
      wants.set(want.key, w);
    }
  }
  const out: MissingRow[] = [];
  for (const w of wants.values()) {
    const have = Math.min(w.needed, w.inDecks + spareCopies(collection, w.ids));
    if (have < w.needed) out.push({ card: w.card, have, needed: w.needed, decks: [...w.decks] });
  }
  return out;
}

/** Missing Cards: per card (any printing). */
export const missingCards = (decks: Deck[], cardCache: Record<string, Card>, collection: Record<string, CollectionEntry>) => missingAll('cards', decks, cardCache, collection);

/** Missing Alternate Printings: per alternate printing a deck asks for (not regular printings). */
export const missingPrintings = (decks: Deck[], cardCache: Record<string, Card>, collection: Record<string, CollectionEntry>) => missingAll('printings', decks, cardCache, collection);

/** "Purple FMA", "Purple FMA & Blue Rem", "Purple FMA, Blue Rem & Red Deck" */
export const joinNames = (names: string[]) => joinWords(names, '&', false);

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
      const want = slotWant(kind, slot, pulled, cardCache);
      if (!want) continue;
      const w = wants.get(want.key) ?? { card: want.card, needed: 0, inDeck: 0, ids: want.ids };
      w.needed += n;
      w.inDeck += Math.min(n, want.inDeck);
      wants.set(want.key, w);
    }
    const rows: DeckMissing['rows'] = [];
    for (const [key, w] of wants) {
      const short = Math.max(0, w.needed - w.inDeck);
      if (!short) continue;
      if (!spare.has(key)) spare.set(key, spareCopies(collection, w.ids));
      const take = Math.min(short, spare.get(key)!);
      spare.set(key, spare.get(key)! - take);
      if (short > take) rows.push({ card: w.card, missing: short - take });
    }
    if (rows.length) out.push({ deck, rows, missing: rows.reduce((a, r) => a + r.missing, 0) });
  }
  return out;
}
