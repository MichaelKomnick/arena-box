/**
 * Real copies in decks. A deck lists the printings it wants (deck.cards: its slots); copies you
 * put in it move out of their binder into the deck, which is a place in the collection like a
 * binder (collection binders key "deck:<id>"), so they still count as owned.
 *
 * deck.pulled remembers each copy's slot, printing and origin binder ("slot|card|from"): a slot
 * can be filled by its own printing or by another printing of the same card as a stand-in
 * (e.g. a regular Edward Elric in an SR★★ slot), and copies go back to the binder they came from.
 */
import { shortNumber } from '../scan/parse';
import type { Card, CollectionEntry, Deck } from '../types';
import { isActionPoint, printingGroups } from './catalog';

export const deckLocation = (deckId: string) => `deck:${deckId}`;
export const isDeckLocation = (key: string) => key.startsWith('deck:');
export const deckIdOf = (location: string) => location.slice(5);

/** "slot|card|from"; from is '' for copies marked owned in the deck (no binder of origin). */
export const pulledKey = (slot: string, cardId: string, from: string) => `${slot}|${cardId}|${from}`;

export interface PulledCopies {
  slot: string;
  cardId: string;
  from: string;
  n: number;
}

export function pulledEntries(deck: Deck): PulledCopies[] {
  return Object.entries(deck.pulled ?? {})
    .filter(([, n]) => n > 0)
    .map(([key, n]) => {
      const [slot, cardId, from] = key.split('|');
      return { slot, cardId, from: from ?? '', n };
    });
}

/** Cards by short number, built once per catalog (the deck screen asks for every card on each redraw). */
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

/** Every printing of the card in a slot (same number and name), regular first. */
export function slotPrintings(cardCache: Record<string, Card>, slotId: string): Card[] {
  const slot = cardCache[slotId];
  if (!slot) return [];
  const same = cardsWithNumber(cardCache, shortNumber(slot.number));
  return printingGroups(same).find((g) => g.printings.some((p) => p.id === slotId))?.printings ?? [slot];
}

