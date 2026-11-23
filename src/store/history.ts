/**
 * Change history: every change to the collection, binders and decks is kept as an entry that
 * can be undone later (History screens). Pure functions, so they can be tested without the app.
 *
 * An entry stores what changed, not a copy of everything: "Rem 048 in Main Binder: 4 -> 0".
 * Undoing applies the opposite change to the collection as it is now, so it stays correct
 * after later changes; anything it can't put back is reported (e.g. cards since removed).
 */
import type { Binder, BinderQty, Card, CollectionEntry, Deck } from '../types';

/** Keep entries this long, and at most this many. */
export const HISTORY_DAYS = 90;
export const HISTORY_LIMIT = 5000;

/** Copies of one card in one binder, before and after (regular, foil). */
export interface CardChange {
  cardId: string;
  binderId: string;
  q0: number;
  q1: number;
  f0: number;
  f1: number;
}

/** Copies of one card in one deck (or its Action Points, or its real copies' record), before and after. */
export interface DeckCardChange {
  deckId: string;
  /** A card id; for pulled, the deck's "slot|card|from" key (see deck/copies.ts). */
  cardId: string;
  ap?: boolean;
  /** A change to which real copies fill the deck (deck.pulled). */
  pulled?: boolean;
  n0: number;
  n1: number;
}

/** A binder created (before missing), deleted (after missing) or renamed. */
export interface BinderChange {
  id: string;
  before?: Binder;
  after?: Binder;
}

/** A deck's settings: everything except its cards. */
export type DeckInfo = Omit<Deck, 'cards' | 'actionPoints' | 'pulled' | 'updatedAt'>;

/** A deck created, deleted, or with changed name, set, colors or notes. */
export interface DeckChange {
  id: string;
  before?: DeckInfo;
  after?: DeckInfo;
}

export interface Changes {
  cards: CardChange[];
  deckCards: DeckCardChange[];
  binders: BinderChange[];
  decks: DeckChange[];
}

export interface HistoryEntry extends Changes {
  id: string;
  /** When the change was made (the latest part, for merged entries). */
  at: number;
  /** What the user did, e.g. "Removed 37 cards from Main Binder". */
  title: string;
  /** What kind of change it was (see describe). */
  action: string;
  /** Changes with the same key made close together become one entry (tapping + four times). */
  mergeKey?: string;
  /** This entry undid (or redid) another entry. */
  undoOf?: string;
  /** Set once this entry has been undone, to the undo entry's id. */
  undoneBy?: string;
}

/** The parts of the app's data the history follows. */
export interface Tracked {
  collection: Record<string, CollectionEntry>;
  binders: Binder[];
  decks: Deck[];
}

const deckInfo = (d: Deck): DeckInfo => {
  const { cards, actionPoints, pulled, updatedAt, ...info } = d;
  return info;
};
const sameInfo = (a: DeckInfo, b: DeckInfo) =>
  a.name === b.name && a.series === b.series && (a.notes ?? '') === (b.notes ?? '') && (a.colors ?? []).join() === (b.colors ?? []).join();

export const isEmpty = (c: Changes) => !c.cards.length && !c.deckCards.length && !c.binders.length && !c.decks.length;

