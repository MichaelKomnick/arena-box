/**
 * Putting together changes made on two devices. Pure functions, so they can be tested without the
 * app or iCloud.
 *
 * merge() is a three-way merge: base is what both devices had when they last synced, so each side's
 * changes since then are known. Counts add up (one device added 2 copies and the other removed 1:
 * 1 more than before). A name both changed keeps this device's. Something one device deleted stays
 * deleted, unless the other changed it since.
 *
 * combine() is for two collections that never synced, with no base: everything from both, and the
 * larger count where both have a card in the same place (adding them up would count a collection
 * that was copied over by hand twice).
 */
import { deckIdOf, deckLocation, isDeckLocation, pulledKey, returnOrder } from '../deck/copies';
import { Collection, makeEntry, mergeQty } from '../store/collection';
import type { Binder, BinderQty, CardList, Deck, Folder } from '../types';

/** What's backed up and synced. */
export interface CloudData {
  collection: Collection;
  binders: Binder[];
  decks: Deck[];
  lists: CardList[];
  /** Unset in data from app versions before folders. */
  folders?: Folder[];
}

/** Whether two values hold the same (objects in any key order; undefined the same as missing). */
export function same(a: any, b: any): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === b.length && a.every((x, i) => same(x, b[i]));
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => same(a[k], b[k]));
}

/** Nothing in it yet: no cards, decks or lists, and no binder but Unsorted. */
export const isEmptyData = (d: CloudData, unsorted: string) =>
  !Object.keys(d.collection).length && !d.decks.length && !d.lists.length && d.binders.every((b) => b.id === unsorted);

type Counts = Record<string, number>;
const keysOf = (...maps: (object | undefined)[]) => new Set(maps.flatMap((m) => Object.keys(m ?? {})));

/** How two counts come together; base is undefined in combine(). */
type Join = (base: number | undefined, mine: number, theirs: number) => number;
const addChanges: Join = (base, mine, theirs) => Math.max(0, mine + theirs - (base ?? 0));
const larger: Join = (_, mine, theirs) => Math.max(mine, theirs);

/** Two records of counts as one (counts of 0 are left out). */
function joinCounts(join: Join, base: Counts | undefined, mine: Counts | undefined, theirs: Counts | undefined): Counts {
  const out: Counts = {};
  for (const k of keysOf(mine, theirs)) {
    const n = join(base?.[k], mine?.[k] ?? 0, theirs?.[k] ?? 0);
    if (n > 0) out[k] = n;
  }
  return out;
}

/** Two collections as one, place by place. Places keep the earliest date they got the card. */
function joinCollections(join: Join, base: Collection | undefined, mine: Collection, theirs: Collection): Collection {
  const out: Collection = {};
  for (const id of keysOf(mine, theirs)) {
    const m = mine[id];
    const t = theirs[id];
    const places: Record<string, BinderQty> = {};
    for (const p of keysOf(m?.binders, t?.binders)) {
      const a = m?.binders[p];
      const b = t?.binders[p];
      places[p] = { qty: join(base?.[id]?.binders[p]?.qty, a?.qty ?? 0, b?.qty ?? 0), addedAt: Math.min(a?.addedAt ?? Infinity, b?.addedAt ?? Infinity) };
    }
    const entry = makeEntry(id, places, Math.min(m?.addedAt ?? Infinity, t?.addedAt ?? Infinity));
    if (entry) out[id] = entry;
  }
  return out;
}

/** The fields of a record: the side that changed one wins; this device's when both did. */
function joinFields<T extends object>(base: T | undefined, mine: T, theirs: T): T {
  const out: any = { ...theirs, ...mine };
  for (const k of keysOf(mine, theirs)) {
    const [b, m, t] = [base, mine, theirs].map((x) => (x as any)?.[k]);
    out[k] = base ? (same(m, b) ? t : m) : m ?? t;
    if (out[k] === undefined) delete out[k];
  }
  return out;
}

/**
 * Two lists of things with ids (binders, decks, lists) as one: mine in their order, then ones only
 * the other has. base undefined (combine): nothing counts as deleted.
 */
function joinById<T extends { id: string }>(base: T[] | undefined, mine: T[], theirs: T[], join: (base: T | undefined, mine: T, theirs: T) => T, unchanged: (a: T, b: T) => boolean, newFirst: boolean): T[] {
  const B = new Map((base ?? []).map((x) => [x.id, x]));
  const M = new Map(mine.map((x) => [x.id, x]));
  const T = new Map(theirs.map((x) => [x.id, x]));
  const kept: T[] = [];
  for (const m of mine) {
    const b = B.get(m.id);
    const t = T.get(m.id);
    if (t) kept.push(join(b, m, t));
    // Not on the other side: deleted there (unless changed here since), or new here.
    else if (!b || !unchanged(b, m)) kept.push(m);
  }
  const added = theirs.filter((t) => !M.has(t.id) && (!B.has(t.id) || !unchanged(B.get(t.id)!, t)));
  return newFirst ? [...added, ...kept] : [...kept, ...added];
}

