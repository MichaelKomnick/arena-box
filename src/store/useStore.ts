import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { persist, PersistStorage } from 'zustand/middleware';
import { normalizeNumber, shortNumber } from '../scan/parse';
import type { Binder, BinderQty, Card, CardList, CollectionEntry, Deck, Doubt, QueueItem, ScanLogEntry, SetSync } from '../types';
import { combine, describe, diff, HistoryEntry, isEmpty, Names, prune, remapHistory, revert, Tracked } from './history';
import { CardFilter, listDefault } from '../filters';
import { allowedAdd } from '../deck/rules';
import { deckIdOf, deckLocation, deckSlots, inBinders, isDeckLocation, pulledEntries, pulledKey, slotStatus } from '../deck/copies';

/** Oldest scans drop off past this many, to keep saved data small. */
const SCAN_HISTORY_LIMIT = 2000;

/**
 * Saves the card catalog (thousands of cards) under its own key and rewrites it
 * only when it changes, so a scan or count change doesn't rewrite megabytes.
 * Older saves kept everything under one key; that still loads.
 */
/**
 * zustand hides errors while loading saved data (reading it or upgrading its format),
 * and the next save would then overwrite that data with an empty collection. After any
 * such error, saving is paused for the session so the stored data stays intact.
 */
let loadFailed = false;

function splitStorage(): PersistStorage<any> {
  let lastCards: unknown;
  let lastHistory: unknown;
  let queue: Promise<void> = Promise.resolve();
  return {
    getItem: async (name) => {
      try {
        return await load(name);
      } catch (e) {
        loadFailed = true;
        throw e;
      }
    },
    // Saves run one at a time, in order. Otherwise an older save still writing the catalog
    // could finish after a newer one and overwrite the newer history or collection.
    setItem: (name, value) => (queue = queue.then(() => save(name, value)).catch((e) => console.warn('[store] Save failed', e))),
    removeItem: async (name) => {
      await AsyncStorage.multiRemove([name, `${name}:cards`, `${name}:history`]);
    },
  };

  async function save(name: string, value: { state: any }) {
    if (loadFailed) return;
    const { cardCache, changeHistory, ...rest } = value.state;
    if (cardCache !== lastCards) {
      lastCards = cardCache;
      await AsyncStorage.setItem(`${name}:cards`, JSON.stringify(cardCache ?? {}));
    }
    // The change history also has its own key, rewritten only when it changes.
    if (changeHistory !== lastHistory) {
      lastHistory = changeHistory;
      await AsyncStorage.setItem(`${name}:history`, JSON.stringify(changeHistory ?? []));
    }
    await AsyncStorage.setItem(name, JSON.stringify({ ...value, state: rest }));
  }

  async function load(name: string) {
    const raw = await AsyncStorage.getItem(name);
    if (!raw) return null;
    const data = JSON.parse(raw);
    const cards = await AsyncStorage.getItem(`${name}:cards`);
    if (cards && data?.state) {
      data.state.cardCache = JSON.parse(cards);
      lastCards = data.state.cardCache;
    }
    const history = await AsyncStorage.getItem(`${name}:history`);
    if (history && data?.state) {
      data.state.changeHistory = JSON.parse(history);
      lastHistory = data.state.changeHistory;
    }
    // Without a separate cards key (older save), lastCards stays unset so the
    // first save writes the cards out before the main key drops them.
    return data;
  }
}

/** A deck has this many Action Point cards. */
export const ACTION_POINTS_PER_DECK = 3;

/** Every card lives in a binder; this one always exists and can't be deleted. */
export const DEFAULT_BINDER_ID = 'unsorted';
const defaultBinder = (): Binder => ({ id: DEFAULT_BINDER_ID, name: 'Unsorted', createdAt: 0 });