/** What changed between two versions of the data. Unchanged parts are skipped by reference. */
export function diff(a: Tracked, b: Tracked): Changes {
  const cards: CardChange[] = [];
  if (a.collection !== b.collection) {
    for (const id of new Set([...Object.keys(a.collection), ...Object.keys(b.collection)])) {
      const e0 = a.collection[id];
      const e1 = b.collection[id];
      if (e0 === e1) continue;
      for (const bid of new Set([...Object.keys(e0?.binders ?? {}), ...Object.keys(e1?.binders ?? {})])) {
        const x = e0?.binders[bid];
        const y = e1?.binders[bid];
        const c = { cardId: id, binderId: bid, q0: x?.qty ?? 0, q1: y?.qty ?? 0, f0: x?.foilQty ?? 0, f1: y?.foilQty ?? 0 };
        if (c.q0 !== c.q1 || c.f0 !== c.f1) cards.push(c);
      }
    }
  }

  const binders: BinderChange[] = [];
  if (a.binders !== b.binders) {
    const before = new Map(a.binders.map((x) => [x.id, x]));
    const after = new Map(b.binders.map((x) => [x.id, x]));
    for (const id of new Set([...before.keys(), ...after.keys()])) {
      const x = before.get(id);
      const y = after.get(id);
      if (x === y || (x && y && x.name === y.name)) continue;
      binders.push({ id, before: x, after: y });
    }
  }

  const deckCards: DeckCardChange[] = [];
  const decks: DeckChange[] = [];
  if (a.decks !== b.decks) {
    const before = new Map(a.decks.map((x) => [x.id, x]));
    const after = new Map(b.decks.map((x) => [x.id, x]));
    for (const id of new Set([...before.keys(), ...after.keys()])) {
      const x = before.get(id);
      const y = after.get(id);
      if (x === y) continue;
      if (!x || !y || !sameInfo(deckInfo(x), deckInfo(y))) decks.push({ id, before: x && deckInfo(x), after: y && deckInfo(y) });
      for (const kind of ['cards', 'ap', 'pulled'] as const) {
        const pick = (d?: Deck) => (kind === 'ap' ? d?.actionPoints : kind === 'pulled' ? d?.pulled : d?.cards) ?? {};
        const m0 = pick(x);
        const m1 = pick(y);
        for (const cid of new Set([...Object.keys(m0), ...Object.keys(m1)])) {
          const n0 = m0[cid] ?? 0;
          const n1 = m1[cid] ?? 0;
          if (n0 !== n1) deckCards.push({ deckId: id, cardId: cid, ...(kind === 'ap' ? { ap: true } : kind === 'pulled' ? { pulled: true } : {}), n0, n1 });
        }
      }
    }
  }
  return { cards, deckCards, binders, decks };
}

/** Two changes in a row as one: the first one's "before", the second one's "after". */
export function combine(first: Changes, second: Changes): Changes {
  const cards = new Map(first.cards.map((c) => [`${c.cardId}|${c.binderId}`, { ...c }]));
  for (const c of second.cards) {
    const k = `${c.cardId}|${c.binderId}`;
    const p = cards.get(k);
    cards.set(k, p ? { ...p, q1: c.q1, f1: c.f1 } : { ...c });
  }
  const deckKey = (c: DeckCardChange) => `${c.deckId}|${c.cardId}|${!!c.ap}|${!!c.pulled}`;
  const deckCards = new Map(first.deckCards.map((c) => [deckKey(c), { ...c }]));
  for (const c of second.deckCards) {
    const k = deckKey(c);
    const p = deckCards.get(k);
    deckCards.set(k, p ? { ...p, n1: c.n1 } : { ...c });
  }
  const binders = new Map(first.binders.map((c) => [c.id, { ...c }]));
  for (const c of second.binders) {
    const p = binders.get(c.id);
    binders.set(c.id, p ? { ...p, after: c.after } : { ...c });
  }
  const decks = new Map(first.decks.map((c) => [c.id, { ...c }]));
  for (const c of second.decks) {
    const p = decks.get(c.id);
    decks.set(c.id, p ? { ...p, after: c.after } : { ...c });
  }
  return {
    cards: [...cards.values()].filter((c) => c.q0 !== c.q1 || c.f0 !== c.f1),
    deckCards: [...deckCards.values()].filter((c) => c.n0 !== c.n1),
    binders: [...binders.values()].filter((c) => (c.before || c.after) && !(c.before && c.after && c.before.name === c.after.name)),
    decks: [...decks.values()].filter((c) => (c.before || c.after) && !(c.before && c.after && sameInfo(c.before, c.after))),
  };
}