/** Copies of a printing in binders (not in decks), per binder, most first. */
export function inBinders(collection: Record<string, CollectionEntry>, cardId: string): { binderId: string; n: number }[] {
  return Object.entries(collection[cardId]?.binders ?? {})
    .filter(([b]) => !isDeckLocation(b))
    .map(([binderId, q]) => ({ binderId, n: q.qty + q.foilQty }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n);
}

/** Copies of a printing in any deck. */
export function inDecks(collection: Record<string, CollectionEntry>, cardId: string) {
  return Object.entries(collection[cardId]?.binders ?? {})
    .filter(([b]) => isDeckLocation(b))
    .reduce((a, [, q]) => a + q.qty + q.foilQty, 0);
}

export interface SlotStatus {
  slot: Card;
  needed: number;
  /** Copies in the deck for this slot: exact printing, and other printings standing in. */
  exact: number;
  standIns: number;
  inDeck: number;
  /** Copies in binders that could be pulled: the slot's printing, and other printings. */
  availableExact: number;
  availableOther: number;
  /** Copies of the slot's printing still to get (not in this deck or any binder). */
  toCollect: number;
  /** Copies of the card (any printing) still to get. */
  notOwned: number;
  /** Owned per printing: in binders and in decks. */
  printings: { card: Card; inBinders: number; inDecks: number }[];
  /**
   * Other cards that can stand in for this slot, after its own printings: for an Action Point,
   * any other Action Point you own, from any set (e.g. Denji's while you collect Power's).
   */
  others: { card: Card; inBinders: number; inDecks: number }[];
}

export function slotStatus(deck: Deck, slotId: string, cardCache: Record<string, Card>, collection: Record<string, CollectionEntry>): SlotStatus | null {
  const slot = cardCache[slotId];
  if (!slot) return null;
  // A slot is a deck card or an Action Point (both are tracked the same way).
  const needed = (deck.cards[slotId] ?? 0) + (deck.actionPoints?.[slotId] ?? 0);
  const mine = pulledEntries(deck).filter((p) => p.slot === slotId);
  const exact = mine.filter((p) => p.cardId === slotId).reduce((a, p) => a + p.n, 0);
  const standIns = mine.filter((p) => p.cardId !== slotId).reduce((a, p) => a + p.n, 0);
  const printings = slotPrintings(cardCache, slotId).map((card) => ({
    card,
    inBinders: inBinders(collection, card.id).reduce((a, x) => a + x.n, 0),
    inDecks: inDecks(collection, card.id),
  }));
  // Action Points: any other Action Point you own can stand in.
  const own = new Set(printings.map((p) => p.card.id));
  const others = isActionPoint(slot)
    ? Object.keys(collection)
        .filter((id) => !own.has(id) && cardCache[id] && isActionPoint(cardCache[id]))
        .map((id) => ({ card: cardCache[id], inBinders: inBinders(collection, id).reduce((a, x) => a + x.n, 0), inDecks: inDecks(collection, id) }))
        .filter((o) => o.inBinders + o.inDecks > 0)
    : [];
  const availableExact = printings.find((p) => p.card.id === slotId)?.inBinders ?? 0;
  const availableOther = [...printings.filter((p) => p.card.id !== slotId), ...others].reduce((a, p) => a + p.inBinders, 0);
  return {
    slot,
    needed,
    exact,
    standIns,
    inDeck: exact + standIns,
    availableExact,
    availableOther,
    toCollect: Math.max(0, needed - exact - availableExact),
    notOwned: Math.max(0, needed - exact - standIns - availableExact - availableOther),
    printings,
    others,
  };
}

export interface DeckSummary {
  needed: number;
  inDeck: number;
  standIns: number;
  /** Copies that could be pulled now (with the deck's pull setting). */
  canPull: number;
  toCollect: number;
  notOwned: number;
}

/** Every slot: the deck's cards, then its Action Points. */
export const deckSlots = (deck: Deck) => [...Object.keys(deck.cards), ...Object.keys(deck.actionPoints ?? {})];

/**
 * Totals over the deck's cards ('cards', default), its Action Points ('ap') or both ('all').
 * canPull counts any printing (Pull All uses any printing).
 */
export function deckSummary(deck: Deck, cardCache: Record<string, Card>, collection: Record<string, CollectionEntry>, which: 'cards' | 'ap' | 'all' = 'cards'): DeckSummary {
  const out: DeckSummary = { needed: 0, inDeck: 0, standIns: 0, canPull: 0, toCollect: 0, notOwned: 0 };
  const ids = which === 'cards' ? Object.keys(deck.cards) : which === 'ap' ? Object.keys(deck.actionPoints ?? {}) : deckSlots(deck);
  for (const id of ids) {
    const st = slotStatus(deck, id, cardCache, collection);
    if (!st) continue;
    out.needed += st.needed;
    out.inDeck += Math.min(st.inDeck, st.needed);
    out.standIns += st.standIns;
    out.canPull += Math.min(Math.max(0, st.needed - st.inDeck), st.availableExact + st.availableOther);
    out.toCollect += st.toCollect;
    out.notOwned += st.notOwned;
  }
  return out;
}

/** One printing to pull for a slot. */
export interface PullChoice {
  slot: string;
  cardId: string;
  n: number;
}

/**
 * What a pull would take for a slot (any printing): the slot's own printing first, then the
 * others in order, up to what it still needs. choice: true when there's something to decide:
 * copies of more than one printing are available and more than the slot needs, or the pull
 * would use other Action Points as stand-ins.
 */
export function defaultPull(st: SlotStatus): { picks: PullChoice[]; choice: boolean } {
  let want = Math.max(0, st.needed - st.inDeck);
  // The slot's own printing, its other printings, then (Action Points) other Action Points.
  const avail = [st.printings.find((p) => p.card.id === st.slot.id), ...st.printings.filter((p) => p.card.id !== st.slot.id), ...st.others].filter(
    (p): p is SlotStatus['printings'][number] => !!p && p.inBinders > 0
  );
  const total = avail.reduce((a, p) => a + p.inBinders, 0);
  const picks: PullChoice[] = [];
  for (const p of avail) {
    if (want <= 0) break;
    const n = Math.min(want, p.inBinders);
    picks.push({ slot: st.slot.id, cardId: p.card.id, n });
    want -= n;
  }
  // Other Action Points as stand-ins are always a choice (which set's art you play is yours to pick).
  const otherIds = new Set(st.others.map((o) => o.card.id));
  return { picks, choice: (avail.length > 1 && total > Math.max(0, st.needed - st.inDeck)) || picks.some((p) => otherIds.has(p.cardId)) };
}

/**
 * Where copies taken out of a deck would go by default ("Return To Their Binders"), in the same
 * order returnFromDeck uses (stand-ins first): each copy's origin binder, or Unsorted when that
 * binder was deleted or the copy was marked owned straight into the deck. slotId null: every
 * slot; n null: all. Returns binder id -> copies.
 */
export function returnPlan(deck: Deck, slotId: string | null, n: number | null, binderIds: Set<string>, unsortedId: string): Map<string, number> {
  const out = new Map<string, number>();
  let want = n ?? Infinity;
  const entries = pulledEntries(deck)
    .filter((p) => slotId == null || p.slot === slotId)
    .sort((a, b) => Number(a.cardId === a.slot) - Number(b.cardId === b.slot));
  for (const p of entries) {
    if (want <= 0) break;
    const k = Math.min(want, p.n);
    const to = p.from && binderIds.has(p.from) ? p.from : unsortedId;
    out.set(to, (out.get(to) ?? 0) + k);
    want -= k;
  }
  return out;
}