/** Two versions of a deck as one. */
const joinDeck =
  (join: Join) =>
  (base: Deck | undefined, mine: Deck, theirs: Deck): Deck => {
    const deck: Deck = {
      ...joinFields(base, mine, theirs),
      cards: joinCounts(join, base?.cards, mine.cards, theirs.cards),
      updatedAt: Math.max(mine.updatedAt, theirs.updatedAt),
    };
    const actionPoints = joinCounts(join, base?.actionPoints, mine.actionPoints, theirs.actionPoints);
    const pulled = joinCounts(join, base?.pulled, mine.pulled, theirs.pulled);
    if (Object.keys(actionPoints).length || mine.actionPoints) deck.actionPoints = actionPoints;
    else delete deck.actionPoints;
    if (Object.keys(pulled).length || mine.pulled) deck.pulled = pulled;
    else delete deck.pulled;
    return deck;
  };

/** Two versions of a list as one. */
const joinList =
  (join: Join) =>
  (base: CardList | undefined, mine: CardList, theirs: CardList): CardList => ({
    ...joinFields(base, mine, theirs),
    cards: joinCounts(join, base?.cards, mine.cards, theirs.cards),
  });

/** Decks without when they were last touched, to tell whether one really changed. */
const sameDeck = (a: Deck, b: Deck) => same({ ...a, updatedAt: 0 }, { ...b, updatedAt: 0 });

/** Both, joined, then put back in order. */
function join(how: Join, base: CloudData | undefined, mine: CloudData, theirs: CloudData, unsorted: string): CloudData {
  return tidy(
    {
      collection: joinCollections(how, base?.collection, mine.collection, theirs.collection),
      binders: joinById<Binder>(base?.binders, mine.binders, theirs.binders, joinFields, same, false),
      decks: joinById<Deck>(base?.decks, mine.decks, theirs.decks, joinDeck(how), sameDeck, true),
      lists: joinById<CardList>(base?.lists, mine.lists, theirs.lists, joinList(how), same, false),
      folders: joinById<Folder>(base && (base.folders ?? []), mine.folders ?? [], theirs.folders ?? [], joinFields, same, false),
    },
    unsorted
  );
}

/** This device's and the other's changes since base, together. */
export function merge(base: CloudData, mine: CloudData, theirs: CloudData, unsorted: string): CloudData {
  theirs = withFolders(theirs, mine);
  if (same(mine, base)) return theirs;
  if (same(theirs, base)) return mine;
  return join(addChanges, base, mine, theirs, unsorted);
}

/** Two collections that never synced, together. */
export const combine = (mine: CloudData, theirs: CloudData, unsorted: string): CloudData => join(larger, undefined, mine, withFolders(theirs, mine), unsorted);

/** Data from an app version before folders has none: that device changed nothing about them, so it has this one's. */
const withFolders = (theirs: CloudData, mine: CloudData): CloudData => (theirs.folders ? theirs : { ...theirs, folders: mine.folders });

/**
 * Put joined data back in order, where the two sides' changes don't fit together:
 * - copies in a binder or deck that's gone go to Unsorted;
 * - a deck's record of its real copies (pulled) matches the copies it actually holds: copies it
 *   doesn't know about go to Unsorted, and copies it no longer has are forgotten.
 */
function tidy(data: CloudData, unsorted: string): CloudData {
  const binders = new Set(data.binders.map((b) => b.id));
  const deckIds = new Set(data.decks.map((d) => d.id));
  const collection: Collection = {};
  for (const [id, e] of Object.entries(data.collection)) {
    const places: Record<string, BinderQty> = {};
    const put = (place: string, q: BinderQty) => q.qty > 0 && (places[place] = mergeQty(places[place], q));
    for (const [place, q] of Object.entries(e.binders)) {
      if (!isDeckLocation(place)) put(binders.has(place) ? place : unsorted, q);
      else if (!deckIds.has(deckIdOf(place))) put(unsorted, q);
      else {
        const deck = data.decks.find((d) => d.id === deckIdOf(place))!;
        const known = returnOrder(deck, null).reduce((a, p) => a + (p.cardId === id ? p.n : 0), 0);
        put(place, { ...q, qty: Math.min(q.qty, known) });
        put(unsorted, { ...q, qty: q.qty - Math.min(q.qty, known) });
      }
    }
    collection[id] = makeEntry(id, places, e.addedAt)!;
  }
  const decks = data.decks.map((deck) => {
    let pulled = deck.pulled;
    const extra: Counts = {};
    for (const p of returnOrder(deck, null)) extra[p.cardId] = (extra[p.cardId] ?? 0) + p.n;
    for (const id of Object.keys(extra)) extra[id] -= collection[id]?.binders[deckLocation(deck.id)]?.qty ?? 0;
    for (const p of returnOrder(deck, null)) {
      const gone = Math.min(p.n, Math.max(0, extra[p.cardId]));
      if (!gone) continue;
      extra[p.cardId] -= gone;
      const key = pulledKey(p.slot, p.cardId, p.from);
      const { [key]: _, ...rest } = pulled!;
      pulled = p.n > gone ? { ...rest, [key]: p.n - gone } : rest;
    }
    return pulled === deck.pulled ? deck : { ...deck, pulled };
  });
  return { ...data, collection, decks };
}
