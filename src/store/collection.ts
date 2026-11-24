/**
 * Arithmetic on the collection, shared by the store (useStore.ts) and undo (history.ts).
 *
 * A collection entry is one card, with how many copies sit in each place. A "place" is a binder id
 * or a deck ("deck:<id>", see deck/copies.ts). Everything here is a pure function: it returns new
 * objects and never changes the ones it was given, so React and the change history can tell what
 * changed by comparing references.
 *
 * foilQty: copies counted as foil by early versions of the app. Foils are separate printings now,
 * so nothing adds to it any more; it's still counted so those copies aren't lost.
 */
import type { BinderQty, CollectionEntry } from '../types';

/** Everything you own: card id -> where its copies are. */
export type Collection = Record<string, CollectionEntry>;

/** Copies in one place, foil or not. */
export const copies = (q: Pick<BinderQty, 'qty' | 'foilQty'> | undefined) => (q ? q.qty + q.foilQty : 0);

/** Copies of a card you own anywhere (binders and decks). */
export const ownedCount = (collection: Collection, cardId: string) => copies(collection[cardId]);

/** Add up a record of counts, e.g. a deck's cards: { cardId: copies }. */
export const sumCounts = (counts: Record<string, number> | undefined) => Object.values(counts ?? {}).reduce((a, n) => a + n, 0);

/** Two piles in the same place as one. The place keeps the date it first got the card. */
export const mergeQty = (existing: BinderQty | undefined, added: BinderQty): BinderQty =>
  existing ? { qty: existing.qty + added.qty, foilQty: existing.foilQty + added.foilQty, addedAt: existing.addedAt } : added;

/**
 * Build a card's entry from its places: empty places are dropped and the totals recomputed.
 * null when no copies are left (the card leaves the collection).
 */
export function makeEntry(cardId: string, places: Record<string, BinderQty>, addedAt: number): CollectionEntry | null {
  const binders: Record<string, BinderQty> = {};
  let qty = 0;
  let foilQty = 0;
  for (const [id, q] of Object.entries(places)) {
    if (copies(q) <= 0) continue;
    binders[id] = q;
    qty += q.qty;
    foilQty += q.foilQty;
  }
  return qty + foilQty > 0 ? { cardId, qty, foilQty, addedAt, binders } : null;
}

/** The collection with one card's places replaced (or the card removed, when they're all empty). */
export function withPlaces(collection: Collection, cardId: string, places: Record<string, BinderQty>, now: number): Collection {
  const entry = makeEntry(cardId, places, collection[cardId]?.addedAt ?? now);
  const next = { ...collection };
  if (entry) next[cardId] = entry;
  else delete next[cardId];
  return next;
}

/**
 * Empty a place of one card: its copies go to another place, or (to null) out of the collection.
 * Returns the collection unchanged when that place holds none.
 */
export function emptyPlace(collection: Collection, cardId: string, from: string, to: string | null): Collection {
  const entry = collection[cardId];
  const pile = entry?.binders[from];
  if (!pile || from === to) return collection;
  const places = { ...entry.binders };
  delete places[from];
  if (to) places[to] = mergeQty(places[to], pile);
  return withPlaces(collection, cardId, places, entry.addedAt);
}

/**
 * Move n copies of a card from one place to another: regular copies first, then old foil ones.
 * from null adds new copies; to null removes them. Returns the new collection and how many
 * copies actually moved (fewer than n when the place doesn't have that many).
 */
export function moveCopies(collection: Collection, cardId: string, from: string | null, to: string | null, n: number, now: number): { collection: Collection; moved: number } {
  const places = { ...collection[cardId]?.binders };
  let moved = n;
  let foil = 0;
  if (from) {
    const src = places[from];
    moved = Math.min(n, copies(src));
    if (!src || moved <= 0) return { collection, moved: 0 };
    const regular = Math.min(moved, src.qty);
    foil = moved - regular;
    places[from] = { ...src, qty: src.qty - regular, foilQty: src.foilQty - foil };
  }
  if (to && moved > 0) places[to] = mergeQty(places[to], { qty: moved - foil, foilQty: foil, addedAt: now });
  return { collection: withPlaces(collection, cardId, places, now), moved };
}