/** Names for titles: cards from the catalog, binders and decks from before or after the change. */
export interface Names {
  card: (id: string) => Card | undefined;
  binder: (id: string) => string | undefined;
  deck: (id: string) => string | undefined;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const quoted = (s: string | undefined, fallback: string) => (s ? `"${s}"` : fallback);

/** Copies of cards, as "4 Rem (048)" for one card or "37 cards" for several. */
function cardsPhrase(ids: Set<string>, count: number, names: Names) {
  if (ids.size === 1) {
    const card = names.card([...ids][0]);
    if (card) return `${count} ${card.name}`;
  }
  return plural(count, 'card');
}

function placesPhrase(ids: string[], names: Names, kind: 'binder' | 'deck') {
  if (ids.length === 1) return (kind === 'binder' ? names.binder(ids[0]) : names.deck(ids[0])) ?? `a deleted ${kind}`;
  return plural(ids.length, kind);
}

/** A plain description of a change, e.g. "Moved 12 cards from Unsorted to Re:Zero Box". */
export function describe(action: string, c: Changes, names: Names): string {
  if (action === 'import') return 'Restored a backup';

  // Binders and decks created, deleted or renamed: say that first.
  const bc = c.binders[0];
  if (bc) {
    if (!bc.before) return `Created binder ${quoted(bc.after?.name, 'binder')}`;
    if (!bc.after) {
      const removed = c.cards.filter((x) => x.binderId === bc.id).reduce((a, x) => a + x.q0 + x.f0, 0);
      const moved = c.cards.filter((x) => x.binderId !== bc.id && x.q1 + x.f1 > x.q0 + x.f0).length > 0;
      const tail = removed ? (moved ? ` (its ${plural(removed, 'card')} moved)` : ` and its ${plural(removed, 'card')}`) : '';
      return `Deleted binder ${quoted(bc.before.name, 'binder')}${tail}`;
    }
    return `Renamed binder ${quoted(bc.before.name, 'binder')} to ${quoted(bc.after.name, 'binder')}`;
  }
  const dc = c.decks[0];
  if (dc) {
    if (!dc.before) return `Created deck ${quoted(dc.after?.name, 'deck')}`;
    if (!dc.after) return `Deleted deck ${quoted(dc.before.name, 'deck')}`;
    const parts: string[] = [];
    if (dc.before.name !== dc.after.name) return `Renamed deck ${quoted(dc.before.name, 'deck')} to ${quoted(dc.after.name, 'deck')}`;
    if (dc.before.series !== dc.after.series || (dc.before.colors ?? []).join() !== (dc.after.colors ?? []).join()) parts.push('set and colors');
    if ((dc.before.notes ?? '') !== (dc.after.notes ?? '')) parts.push('notes');
    if (parts.length) return `Changed the ${parts.join(' and ')} of ${quoted(dc.after.name, 'a deck')}`;
  }

  if (c.cards.length) {
    // Copies gained or lost per binder.
    const net = new Map<string, number>();
    const ids = new Set<string>();
    for (const x of c.cards) {
      net.set(x.binderId, (net.get(x.binderId) ?? 0) + (x.q1 + x.f1) - (x.q0 + x.f0));
      ids.add(x.cardId);
    }
    const gained = [...net].filter(([, n]) => n > 0);
    const lost = [...net].filter(([, n]) => n < 0);
    const up = gained.reduce((a, [, n]) => a + n, 0);
    const down = -lost.reduce((a, [, n]) => a + n, 0);
    const verb = action === 'scan' ? 'Scanned' : 'Added';
    if (up && down && up === down) return `Moved ${cardsPhrase(ids, up, names)} from ${placesPhrase(lost.map(([b]) => b), names, 'binder')} to ${placesPhrase(gained.map(([b]) => b), names, 'binder')}`;
    if (up && !down) return `${verb} ${cardsPhrase(ids, up, names)} ${action === 'scan' ? 'into' : 'to'} ${placesPhrase(gained.map(([b]) => b), names, 'binder')}`;
    if (down && !up) return `Removed ${cardsPhrase(ids, down, names)} from ${placesPhrase(lost.map(([b]) => b), names, 'binder')}`;
    if (action === 'scan') return `Corrected scanned cards in ${placesPhrase([...net.keys()], names, 'binder')}`;
    return `Changed ${plural(ids.size, 'card')} in ${placesPhrase([...net.keys()], names, 'binder')}`;
  }

  if (c.deckCards.some((x) => !x.pulled)) {
    c = { ...c, deckCards: c.deckCards.filter((x) => !x.pulled) };
    const deckIds = [...new Set(c.deckCards.map((x) => x.deckId))];
    const where = placesPhrase(deckIds, names, 'deck');
    const ap = c.deckCards.every((x) => x.ap);
    const ids = new Set(c.deckCards.map((x) => x.cardId));
    const up = c.deckCards.reduce((a, x) => a + Math.max(0, x.n1 - x.n0), 0);
    const down = c.deckCards.reduce((a, x) => a + Math.max(0, x.n0 - x.n1), 0);
    const what = (n: number) => (ap ? plural(n, 'Action Point') : cardsPhrase(ids, n, names));
    if (up && !down) return `Added ${what(up)} to ${where}`;
    if (down && !up) return `Removed ${what(down)} from ${where}`;
    return `Changed ${ap ? 'Action Points' : 'cards'} in ${where}`;
  }
  return 'Changed your collection';
}

/** Copies a change adds (positive) or removes (negative), for the detail screen. */
export const cardDelta = (c: CardChange) => c.q1 + c.f1 - (c.q0 + c.f0);

/** Entries that touched a binder or a deck (for their History screens). */
export function touchesBinder(e: HistoryEntry, binderId: string) {
  return e.cards.some((c) => c.binderId === binderId) || e.binders.some((b) => b.id === binderId);
}
export function touchesDeck(e: HistoryEntry, deckId: string) {
  return e.deckCards.some((c) => c.deckId === deckId) || e.decks.some((d) => d.id === deckId) || e.cards.some((c) => c.binderId === `deck:${deckId}`);
}

/** Drop entries older than HISTORY_DAYS and past HISTORY_LIMIT (newest first). */
export function prune(history: HistoryEntry[], now: number) {
  const cutoff = now - HISTORY_DAYS * 24 * 60 * 60 * 1000;
  return history.filter((e) => e.at >= cutoff).slice(0, HISTORY_LIMIT);
}

/**
 * Undo an entry against the data as it is now. Returns the new data and, in plain words,
 * anything that couldn't be put back.
 */
export function revert(
  now: Tracked,
  e: Changes,
  names: Names,
  unsortedId: string,
  at: number,
  /** For a binder the change created that holds cards now: move them (default Unsorted) or remove them. */
  binderCards?: { moveTo?: string; deleteCards?: boolean }
): Tracked & { problems: string[] } {
  const problems: string[] = [];
  let binders = [...now.binders];
  const decks = new Map(now.decks.map((d) => [d.id, d]));
  const collection = { ...now.collection };
  // A deck counts as a place for copies ("deck:<id>") while the deck exists.
  const binderExists = (id: string) => binders.some((b) => b.id === id) || (id.startsWith('deck:') && decks.has(id.slice(5)));

  // 1. Bring back deleted binders and decks, and undo renames and setting changes.
  for (const b of e.binders) {
    if (!b.before) continue;
    const i = binders.findIndex((x) => x.id === b.id);
    if (i < 0) binders = [...binders, b.before].sort((x, y) => x.createdAt - y.createdAt);
    else if (b.after && binders[i].name === b.after.name) binders[i] = { ...binders[i], name: b.before.name };
  }
  for (const d of e.decks) {
    if (!d.before) continue;
    const cur = decks.get(d.id);
    if (!cur) decks.set(d.id, { ...d.before, cards: {}, actionPoints: {}, pulled: {}, updatedAt: at });
    else if (d.after) {
      const next = { ...cur };
      if (cur.name === d.after.name) next.name = d.before.name;
      if (cur.series === d.after.series && (cur.colors ?? []).join() === (d.after.colors ?? []).join()) {
        next.series = d.before.series;
        next.colors = d.before.colors;
      }
      if ((cur.notes ?? '') === (d.after.notes ?? '')) next.notes = d.before.notes;
      decks.set(d.id, { ...next, updatedAt: at });
    }
  }

  // 2. Put copies back the other way.
  for (const c of e.cards) {
    let binderId = c.binderId;
    const dq = c.q0 - c.q1;
    const df = c.f0 - c.f1;
    const gives = dq > 0 || df > 0;
    if (!binderExists(binderId)) {
      if (!gives) continue; // nothing to take out of a binder that's gone
      problems.push(`${names.card(c.cardId)?.name ?? 'A card'} went to Unsorted (its binder was deleted)`);
      binderId = unsortedId;
    }
    const entry = collection[c.cardId];
    const cur: BinderQty = entry?.binders[binderId] ?? { qty: 0, foilQty: 0, addedAt: at };
    const qty = cur.qty + dq;
    const foilQty = cur.foilQty + df;
    const short = Math.max(0, -qty) + Math.max(0, -foilQty);
    if (short) problems.push(`${short} ${names.card(c.cardId)?.name ?? 'card'} ${short === 1 ? 'was' : 'were'} no longer in ${names.binder(binderId) ?? 'that binder'}`);
    const binderMap = { ...entry?.binders, [binderId]: { ...cur, qty: Math.max(0, qty), foilQty: Math.max(0, foilQty) } };
    const next = totals(c.cardId, binderMap, entry?.addedAt ?? at);
    if (next) collection[c.cardId] = next;
    else delete collection[c.cardId];
  }
  for (const c of e.deckCards) {
    const d = decks.get(c.deckId);
    if (!d) {
      if (c.n0 > c.n1 && !c.pulled) problems.push(`${names.card(c.cardId)?.name ?? 'A card'} couldn't go back into ${names.deck(c.deckId) ?? 'its deck'} (the deck was deleted)`);
      continue;
    }
    // The record of real copies follows the copies themselves (reported with the collection).
    const field = c.pulled ? 'pulled' : c.ap ? 'actionPoints' : 'cards';
    const map = { ...d[field] };
    const n = (map[c.cardId] ?? 0) + (c.n0 - c.n1);
    if (n < 0 && !c.pulled) problems.push(`${-n} ${names.card(c.cardId)?.name ?? 'card'} ${n === -1 ? 'was' : 'were'} no longer in ${d.name}`);
    if (n > 0) map[c.cardId] = n;
    else delete map[c.cardId];
    decks.set(d.id, { ...d, [field]: map, updatedAt: at });
  }

  // 3. Remove binders and decks the change created. Cards added to such a binder since then go
  //    where the person chose (asked first, like deleting a binder), else to Unsorted.
  for (const b of e.binders) {
    if (b.before || !binderExists(b.id) || b.id === unsortedId) continue;
    const target = binderCards?.moveTo && binderCards.moveTo !== b.id && binderExists(binderCards.moveTo) ? binderCards.moveTo : unsortedId;
    let moved = 0;
    for (const [cardId, entry] of Object.entries(collection)) {
      const q = entry.binders[b.id];
      if (!q) continue;
      moved += q.qty + q.foilQty;
      const map = { ...entry.binders };
      delete map[b.id];
      if (!binderCards?.deleteCards) {
        const t = map[target];
        map[target] = { qty: (t?.qty ?? 0) + q.qty, foilQty: (t?.foilQty ?? 0) + q.foilQty, addedAt: t?.addedAt ?? q.addedAt };
      }
      const next = totals(cardId, map, entry.addedAt);
      if (next) collection[cardId] = next;
      else delete collection[cardId];
    }
    if (moved && !binderCards) problems.push(`${plural(moved, 'card')} added to "${b.after?.name}" since then moved to Unsorted`);
    binders = binders.filter((x) => x.id !== b.id);
  }
  for (const d of e.decks) if (!d.before) decks.delete(d.id);

  // Keep the decks' order: restored ones go back where they were (newest first by creation).
  const deckList = [...decks.values()].sort((a, b) => b.createdAt - a.createdAt);
  return { collection, binders, decks: deckList, problems };
}

/** Same rule as the store: totals over binders, null when no copies are left. */
function totals(cardId: string, binders: Record<string, BinderQty>, addedAt: number): CollectionEntry | null {
  const clean: Record<string, BinderQty> = {};
  let qty = 0;
  let foilQty = 0;
  for (const [id, b] of Object.entries(binders)) {
    if (b.qty + b.foilQty <= 0) continue;
    clean[id] = b;
    qty += b.qty;
    foilQty += b.foilQty;
  }
  return qty + foilQty > 0 ? { cardId, qty, foilQty, addedAt, binders: clean } : null;
}

/** Point entries at new card IDs (when the catalog moves cards to new IDs). */
export function remapHistory(history: HistoryEntry[], to: (id: string) => string): HistoryEntry[] {
  return history.map((e) => ({
    ...e,
    cards: e.cards.map((c) => ({ ...c, cardId: to(c.cardId) })),
    deckCards: e.deckCards.map((c) => ({ ...c, cardId: to(c.cardId) })),
  }));
}