/** Recompute an entry's totals from its binders; returns null when it holds no copies. */
function withTotals(cardId: string, binders: Record<string, BinderQty>, addedAt: number): CollectionEntry | null {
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

/**
 * Move n copies of a printing from one place to another (a binder, or "deck:<id>"): regular
 * copies first, then older foil ones. from null adds new copies; to null removes them.
 * Returns the new collection and how many copies actually moved.
 */
function moveCopies(collection: Record<string, CollectionEntry>, cardId: string, from: string | null, to: string | null, n: number, now: number) {
  const e = collection[cardId];
  const binders = { ...e?.binders };
  let moved = n;
  let foil = 0;
  if (from) {
    const src = binders[from];
    const have = (src?.qty ?? 0) + (src?.foilQty ?? 0);
    moved = Math.min(n, have);
    if (!src || moved <= 0) return { collection, moved: 0 };
    const plain = Math.min(moved, src.qty);
    foil = moved - plain;
    binders[from] = { ...src, qty: src.qty - plain, foilQty: src.foilQty - foil };
  }
  if (to && moved > 0) {
    const dst = binders[to];
    binders[to] = { qty: (dst?.qty ?? 0) + moved - foil, foilQty: (dst?.foilQty ?? 0) + foil, addedAt: dst?.addedAt ?? now };
  }
  return { collection: putEntry(collection, cardId, withTotals(cardId, binders, e?.addedAt ?? now)), moved };
}

function putEntry(collection: Record<string, CollectionEntry>, cardId: string, entry: CollectionEntry | null) {
  const next = { ...collection };
  if (entry) next[cardId] = entry;
  else delete next[cardId];
  return next;
}

/** Older data (and backups) have entries without binders: put those copies in Unsorted. */
function upgradeCollection(collection: Record<string, any>): Record<string, CollectionEntry> {
  const out: Record<string, CollectionEntry> = {};
  for (const [cardId, e] of Object.entries(collection ?? {})) {
    const binders: Record<string, BinderQty> =
      e.binders ?? { [DEFAULT_BINDER_ID]: { qty: e.qty ?? 0, foilQty: e.foilQty ?? 0, addedAt: e.addedAt ?? Date.now() } };
    const entry = withTotals(cardId, binders, e.addedAt ?? Date.now());
    if (entry) out[cardId] = entry;
  }
  return out;
}

function ensureDefaultBinder(binders: Binder[] | undefined): Binder[] {
  const list = binders ?? [];
  return list.some((b) => b.id === DEFAULT_BINDER_ID) ? list : [defaultBinder(), ...list];
}

interface State {
  /** The Union Arena catalog saved on the phone (from the data service), so scanning and search work offline. */
  cardCache: Record<string, Card>;
  collection: Record<string, CollectionEntry>;
  binders: Binder[];
  /** Binder the scanner adds cards to. */
  scanBinderId: string;
  /** Scanner adds straight to the binder (on) or to the review list (off). */
  scanAutoAdd: boolean;
  /** Review list of scanned cards, saved so closing the app doesn't lose it. */
  scanQueue: QueueItem[];
  /** Every scan, newest first. */
  scanHistory: ScanLogEntry[];
  decks: Deck[];
  /** On-device catalog from the ArenaBox data service: each set and its file fingerprint. */
  catalogSets: Record<string, SetSync>;
  /** Last time the data service was checked for updates (ms). */
  catalogCheckedAt?: number;
  /** When the data service's source (tcgcsv/TCGplayer) last updated, ISO time. */
  catalogSourceAt?: string;
  /** Fingerprint of the prices file last applied. */
  pricesHash?: string;
  /** Cards saved from tcgapi.dev still need moving to the data service's IDs. */
  needsIdMigration?: boolean;
  /** What the background catalog sync is doing (not saved). */
  syncStatus: { running: boolean; message?: string };
  /** Every change to the collection, binders and decks, newest first (see store/history.ts). */
  changeHistory: HistoryEntry[];
  /** How card lists show cards: 'list' (small picture with text) or 'grid' (two pictures per row). Shared by every list. */
  cardLayout: 'list' | 'grid';
  setCardLayout: (layout: 'list' | 'grid') => void;
  /** Each kind of card list's filters and sort ('search', 'set', 'binders', 'addCards', 'deck'), kept while the app is open. */
  listFilters: Record<string, CardFilter>;
  setListFilter: (list: string, patch: Partial<CardFilter> | null) => void;
  /** Lists you make (wishlist, trades…): not part of the collection. */
  lists: CardList[];
  createList: (name: string) => string;
  renameList: (id: string, name: string) => void;
  deleteList: (id: string) => void;
  addToList: (listId: string, cardId: string, delta: number) => void;
  /** The tutorial has been seen (it opens by itself until then). */
  tutorialSeen: boolean;
  /** The tutorial is open from Settings (not saved). */
  tutorialOpen: boolean;
  openTutorial: () => void;
  closeTutorial: () => void;
  /** Settings: Add Action Points opens filtered to the deck's set (on by default). */
  apMatchDeckSet: boolean;
  setApMatchDeckSet: (on: boolean) => void;

  cacheCards: (cards: Card[]) => void;
  /** Record catalog sync results (set fingerprints, check time, source time…). */
  setCatalogState: (patch: Partial<Pick<State, 'catalogSets' | 'catalogCheckedAt' | 'catalogSourceAt' | 'pricesHash' | 'needsIdMigration'>>) => void;
  /** Apply today's prices (card id -> market price) in one update. */
  /** Apply today's TCGplayer Market Prices: card id -> Normal and/or Foil price. */
  applyPrices: (prices: Record<string, { normal?: number; foil?: number }>, at: number) => void;
  /**
   * Move saved data from old card IDs to new ones (collection, decks, review list,
   * history) and drop the listed old cards from the card cache.
   */
  remapCardIds: (map: Record<string, string>, dropIds: string[]) => void;
  setSyncStatus: (status: { running: boolean; message?: string }) => void;
  findCachedByNumber: (number: string) => Card[];

  addToCollection: (cardId: string, delta?: number, foil?: boolean, binderId?: string) => void;
  setBinderQty: (cardId: string, binderId: string, qty: number, foilQty: number) => void;
  /** Move every copy of a card from one binder to another. */
  moveCard: (cardId: string, fromBinderId: string, toBinderId: string) => void;
  /** Move cards into a binder: from one binder, or (no fromBinderId) from every binder they're in. */
  moveCards: (cardIds: string[], toBinderId: string, fromBinderId?: string) => void;
  /** Remove cards from one binder, or (no binderId) from the whole collection. */
  removeCards: (cardIds: string[], binderId?: string) => void;
  /** +1 / −1 copy of a card in a binder (−1 takes older foil copies last). */
  adjustCopies: (cardId: string, binderId: string, delta: 1 | -1) => void;

  createBinder: (name: string) => string;
  renameBinder: (id: string, name: string) => void;
  /** Delete a binder; its cards move to Unsorted. */
  /**
   * Delete a binder. Its cards move to Unsorted unless told otherwise:
   * { moveTo } puts them in another binder, { deleteCards: true } removes them from the collection.
   */
  deleteBinder: (id: string, cards?: { moveTo?: string; deleteCards?: boolean }) => void;
  setScanBinder: (id: string) => void;
  setScanAutoAdd: (on: boolean) => void;

  /** Add one scanned copy to the review list (joins the newest row only if it's the same card, scanned back to back). */
  queueCard: (cardId: string, optionIds: string[], unsure?: Doubt) => void;
  /** Change n copies of a row to another card/foil; if n < the row's count they become a new row below it. */
  splitQueueItem: (key: string, n: number, patch: { cardId: string; foil: boolean }) => void;
  updateQueueItem: (key: string, patch: Partial<Omit<QueueItem, 'key'>>) => void;
  removeQueueItem: (key: string) => void;
  clearQueue: () => void;
  logScan: (entry: Omit<ScanLogEntry, 'id' | 'at'>) => void;
  clearScanHistory: () => void;
  /** Add every queued card to a binder and empty the list. */
  commitQueue: (binderId: string) => void;

  createDeck: (name: string, series?: string, colors?: string[]) => string;
  /** Add/remove Action Point cards (3 per deck at most). */
  addActionPoint: (deckId: string, cardId: string, delta: number) => void;
  /** Change a deck's set and colors (cards already in it stay). */
  setDeckSetup: (id: string, series: string, colors: string[]) => void;
  renameDeck: (id: string, name: string) => void;
  /**
   * Delete a deck. Copies in it go back to the binders they came from, unless told otherwise:
   * { moveTo } puts them in one binder, { deleteCards: true } removes them from the collection.
   */
  deleteDeck: (id: string, cards?: { moveTo?: string; deleteCards?: boolean }) => void;
  /**
   * Put real copies into a deck slot from binders: the slot's printing first, then (pull setting
   * "Any Printing") other printings as stand-ins. n defaults to what the slot still needs.
   * Only cardId: just that printing; fromBinderId: just that binder. Returns copies pulled.
   */
  pullToDeck: (deckId: string, slotId: string, n?: number, opts?: { cardId?: string; fromBinderId?: string; mode?: 'any' | 'exact' }) => number;
  /**
   * Take copies out of a deck (slotId null: every slot; n null: all), stand-ins first. They go
   * back to the binder they came from (Unsorted if that's gone), or to { binderId }, or
   * { remove: true } removes them from the collection (sold, lost). Returns copies taken out.
   */
  returnFromDeck: (deckId: string, slotId: string | null, n: number | null, to?: { binderId?: string; remove?: boolean; standInsOnly?: boolean }) => number;
  /** Copies you have in hand but never added: add them to the collection straight into the deck. */
  markOwnedInDeck: (deckId: string, slotId: string, cardId: string, n: number) => void;
  /** Replace a stand-in with a copy of the slot's own printing from a binder (the stand-in goes home). */
  swapInExact: (deckId: string, slotId: string) => boolean;
  setDeckPullMode: (deckId: string, mode: 'any' | 'exact') => void;
  /** Fill every slot (cards and Action Points) from binders with any printing (one history entry). Returns copies pulled. */
  pullAllToDeck: (deckId: string) => number;
  /** Pull exactly these printings into these slots (one history entry), e.g. from the pull sheet. */
  pullChoices: (deckId: string, choices: { slot: string; cardId: string; n: number }[]) => number;
  setDeckNotes: (id: string, notes: string) => void;
  /** Add (or remove, delta < 0) copies. Never past 4 of a card number across printings; returns copies actually changed. */
  addToDeck: (deckId: string, cardId: string, delta?: number) => number;

  importData: (json: string) => void;

  /** Undo a change from the history. Returns what couldn't be put back, in plain words. */
  undoChange: (id: string, binderCards?: { moveTo?: string; deleteCards?: boolean }) => { done: boolean; problems: string[] };
  clearChangeHistory: () => void;
}

/** Changes with the same merge key this close together become one history entry. */
const MERGE_MS = 60_000;
/** A scanning session: scans this close together become one entry ("Scanned 24 cards into Unsorted"). */
const SCAN_MERGE_MS = 10 * 60_000;

const tracked = (s: Tracked): Tracked => ({ collection: s.collection, binders: s.binders, decks: s.decks });

/** Names for history titles: from the data before and after a change, and the card catalog. */
function namesFor(cardCache: Record<string, Card>, ...states: Tracked[]): Names {
  return {
    card: (id) => cardCache[id],
    // A deck as a place for copies reads as the deck: "Purple FMA" deck.
    binder: (id) =>
      isDeckLocation(id)
        ? (() => {
            const name = states.map((t) => t.decks.find((d) => d.id === deckIdOf(id))?.name).find(Boolean);
            return name ? `"${name}" deck` : 'a deleted deck';
          })()
        : states.map((t) => t.binders.find((b) => b.id === id)?.name).find(Boolean),
    deck: (id) => states.map((t) => t.decks.find((d) => d.id === id)?.name).find(Boolean),
  };
}

/** Set while a recorded change runs, so changes it makes inside aren't recorded twice. */
let recording = false;
/** Set by recordAs: what the next recorded change counts as (e.g. a scan). */
let scope: { action: string; mergeKey?: string } | undefined;

/**
 * Record the changes fn makes as one kind of history entry: recordAs('scan', () => add(...))
 * makes a scanning session one entry instead of one per card.
 */
export function recordAs<T>(action: string, fn: () => T, mergeKey = action): T {
  const prev = scope;
  scope = { action, mergeKey };
  try {
    return fn();
  } finally {
    scope = prev;
  }
}

const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

/** Which actions are recorded in the change history, and which of their changes merge. */
const RECORDED: Record<string, { action: string; mergeKey?: (...args: any[]) => string }> = {
  addToCollection: { action: 'collection', mergeKey: (cardId, _d, _f, binderId = DEFAULT_BINDER_ID) => `col:${cardId}:${binderId}` },
  setBinderQty: { action: 'collection', mergeKey: (cardId, binderId) => `col:${cardId}:${binderId}` },
  adjustCopies: { action: 'collection', mergeKey: (cardId, binderId) => `col:${cardId}:${binderId}` },
  moveCard: { action: 'collection' },
  moveCards: { action: 'collection' },
  removeCards: { action: 'collection' },
  commitQueue: { action: 'scan' }, // "Scanned 24 cards into Unsorted"
  createBinder: { action: 'binder' },
  renameBinder: { action: 'binder', mergeKey: (id) => `binder-name:${id}` }, // renamed as you type
  deleteBinder: { action: 'binder' },
  createDeck: { action: 'deck' },
  renameDeck: { action: 'deck', mergeKey: (id) => `deck-name:${id}` },
  setDeckSetup: { action: 'deck' },
  setDeckNotes: { action: 'deck', mergeKey: (id) => `notes:${id}` }, // saved as you type
  deleteDeck: { action: 'deck' },
  addToDeck: { action: 'deck', mergeKey: (deckId, cardId) => `deck:${deckId}:${cardId}` },
  addActionPoint: { action: 'deck', mergeKey: (deckId, cardId) => `ap:${deckId}:${cardId}` },
  pullToDeck: { action: 'deck' },
  returnFromDeck: { action: 'deck' },
  markOwnedInDeck: { action: 'deck' },
  swapInExact: { action: 'deck' },
  pullAllToDeck: { action: 'deck' },
  pullChoices: { action: 'deck' },
  importData: { action: 'import' },
};

/**
 * Wraps the recorded actions: each call compares the collection, binders and decks before and
 * after, and adds what changed to the change history (or to the newest entry, when it's the
 * same kind of change made moments ago). Calls made inside a recorded call count as part of it.
 */
function withHistory(set: (p: Partial<State>) => void, get: () => State, actions: State): State {
  const out: any = { ...actions };
  for (const [name, rule] of Object.entries(RECORDED)) {
    const fn = (actions as any)[name];
    out[name] = (...args: any[]) => {
      if (recording) return fn(...args);
      const before = tracked(get());
      recording = true;
      let result;
      try {
        result = fn(...args);
      } finally {
        recording = false;
      }
      const s = get();
      const after = tracked(s);
      const changes = diff(before, after);
      if (isEmpty(changes)) return result;
      const action = scope?.action ?? rule.action;
      const mergeKey = scope ? scope.mergeKey : rule.mergeKey?.(...args);
      const at = Date.now();
      const names = namesFor(s.cardCache, after, before);
      const last = s.changeHistory[0];
      const window = action === 'scan' ? SCAN_MERGE_MS : MERGE_MS;
      if (mergeKey && last && last.mergeKey === mergeKey && !last.undoneBy && !last.undoOf && at - last.at < window) {
        const merged = combine(last, changes);
        // e.g. + then − on the same card: nothing changed overall, so the entry goes away.
        const rest = s.changeHistory.slice(1);
        set({ changeHistory: isEmpty(merged) ? rest : [{ ...last, ...merged, at, title: describe(last.action, merged, names) }, ...rest] });
      } else {
        const entry: HistoryEntry = { id: uid(), at, action, mergeKey, title: describe(action, changes, names), ...changes };
        set({ changeHistory: prune([entry, ...s.changeHistory], at) });
      }
      return result;
    };
  }
  return out;
}

export const useStore = create<State>()(
  persist(
    (set, get) => withHistory(set, get, {
      cardCache: {},
      catalogSets: {},
      syncStatus: { running: false },
      collection: {},
      binders: [defaultBinder()],
      scanBinderId: DEFAULT_BINDER_ID,
      scanAutoAdd: true,
      scanQueue: [],
      scanHistory: [],
      decks: [],
      changeHistory: [],
      cardLayout: 'list',
      setCardLayout: (cardLayout) => set({ cardLayout }),
      listFilters: {},
      apMatchDeckSet: true,
      tutorialSeen: false,
      tutorialOpen: false,
      openTutorial: () => set({ tutorialOpen: true }),
      closeTutorial: () => set({ tutorialOpen: false, tutorialSeen: true }),
      lists: [],
      createList: (name) => {
        const id = uid();
        set((s) => ({ lists: [...s.lists, { id, name, createdAt: Date.now(), cards: {} }] }));
        return id;
      },
      renameList: (id, name) => set((s) => ({ lists: s.lists.map((l) => (l.id === id ? { ...l, name } : l)) })),
      deleteList: (id) => set((s) => ({ lists: s.lists.filter((l) => l.id !== id) })),
      addToList: (listId, cardId, delta) =>
        set((s) => ({
          lists: s.lists.map((l) => {
            if (l.id !== listId) return l;
            const cards = { ...l.cards };
            const n = Math.max(0, (cards[cardId] ?? 0) + delta);
            if (n) cards[cardId] = n;
            else delete cards[cardId];
            return { ...l, cards };
          }),
        })),
      setApMatchDeckSet: (apMatchDeckSet) => set({ apMatchDeckSet }),
      // null clears a list's filters (keeping its sort).
      setListFilter: (list, patch) =>
        set((s) => {
          const cur = { ...listDefault(list), ...s.listFilters[list] };
          const next = patch ? { ...cur, ...patch } : { ...listDefault(list), sort: cur.sort, reverse: cur.reverse };
          return { listFilters: { ...s.listFilters, [list]: next } };
        }),

      cacheCards: (cards) =>
        set((s) => {
          const cardCache = { ...s.cardCache };
          const now = Date.now();
          for (const c of cards) {
            const stamped = c.marketPrice !== undefined && c.priceAt === undefined ? { ...c, priceAt: now } : c;
            cardCache[c.id] = { ...cardCache[c.id], ...stamped };
          }
          return { cardCache };
        }),

      setCatalogState: (patch) => set(patch),
      applyPrices: (prices, at) =>
        set((s) => {
          const cardCache = { ...s.cardCache };
          for (const [id, p] of Object.entries(prices)) {
            const c = cardCache[id];
            // Main price: Normal, or Foil for cards that only come as foil. foilPrice: a foil
            // version of the same card (Action Points), shown next to the Normal price.
            if (c) cardCache[id] = { ...c, marketPrice: p.normal ?? p.foil, foilPrice: p.normal != null ? p.foil : undefined, priceAt: at };
          }
          return { cardCache };
        }),
      remapCardIds: (map, dropIds) =>
        set((s) => {
          const to = (id: string) => map[id] ?? id;
          // Collection: two old cards can land on one new card; add their copies together.
          const collection: Record<string, CollectionEntry> = {};
          for (const e of Object.values(s.collection)) {
            const id = to(e.cardId);
            const prev = collection[id];
            const binders: Record<string, BinderQty> = { ...prev?.binders };
            for (const [bid, q] of Object.entries(e.binders)) {
              const b = binders[bid];
              binders[bid] = b ? { qty: b.qty + q.qty, foilQty: b.foilQty + q.foilQty, addedAt: Math.min(b.addedAt, q.addedAt) } : q;
            }
            const entry = withTotals(id, binders, Math.min(prev?.addedAt ?? e.addedAt, e.addedAt));
            if (entry) collection[id] = entry;
          }
          const decks = s.decks.map((d) => {
            const cards: Record<string, number> = {};
            for (const [id, n] of Object.entries(d.cards)) cards[to(id)] = (cards[to(id)] ?? 0) + n;
            const pulled: Record<string, number> = {};
            for (const [key, n] of Object.entries(d.pulled ?? {})) {
              const [slot, card, from] = key.split('|');
              const k = pulledKey(to(slot), to(card), from ?? '');
              pulled[k] = (pulled[k] ?? 0) + n;
            }
            return { ...d, cards, pulled };
          });
          const scanQueue = s.scanQueue.map((q) => ({ ...q, cardId: to(q.cardId), optionIds: [...new Set(q.optionIds.map(to))] }));
          const scanHistory = s.scanHistory.map((h) => ({ ...h, cardId: to(h.cardId) }));
          const lists = s.lists.map((l) => {
            const cards: Record<string, number> = {};
            for (const [id, n] of Object.entries(l.cards)) cards[to(id)] = (cards[to(id)] ?? 0) + n;
            return { ...l, cards };
          });
          const changeHistory = remapHistory(s.changeHistory, to);
          const cardCache = { ...s.cardCache };
          for (const id of dropIds) delete cardCache[id];
          return { collection, decks, lists, scanQueue, scanHistory, changeHistory, cardCache };
        }),
      setSyncStatus: (syncStatus) => set({ syncStatus }),

      findCachedByNumber: (number) => {
        const full = normalizeNumber(number);
        const short = shortNumber(number);
        const all = Object.values(get().cardCache);
        const exact = all.filter((c) => normalizeNumber(c.number) === full);
        return exact.length ? exact : all.filter((c) => shortNumber(c.number) === short);
      },

      addToCollection: (cardId, delta = 1, foil = false, binderId = DEFAULT_BINDER_ID) =>
        set((s) => {
          const prev = s.collection[cardId];
          const now = Date.now();
          const b = prev?.binders[binderId] ?? { qty: 0, foilQty: 0, addedAt: now };
          const nextB = {
            ...b,
            qty: foil ? b.qty : Math.max(0, b.qty + delta),
            foilQty: foil ? Math.max(0, b.foilQty + delta) : b.foilQty,
          };
          const entry = withTotals(cardId, { ...prev?.binders, [binderId]: nextB }, prev?.addedAt ?? now);
          return { collection: putEntry(s.collection, cardId, entry) };
        }),

      setBinderQty: (cardId, binderId, qty, foilQty) =>
        set((s) => {
          const prev = s.collection[cardId];
          const now = Date.now();
          const addedAt = prev?.binders[binderId]?.addedAt ?? now;
          const entry = withTotals(cardId, { ...prev?.binders, [binderId]: { qty: Math.max(0, qty), foilQty: Math.max(0, foilQty), addedAt } }, prev?.addedAt ?? now);
          return { collection: putEntry(s.collection, cardId, entry) };
        }),

      moveCard: (cardId, fromBinderId, toBinderId) =>
        set((s) => {
          const prev = s.collection[cardId];
          const from = prev?.binders[fromBinderId];
          if (!prev || !from || fromBinderId === toBinderId) return {};
          const to = prev.binders[toBinderId];
          const binders = { ...prev.binders };
          delete binders[fromBinderId];
          binders[toBinderId] = { qty: (to?.qty ?? 0) + from.qty, foilQty: (to?.foilQty ?? 0) + from.foilQty, addedAt: to?.addedAt ?? from.addedAt };
          return { collection: putEntry(s.collection, cardId, withTotals(cardId, binders, prev.addedAt)) };
        }),

      moveCards: (cardIds, toBinderId, fromBinderId) =>
        set((s) => {
          let collection = s.collection;
          for (const cardId of cardIds) {
            const e = collection[cardId];
            if (!e) continue;
            const binders = { ...e.binders };
            // Copies in decks stay in their decks (return them from the deck instead).
            const sources = fromBinderId ? [fromBinderId] : Object.keys(binders).filter((b) => b !== toBinderId && !isDeckLocation(b));
            for (const from of sources) {
              const q = binders[from];
              if (!q || from === toBinderId) continue;
              const to = binders[toBinderId];
              binders[toBinderId] = { qty: (to?.qty ?? 0) + q.qty, foilQty: (to?.foilQty ?? 0) + q.foilQty, addedAt: to?.addedAt ?? q.addedAt };
              delete binders[from];
            }
            collection = putEntry(collection, cardId, withTotals(cardId, binders, e.addedAt));
          }
          return { collection };
        }),
      removeCards: (cardIds, binderId) =>
        set((s) => {
          let collection = s.collection;
          for (const cardId of cardIds) {
            const e = collection[cardId];
            if (!e) continue;
            if (!binderId) {
              // Every binder, but copies in decks stay in their decks.
              const kept = Object.fromEntries(Object.entries(e.binders).filter(([b]) => isDeckLocation(b)));
              collection = putEntry(collection, cardId, withTotals(cardId, kept, e.addedAt));
              continue;
            }
            const binders = { ...e.binders };
            delete binders[binderId];
            collection = putEntry(collection, cardId, withTotals(cardId, binders, e.addedAt));
          }
          return { collection };
        }),
      adjustCopies: (cardId, binderId, delta) =>
        set((s) => {
          const e = s.collection[cardId];
          const now = Date.now();
          const b = e?.binders[binderId] ?? { qty: 0, foilQty: 0, addedAt: now };
          const next =
            delta > 0 ? { ...b, qty: b.qty + 1 } : b.qty > 0 ? { ...b, qty: b.qty - 1 } : { ...b, foilQty: Math.max(0, b.foilQty - 1) };
          const entry = withTotals(cardId, { ...e?.binders, [binderId]: next }, e?.addedAt ?? now);
          return { collection: putEntry(s.collection, cardId, entry) };
        }),

      createBinder: (name) => {
        const id = uid();
        set((s) => ({ binders: [...s.binders, { id, name, createdAt: Date.now() }] }));
        return id;
      },
      renameBinder: (id, name) => set((s) => ({ binders: s.binders.map((b) => (b.id === id ? { ...b, name } : b)) })),
      deleteBinder: (id, cards = {}) =>
        set((s) => {
          if (id === DEFAULT_BINDER_ID) return {};
          const target = cards.moveTo && cards.moveTo !== id ? cards.moveTo : DEFAULT_BINDER_ID;
          let collection = s.collection;
          for (const [cardId, e] of Object.entries(s.collection)) {
            const from = e.binders[id];
            if (!from) continue;
            const binders = { ...e.binders };
            delete binders[id];
            if (!cards.deleteCards) {
              const to = e.binders[target];
              binders[target] = { qty: (to?.qty ?? 0) + from.qty, foilQty: (to?.foilQty ?? 0) + from.foilQty, addedAt: to?.addedAt ?? from.addedAt };
            }
            collection = putEntry(collection, cardId, withTotals(cardId, binders, e.addedAt));
          }
          return {
            collection,
            binders: s.binders.filter((b) => b.id !== id),
            scanBinderId: s.scanBinderId === id ? DEFAULT_BINDER_ID : s.scanBinderId,
          };
        }),
      setScanBinder: (scanBinderId) => set({ scanBinderId }),
      setScanAutoAdd: (scanAutoAdd) => set({ scanAutoAdd }),

      queueCard: (cardId, optionIds, unsure) =>
        set((s) => {
          // Only back-to-back scans of the same card share a row, so copies scanned apart can
          // be set to different printings independently.
          const top = s.scanQueue[0];
          if (top && top.cardId === cardId && !top.foil) {
            const merged = { ...top, count: top.count + 1, optionIds: [...new Set([...top.optionIds, ...optionIds])], unsure: top.unsure || unsure };
            return { scanQueue: [merged, ...s.scanQueue.slice(1)] };
          }
          return { scanQueue: [{ key: uid(), cardId, count: 1, foil: false, optionIds, unsure }, ...s.scanQueue] };
        }),
      updateQueueItem: (key, patch) =>
        set((s) => ({
          scanQueue: s.scanQueue
            .map((q) => (q.key === key ? { ...q, ...patch } : q))
            .filter((q) => q.count > 0),
        })),
      splitQueueItem: (key, n, patch) =>
        set((s) => {
          const i = s.scanQueue.findIndex((q) => q.key === key);
          if (i < 0) return {};
          const item = s.scanQueue[i];
          const changed = { ...item, ...patch, unsure: undefined };
          if (n >= item.count) return { scanQueue: s.scanQueue.map((q, j) => (j === i ? changed : q)) };
          const queue = [...s.scanQueue];
          queue.splice(i, 1, { ...item, count: item.count - n }, { ...changed, key: uid(), count: n });
          return { scanQueue: queue };
        }),
      removeQueueItem: (key) => set((s) => ({ scanQueue: s.scanQueue.filter((q) => q.key !== key) })),
      clearQueue: () => set({ scanQueue: [] }),
      logScan: (entry) =>
        set((s) => ({ scanHistory: [{ ...entry, id: uid(), at: Date.now() }, ...s.scanHistory].slice(0, SCAN_HISTORY_LIMIT) })),
      clearScanHistory: () => set({ scanHistory: [] }),
      commitQueue: (binderId) => {
        const { scanQueue, addToCollection } = get();
        for (const q of scanQueue) addToCollection(q.cardId, q.count, q.foil, binderId);
        set({ scanQueue: [] });
      },

      createDeck: (name, series, colors) => {
        const id = uid();
        const now = Date.now();
        set((s) => ({ decks: [{ id, name, series, colors, cards: {}, createdAt: now, updatedAt: now }, ...s.decks] }));
        return id;
      },
      addActionPoint: (deckId, cardId, delta) =>
        set((s) => ({
          decks: s.decks.map((d) => {
            if (d.id !== deckId) return d;
            const aps = { ...d.actionPoints };
            const total = Object.values(aps).reduce((a, b) => a + b, 0);
            if (delta > 0 && total + delta > ACTION_POINTS_PER_DECK) return d;
            const n = Math.max(0, (aps[cardId] ?? 0) + delta);
            if (n === 0) delete aps[cardId];
            else aps[cardId] = n;
            return { ...d, actionPoints: aps, updatedAt: Date.now() };
          }),
        })),
      setDeckSetup: (id, series, colors) =>
        set((s) => ({ decks: s.decks.map((d) => (d.id === id ? { ...d, series, colors, updatedAt: Date.now() } : d)) })),
      renameDeck: (id, name) => set((s) => ({ decks: s.decks.map((d) => (d.id === id ? { ...d, name, updatedAt: Date.now() } : d)) })),
      deleteDeck: (id, cards = {}) => {
        // Its copies leave first (to their binders by default), then the deck.
        get().returnFromDeck(id, null, null, { binderId: cards.moveTo, remove: cards.deleteCards });
        set((s) => ({ decks: s.decks.filter((d) => d.id !== id) }));
      },

      pullToDeck: (deckId, slotId, n, opts = {}) => {
        let pulled = 0;
        set((s) => {
          const deck = s.decks.find((d) => d.id === deckId);
          const st = deck && slotStatus(deck, slotId, s.cardCache, s.collection);
          if (!deck || !st) return {};
          const mode = opts.mode ?? deck.pullMode ?? 'any';
          let want = n ?? Math.max(0, st.needed - st.inDeck);
          const now = Date.now();
          const loc = deckLocation(deckId);
          // The slot's own printing first, then the others (regular first) as stand-ins.
          const order = opts.cardId
            ? [...st.printings, ...st.others].filter((p) => p.card.id === opts.cardId)
            : [...st.printings.filter((p) => p.card.id === slotId), ...(mode === 'any' ? [...st.printings.filter((p) => p.card.id !== slotId), ...st.others] : [])];
          let collection = s.collection;
          const pulledMap = { ...deck.pulled };
          for (const { card } of order) {
            for (const b of inBinders(collection, card.id)) {
              if (want <= 0) break;
              if (opts.fromBinderId && b.binderId !== opts.fromBinderId) continue;
              const r = moveCopies(collection, card.id, b.binderId, loc, Math.min(want, b.n), now);
              collection = r.collection;
              want -= r.moved;
              pulled += r.moved;
              const key = pulledKey(slotId, card.id, b.binderId);
              pulledMap[key] = (pulledMap[key] ?? 0) + r.moved;
            }
          }
          if (!pulled) return {};
          return { collection, decks: s.decks.map((d) => (d.id === deckId ? { ...d, pulled: pulledMap, updatedAt: now } : d)) };
        });
        return pulled;
      },

      returnFromDeck: (deckId, slotId, n, to = {}) => {
        let taken = 0;
        set((s) => {
          const deck = s.decks.find((d) => d.id === deckId);
          if (!deck) return {};
          const now = Date.now();
          const loc = deckLocation(deckId);
          const exists = (b: string) => s.binders.some((x) => x.id === b);
          // Stand-ins come out first, so the slot keeps its own printing.
          const entries = pulledEntries(deck)
            .filter((p) => slotId == null || p.slot === slotId)
            .filter((p) => !to.standInsOnly || p.cardId !== p.slot)
            .sort((a, b) => Number(a.cardId === a.slot) - Number(b.cardId === b.slot));
          let want = n ?? Infinity;
          let collection = s.collection;
          const pulledMap = { ...deck.pulled };
          for (const p of entries) {
            if (want <= 0) break;
            const dest = to.remove ? null : to.binderId && exists(to.binderId) ? to.binderId : p.from && exists(p.from) ? p.from : DEFAULT_BINDER_ID;
            const r = moveCopies(collection, p.cardId, loc, dest, Math.min(want, p.n), now);
            collection = r.collection;
            const key = pulledKey(p.slot, p.cardId, p.from);
            // Copies already gone from the deck (e.g. deleted elsewhere) are forgotten too.
            const out = Math.min(want, p.n);
            pulledMap[key] = p.n - out;
            if (pulledMap[key] <= 0) delete pulledMap[key];
            want -= out;
            taken += r.moved;
          }
          return { collection, decks: s.decks.map((d) => (d.id === deckId ? { ...d, pulled: pulledMap, updatedAt: now } : d)) };
        });
        return taken;
      },

      markOwnedInDeck: (deckId, slotId, cardId, n) =>
        set((s) => {
          const deck = s.decks.find((d) => d.id === deckId);
          if (!deck || n <= 0) return {};
          const now = Date.now();
          const { collection } = moveCopies(s.collection, cardId, null, deckLocation(deckId), n, now);
          const key = pulledKey(slotId, cardId, '');
          return { collection, decks: s.decks.map((d) => (d.id === deckId ? { ...d, pulled: { ...d.pulled, [key]: (d.pulled?.[key] ?? 0) + n }, updatedAt: now } : d)) };
        }),

      swapInExact: (deckId, slotId) => {
        const s = get();
        const deck = s.decks.find((d) => d.id === deckId);
        const st = deck && slotStatus(deck, slotId, s.cardCache, s.collection);
        if (!st || !st.standIns || !st.availableExact) return false;
        s.returnFromDeck(deckId, slotId, 1, { standInsOnly: true });
        return get().pullToDeck(deckId, slotId, 1, { cardId: slotId }) > 0;
      },

      pullAllToDeck: (deckId) => {
        const deck = get().decks.find((d) => d.id === deckId);
        return deck ? deckSlots(deck).reduce((a, slot) => a + get().pullToDeck(deckId, slot, undefined, { mode: 'any' }), 0) : 0;
      },
      pullChoices: (deckId, choices) => choices.reduce((a, c) => a + (c.n > 0 ? get().pullToDeck(deckId, c.slot, c.n, { cardId: c.cardId }) : 0), 0),

      setDeckPullMode: (deckId, pullMode) => set((s) => ({ decks: s.decks.map((d) => (d.id === deckId ? { ...d, pullMode } : d)) })),
      setDeckNotes: (id, notes) => set((s) => ({ decks: s.decks.map((d) => (d.id === id ? { ...d, notes } : d)) })),
      addToDeck: (deckId, cardId, delta = 1) => {
        let changed = 0;
        set((s) => ({
          decks: s.decks.map((d) => {
            if (d.id !== deckId) return d;
            // At most 4 copies of a card number, counting every printing of it.
            const step = allowedAdd(d.cards, s.cardCache, cardId, delta);
            const cards = { ...d.cards };
            const n = Math.max(0, (cards[cardId] ?? 0) + step);
            changed = n - (cards[cardId] ?? 0);
            if (n === 0) delete cards[cardId];
            else cards[cardId] = n;
            return changed ? { ...d, cards, updatedAt: Date.now() } : d;
          }),
        }));
        return changed;
      },

      importData: (json) => {
        const data = JSON.parse(json);
        set((s) => ({
          cardCache: { ...s.cardCache, ...(data.cardCache ?? {}) },
          // Older backups use tcgapi.dev card IDs; move them on the next sync.
          needsIdMigration: s.needsIdMigration || Object.values(data.cardCache ?? {}).some((c: any) => c?.source !== 'feed'),
          collection: data.collection ? upgradeCollection(data.collection) : s.collection,
          binders: data.binders ? ensureDefaultBinder(data.binders) : s.binders,
          decks: data.decks ?? s.decks,
          lists: data.lists ?? s.lists,
        }));
      },

      undoChange: (id, binderCards) => {
        const s = get();
        const entry = s.changeHistory.find((e) => e.id === id);
        if (!entry) return { done: false, problems: ['That change is no longer in the history.'] };
        if (entry.undoneBy) return { done: false, problems: ['This change was already undone.'] };
        const at = Date.now();
        const before = tracked(s);
        const names = namesFor(s.cardCache, before);
        const { problems, ...after } = revert(before, entry, names, DEFAULT_BINDER_ID, at, binderCards);
        const changes = diff(before, after);
        if (isEmpty(changes)) return { done: false, problems: problems.length ? problems : ['Nothing is left to undo: those cards have already changed back.'] };
        // Undoing an undo puts the change back ("Redid"), and the original counts as not undone.
        const title = entry.title.startsWith('Undid: ') ? `Redid: ${entry.title.slice(7)}` : `Undid: ${entry.title}`;
        const undo: HistoryEntry = { id: uid(), at, action: 'undo', title, undoOf: entry.id, ...changes };
        set({
          ...after,
          scanBinderId: after.binders.some((b) => b.id === s.scanBinderId) ? s.scanBinderId : DEFAULT_BINDER_ID,
          changeHistory: prune(
            [undo, ...s.changeHistory.map((e) => (e.id === entry.id ? { ...e, undoneBy: undo.id } : e.id === entry.undoOf ? { ...e, undoneBy: undefined } : e))],
            at
          ),
        });
        return { done: true, problems };
      },
      clearChangeHistory: () => set({ changeHistory: [] }),
    }),
    {
      name: 'arenabox-store',
      version: 4,
      storage: splitStorage(),
      migrate: (persisted: any, version) => {
        // v1 -> v2: binders. Existing cards go into Unsorted.
        if (version < 2 && persisted) {
          persisted.collection = upgradeCollection(persisted.collection);
          persisted.binders = ensureDefaultBinder(persisted.binders);
          persisted.scanBinderId = DEFAULT_BINDER_ID;
        }
        // v2 -> v3: card data comes from the ArenaBox data service instead of tcgapi.dev.
        // Drop the key and request counts, restart the catalog, and move saved cards to
        // the new IDs once the catalog has downloaded.
        if (version < 3 && persisted) {
          for (const k of ['apiKey', 'dailyRemaining', 'dailyRemainingAt', 'onboardingDone']) delete persisted[k];
          persisted.catalogSets = {};
          delete persisted.catalogCheckedAt;
          persisted.needsIdMigration = Object.keys(persisted.cardCache ?? {}).length > 0;
        }
        // v3 -> v4: cards keep their Foil price too; fetch prices again to get it.
        if (version < 4 && persisted) delete persisted.pricesHash;
        return persisted;
      },
      // Not saved: sync progress, and list filters (they reset when the app restarts).
      partialize: ({ syncStatus, listFilters, tutorialOpen, ...rest }) => rest,
      // Older saves kept list filters; start every list unfiltered anyway.
      merge: (persisted, current) => ({ ...current, ...(persisted as object), listFilters: {} }),
      onRehydrateStorage: () => (_state, error) => {
        if (!error) return;
        loadFailed = true;
        console.error('[store] Could not load saved data; saving is paused so it is not overwritten.', error);
      },
    }
  )
);
