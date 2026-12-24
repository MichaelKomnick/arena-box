/**
 * The app's data and every way to change it (a zustand store, saved on the phone).
 *
 * How it fits together:
 * - State: what's kept. Most of it is saved; `partialize` at the bottom lists what isn't.
 * - Actions: the functions in State. Screens call these and never edit the data themselves.
 * - History: the actions named in RECORDED are wrapped by withHistory, which compares the
 *   collection, binders and decks before and after each call and keeps what changed, so it can be
 *   undone (store/history.ts).
 * - Saving: splitStorage writes four keys (main data, card catalog, change history, what was last
 *   synced), so a scan doesn't rewrite the whole catalog. On Android big ones go in pieces (saveValues).
 *
 * Every action makes new objects instead of changing existing ones. Screens redraw, and history
 * finds what changed, by noticing that a reference is different.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { create } from 'zustand';
import { persist, PersistStorage } from 'zustand/middleware';
import { deckIdOf, deckLocation, inBinders, isDeckLocation, pulledEntries, pulledKey, movableToOtherPrintings, PrintingChoice, pullOrder, resortCopies, returnOrder, switchPlan, slotStatus } from '../deck/copies';
import { isActionPoint } from '../deck/catalog';
import { ACTION_POINTS_PER_DECK, allowedAdd } from '../deck/rules';
import { CardFilter, listDefault } from '../filters';
import { normalizeNumber, shortNumber } from '../scan/parse';
import type { Binder, Card, CardList, CollectionEntry, Deck, Doubt, Folder, FolderKind, QueueItem, ScanLogEntry, SetSync } from '../types';
import { applyArrangement, Arrangement, inScreenOrder, topPos } from './arrange';
import { copies, emptyPlace, moveCopies, sumCounts, withPlaces } from './collection';
import { plural } from '../textFormat';
import type { CloudData } from '../cloud/merge';
import { allCards, SharedItem } from '../share/itemFile';
import { combine, describe, diff, HistoryEntry, isEmpty, Names, prune, revert, Tracked } from './history';
import { upgradeCollection, upgradeHistory } from './upgrade';

/** Oldest scans drop off past this many, to keep saved data small. */
const SCAN_HISTORY_LIMIT = 2000;

/**
 * zustand hides errors while loading saved data (reading it or upgrading its format),
 * and the next save would then overwrite that data with an empty collection. After any
 * such error, saving is paused for the session so the stored data stays intact.
 */
let loadFailed = false;
/** Whether that happened (syncing stops too: the data on screen isn't the person's real data). */
export const dataLoadFailed = () => loadFailed;

/**
 * Android can't read back a saved value bigger than about 2 MB ("Row too big to fit into
 * CursorWindow"), and the card catalog is bigger than that. So there, a big value is saved in
 * pieces: its own key holds a marker with how many, and `<key>#0`, `<key>#1`, ... hold the text.
 * Reading puts them back together (on any phone, so a value saved either way can be read).
 */
const PIECE_LENGTH = Platform.OS === 'android' ? 500_000 : Infinity;
/** Saved values are JSON, which never starts with @. */
const PIECES_MARKER = '@pieces:';
const pieceKey = (key: string, i: number) => `${key}#${i}`;
/** The saved pieces of these keys (other than those in keep). */
const savedPieces = async (keys: string[], keep = new Set<string>()) =>
  (await AsyncStorage.getAllKeys()).filter((k) => !keep.has(k) && keys.some((key) => k.startsWith(`${key}#`)));

/** Key/value pairs ready to save, with big values split into pieces. */
function inPieces(pairs: [string, string][]): [string, string][] {
  const out: [string, string][] = [];
  for (const [key, value] of pairs) {
    if (value.length <= PIECE_LENGTH) {
      out.push([key, value]);
      continue;
    }
    const count = Math.ceil(value.length / PIECE_LENGTH);
    for (let i = 0; i < count; i++) out.push([pieceKey(key, i), value.slice(i * PIECE_LENGTH, (i + 1) * PIECE_LENGTH)]);
    out.push([key, `${PIECES_MARKER}${count}`]);
  }
  return out;
}

/** Save values (all or none), then drop pieces left over from bigger earlier versions. */
async function saveValues(pairs: [string, string][]) {
  const all = inPieces(pairs);
  await AsyncStorage.multiSet(all);
  if (PIECE_LENGTH === Infinity) return;
  const stale = await savedPieces(pairs.map(([k]) => k), new Set(all.map(([k]) => k)));
  if (stale.length) await AsyncStorage.multiRemove(stale);
}

/** Read a value saved with saveValues (whole or in pieces). */
async function readValue(key: string): Promise<string | null> {
  const raw = await AsyncStorage.getItem(key);
  if (!raw?.startsWith(PIECES_MARKER)) return raw;
  const count = Number(raw.slice(PIECES_MARKER.length));
  const pieces = await AsyncStorage.multiGet(Array.from({ length: count }, (_, i) => pieceKey(key, i)));
  if (pieces.some(([, v]) => v == null)) throw new Error(`Saved data is missing a piece (${key})`);
  return pieces.map(([, v]) => v).join('');
}

/** The saves waiting their turn, one after another. */
let saves: Promise<void> = Promise.resolve();
/** Wait until everything so far is saved on the phone. */
export const whenSaved = () => saves;

/**
 * Where zustand saves the data. The card catalog (thousands of cards) and the change history have
 * their own keys and are rewritten only when they change, so a scan or count change doesn't
 * rewrite megabytes. So does what was last synced (cloud), which is always written together with
 * the main data: if only one of them were saved, the next sync would count changes twice.
 */
function splitStorage(): PersistStorage<any> {
  let lastCards: unknown;
  let lastHistory: unknown;
  let lastCloud: unknown;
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
    setItem: (name, value) => (saves = saves.then(() => save(name, value)).catch((e) => console.warn('[store] Save failed', String(e?.message ?? e)))),
    removeItem: async (name) => {
      const keys = [name, `${name}:cards`, `${name}:history`, `${name}:cloud`];
      await AsyncStorage.multiRemove([...keys, ...(await savedPieces(keys))]);
    },
  };

  async function save(name: string, value: { state: any }) {
    if (loadFailed) return;
    const { cardCache, changeHistory, cloud, ...rest } = value.state;
    if (cardCache !== lastCards) {
      lastCards = cardCache;
      await saveValues([[`${name}:cards`, JSON.stringify(cardCache ?? {})]]);
    }
    // The change history also has its own key, rewritten only when it changes.
    if (changeHistory !== lastHistory) {
      lastHistory = changeHistory;
      await saveValues([[`${name}:history`, JSON.stringify(changeHistory ?? [])]]);
    }
    const main: [string, string] = [name, JSON.stringify({ ...value, state: rest })];
    if (cloud !== lastCloud) {
      await saveValues([[`${name}:cloud`, JSON.stringify(cloud ?? null)], main]);
      lastCloud = cloud;
    } else await saveValues([main]);
  }

  async function load(name: string) {
    const raw = await readValue(name);
    if (!raw) return null;
    const data = JSON.parse(raw);
    const cards = await readValue(`${name}:cards`);
    if (cards && data?.state) {
      data.state.cardCache = JSON.parse(cards);
      lastCards = data.state.cardCache;
    }
    const history = await readValue(`${name}:history`);
    if (history && data?.state) {
      data.state.changeHistory = JSON.parse(history);
      lastHistory = data.state.changeHistory;
    }
    const cloud = await readValue(`${name}:cloud`);
    if (cloud && data?.state) {
      data.state.cloud = JSON.parse(cloud) ?? undefined;
      lastCloud = data.state.cloud;
    }
    return data;
  }
}

/** Every card lives in a binder; this one always exists and can't be deleted. */
export const DEFAULT_BINDER_ID = 'unsorted';
/** A fresh Unsorted binder. */
const defaultBinder = (): Binder => ({ id: DEFAULT_BINDER_ID, name: 'Unsorted', createdAt: 0 });

/** The decks with one of them changed (and marked as just updated). */
/** A deck asking for these counts of one card's printings, its copies re-sorted to match (see resortCopies). */
function withPrintings(deck: Deck, cardCache: Record<string, Card>, counts: Record<string, number>, ap: boolean): Partial<Deck> {
  const target = { ...(ap ? deck.actionPoints : deck.cards) };
  for (const [id, n] of Object.entries(counts)) {
    if (n > 0) target[id] = n;
    else delete target[id];
  }
  const next = ap ? { ...deck, actionPoints: target } : { ...deck, cards: target };
  return { cards: next.cards, actionPoints: next.actionPoints, pulled: resortCopies(next, cardCache, Object.keys(counts)[0]) };
}

const changeDeck = (decks: Deck[], id: string, patch: Partial<Deck>) => decks.map((d) => (d.id === id ? { ...d, ...patch, updatedAt: Date.now() } : d));

/**
 * Check that a file being imported is an ArenaBox backup before anything is replaced: the parts it
 * has must have the right shape, and it must have at least one of them.
 */
export function readBackup(json: string): any {
  const isMap = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v);
  let data: any;
  try {
    data = JSON.parse(json);
  } catch {
    data = null;
  }
  const maps = ['collection', 'cardCache'];
  const arrays = ['binders', 'decks', 'lists', 'folders'];
  const ok =
    isMap(data) &&
    [...maps, ...arrays].some((k) => k !== 'cardCache' && data[k] != null) &&
    maps.every((k) => data[k] == null || isMap(data[k])) &&
    Object.values<any>(data.collection ?? {}).every((e) => isMap(e) && isMap(e.binders)) &&
    arrays.every((k) => data[k] == null || (Array.isArray(data[k]) && data[k].every((x: any) => isMap(x) && typeof x.id === 'string'))) &&
    ['decks', 'lists'].every((k) => (data[k] ?? []).every((x: any) => isMap(x.cards)));
  if (!ok) throw new Error("This file isn't an ArenaBox backup.");
  return data;
}

/** The list of binders, with Unsorted added when it's missing. */
function ensureDefaultBinder(binders: Binder[] | undefined): Binder[] {
  const list = binders ?? [];
  return list.some((b) => b.id === DEFAULT_BINDER_ID) ? list : [defaultBinder(), ...list];
}

/** A version of the synced data: its id, and what it holds. */
export interface CloudVersion {
  rev: string;
  data: CloudData;
}

/** iCloud Backup, when it's on (see src/cloud/sync.ts). */
export interface CloudState {
  /** What this device and iCloud both had when they last synced; unset until the first sync. */
  base?: CloudVersion;
  /** Versions sent to iCloud without hearing back, newest first. Kept until it's known which arrived. */
  pending?: CloudVersion[];
}

/** Everything the store keeps, and its actions. */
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
  /** What the background catalog sync is doing (not saved). */
  syncStatus: { running: boolean; message?: string };
  /** Every change to the collection, binders and decks, newest first (see store/history.ts). */
  changeHistory: HistoryEntry[];
  /** How card lists show cards: 'list' (small picture with text) or 'grid' (big pictures side by side). Shared by every list. */
  cardLayout: 'list' | 'grid';
  setCardLayout: (layout: 'list' | 'grid') => void;
  /** Cards per row in Grid; not set = Auto, by how wide the screen is. */
  gridColumns?: number;
  setGridColumns: (n?: number) => void;
  /** Each kind of card list's filters and sort ('search', 'set', 'binders', 'addCards', 'deck'), kept while the app is open. */
  listFilters: Record<string, CardFilter>;
  setListFilter: (list: string, patch: Partial<CardFilter> | null) => void;
  /** Lists you make (wishlist, trades…): not part of the collection. */
  lists: CardList[];
  createList: (name: string) => string;
  renameList: (id: string, name: string) => void;
  deleteList: (id: string) => void;
  addToList: (listId: string, cardId: string, delta: number) => void;
  /** Folders on the Binders, Decks and Lists screens (see store/arrange.ts). */
  folders: Folder[];
  createFolder: (kind: FolderKind, name: string) => string;
  renameFolder: (id: string, name: string) => void;
  /** Delete a folder: what's in it stays, outside any folder. */
  deleteFolder: (id: string) => void;
  /** Put a screen's folders and items in this order (and items in these folders). */
  arrange: (kind: FolderKind, a: Arrangement) => void;
  /** Folders shown closed (this device only, not synced). */
  closedFolders: string[];
  toggleFolder: (id: string) => void;
  /** Trading (src/trade): the nickname the other person sees, and the binders open for trades. */
  tradeNickname: string;
  tradeBinderIds: string[];
  setTradeSetup: (patch: { nickname?: string; binderIds?: string[] }) => void;
  /** This phone's id in trade rooms, so it gets its seat back when it reconnects. */
  tradeClientId: string;
  /** Finished trades already put into the collection here, so none is applied twice. */
  appliedTrades: string[];
  /**
   * A finished trade: the copies given leave the binders open for trades (in screen order), the
   * copies received go into toBinderId. One history entry. missing: given copies no longer there.
   */
  completeTrade: (t: { key: string; partner: string; give: Record<string, number>; get: Record<string, number>; toBinderId: string }) => { missing: number };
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
  setCatalogState: (patch: Partial<Pick<State, 'catalogSets' | 'catalogCheckedAt' | 'catalogSourceAt' | 'pricesHash'>>) => void;
  /** Apply today's TCGplayer Market Prices: card id -> Normal and/or Foil price. */
  applyPrices: (prices: Record<string, { normal?: number; foil?: number }>, at: number) => void;
  /** Drop cards from the catalog (the data service stopped listing them). */
  dropCards: (ids: string[]) => void;
  setSyncStatus: (status: { running: boolean; message?: string }) => void;
  findCachedByNumber: (number: string) => Card[];

  /** Add copies of a card to a binder (delta < 0 removes them). */
  addToCollection: (cardId: string, delta?: number, binderId?: string) => void;
  /** Set exactly how many copies a binder holds. */
  setBinderQty: (cardId: string, binderId: string, qty: number) => void;
  /** Move cards into a binder: from one binder, or (no fromBinderId) from every binder they're in. */
  moveCards: (cardIds: string[], toBinderId: string, fromBinderId?: string) => void;
  /** Remove cards from one binder, or (no binderId) from the whole collection. */
  removeCards: (cardIds: string[], binderId?: string) => void;

  createBinder: (name: string) => string;
  renameBinder: (id: string, name: string) => void;
  /**
   * Delete a binder. Its cards move to Unsorted unless told otherwise:
   * { moveTo } puts them in another binder, { deleteCards: true } removes them from the collection.
   */
  deleteBinder: (id: string, cards?: { moveTo?: string; deleteCards?: boolean }) => void;
  setScanBinder: (id: string) => void;
  setScanAutoAdd: (on: boolean) => void;

  /** Add one scanned copy to the review list (joins the newest row only if it's the same card, scanned back to back). */
  queueCard: (cardId: string, optionIds: string[], unsure?: Doubt) => void;
  /** Change n copies of a row to another card; if n < the row's count they become a new row below it. */
  splitQueueItem: (key: string, n: number, cardId: string) => void;
  updateQueueItem: (key: string, patch: Partial<Omit<QueueItem, 'key'>>) => void;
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
   * "Any Printing") other printings as stand-ins. n defaults to what the slot still needs;
   * cardId: only that printing. Returns copies pulled.
   */
  pullToDeck: (deckId: string, slotId: string, n?: number, cardId?: string) => number;
  /**
   * Take copies out of a deck (slotId null: every slot; n null: all), stand-ins first. They go
   * back to the binder they came from (Unsorted if that's gone), or to { binderId }, or
   * { remove: true } removes them from the collection (sold, lost). Returns copies taken out.
   */
  returnFromDeck: (deckId: string, slotId: string | null, n: number | null, to?: { binderId?: string; remove?: boolean; standInsOnly?: boolean }) => number;
  /** Copies you have in hand but never added (card id -> copies): add them to the collection straight into the deck. */
  markOwnedInDeck: (deckId: string, slotId: string, counts: Record<string, number>) => void;
  /**
   * Change Owned Printing: n copies of one printing in a deck slot are really another printing of
   * the card (e.g. marked as owned before TCGplayer listed the box topper). Your collection and
   * the deck both change; the copies stay in the slot, and keep the binder they came from.
   * Copies marked owned in the deck change first. Returns copies changed.
   */
  relabelInDeck: (deckId: string, slotId: string, fromCardId: string, toCardId: string, n: number) => number;
  /** Replace a stand-in with a copy of the slot's own printing from a binder (the stand-in goes home). */
  swapInExact: (deckId: string, slotId: string) => boolean;
  /**
   * A slot's extra copies (more than it needs, e.g. its printing was removed from the deck) stand
   * in for other printings of the same card in the deck that still need copies. Returns copies moved.
   */
  useAsStandIns: (deckId: string, slotId: string) => number;
  /**
   * Change which printings of one card a deck asks for (counts: printing id -> copies; 0 removes
   * it). Copies already in the deck fill their own printing, or stand in for the card's others.
   */
  setPrintings: (deckId: string, counts: Record<string, number>) => void;
  /** Every card in the deck to its cheapest, regular or most expensive printing (see switchPlan). Returns copies changed. */
  switchPrintings: (deckId: string, choice: PrintingChoice) => number;
  setDeckPullMode: (deckId: string, mode: 'any' | 'exact') => void;
  /** Count a deck in Missing Cards and Missing Alternate Printings (default), or leave it out. */
  setDeckInMissing: (deckId: string, counted: boolean) => void;
  /** Pull exactly these printings into these slots (one history entry), e.g. from the pull sheet. */
  pullChoices: (deckId: string, choices: { slot: string; cardId: string; n: number }[]) => number;
  setDeckNotes: (id: string, notes: string) => void;
  /** Add (or remove, delta < 0) copies. Never past 4 of a card number across printings; returns copies actually changed. */
  addToDeck: (deckId: string, cardId: string, delta?: number) => number;

  /** iCloud Backup is on; unset: off. */
  cloud?: CloudState;
  /** Turn it on or off, or record how far syncing got; with data, what synced from iCloud (in one change, see splitStorage). */
  applyCloud: (cloud: CloudState | undefined, data?: CloudData) => void;

  /** Replace the collection, binders, decks and lists with a backup's. Throws if the file isn't a backup. */
  importData: (json: string) => void;
  /** Add a shared binder, deck or list (share/itemFile.ts) as a new one; cardData only fills gaps in the card data. Returns its id. */
  importItem: (item: SharedItem, cardData?: Record<string, Card>) => string;

  /** Undo a change from the history. Returns what couldn't be put back, in plain words. */
  undoChange: (id: string, binderCards?: { moveTo?: string; deleteCards?: boolean }) => { done: boolean; problems: string[] };
  clearChangeHistory: () => void;
}

/** Changes with the same merge key this close together become one history entry. */
const MERGE_MS = 60_000;
/** A scanning session: scans this close together become one entry ("Scanned 24 cards into Unsorted"). */
const SCAN_MERGE_MS = 10 * 60_000;

/** The parts of the state the change history follows. */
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

/** A new unique id for a binder, deck, list, row or history entry. */
const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

/**
 * Which actions are recorded in the change history (lists, scans, settings and the catalog aren't).
 * action: what kind of change it counts as, for its title. mergeKey: calls with the same key made
 * close together become one entry (tapping + four times, renaming as you type).
 */
const RECORDED: Record<string, { action: string; mergeKey?: (...args: any[]) => string; title?: (...args: any[]) => string }> = {
  addToCollection: { action: 'collection', mergeKey: (cardId, _delta, binderId = DEFAULT_BINDER_ID) => `col:${cardId}:${binderId}` },
  setBinderQty: { action: 'collection', mergeKey: (cardId, binderId) => `col:${cardId}:${binderId}` },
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
  relabelInDeck: { action: 'deck' },
  swapInExact: { action: 'deck' },
  useAsStandIns: { action: 'deck' },
  setDeckInMissing: { action: 'deck' },
  setPrintings: { action: 'deck' },
  switchPrintings: { action: 'deck' },
  pullChoices: { action: 'deck' },
  importData: { action: 'import' },
  importItem: { action: 'shared', title: (item: SharedItem) => `Imported "${item.name}" (${plural(sumCounts(allCards(item)), 'card')})` },
  applyCloud: { action: 'sync', mergeKey: () => 'sync' },
  completeTrade: {
    action: 'trade',
    title: (t: { partner: string; give: Record<string, number>; get: Record<string, number> }) =>
      `Traded with ${t.partner}: gave ${plural(sumCounts(t.give), 'card')}, got ${plural(sumCounts(t.get), 'card')}`,
  },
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
      // What this call changed, as one entry (or joined to the newest one).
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
        const title = rule.title?.(...args) ?? describe(action, changes, names);
        const entry: HistoryEntry = { id: uid(), at, action, mergeKey, title, ...changes };
        set({ changeHistory: prune([entry, ...s.changeHistory], at) });
      }
      return result;
    };
  }
  return out;
}

/** The store. Screens read it with useStore((s) => ...) and redraw when that part changes. */
export const useStore = create<State>()(
  persist(
    (set, get) => withHistory(set, get, {
      cardCache: {},
      catalogSets: {},
      syncStatus: { running: false },
      collection: {},
      binders: [defaultBinder()],
      scanBinderId: DEFAULT_BINDER_ID,
      scanAutoAdd: false,
      scanQueue: [],
      scanHistory: [],
      decks: [],
      changeHistory: [],
      cardLayout: 'list',
      setCardLayout: (cardLayout) => set({ cardLayout }),
      setGridColumns: (gridColumns) => set({ gridColumns }),
      listFilters: {},
      apMatchDeckSet: true,
      tutorialSeen: false,
      tutorialOpen: false,
      openTutorial: () => set({ tutorialOpen: true }),
      closeTutorial: () => set({ tutorialOpen: false, tutorialSeen: true }),
      lists: [],
      createList: (name) => {
        const id = uid();
        set((s) => ({ lists: [{ id, name, createdAt: Date.now(), cards: {}, pos: topPos(s.lists) }, ...s.lists] }));
        return id;
      },
      tradeNickname: '',
      tradeBinderIds: [],
      setTradeSetup: ({ nickname, binderIds }) =>
        set((s) => ({ tradeNickname: nickname ?? s.tradeNickname, tradeBinderIds: binderIds ?? s.tradeBinderIds })),
      tradeClientId: uid(),
      appliedTrades: [],
      completeTrade: ({ key, give, get: got, toBinderId }) => {
        const s = get();
        if (s.appliedTrades.includes(key)) return { missing: 0 };
        const from = inScreenOrder(s.binders.filter((b) => s.tradeBinderIds.includes(b.id)), s.folders, 'binder').map((b) => b.id);
        let missing = 0;
        for (const [cardId, n] of Object.entries(give)) {
          let left = n;
          for (const binderId of from) {
            const k = Math.min(left, copies(get().collection[cardId]?.binders[binderId]));
            if (k) get().addToCollection(cardId, -k, binderId);
            left -= k;
          }
          missing += left;
        }
        for (const [cardId, n] of Object.entries(got)) get().addToCollection(cardId, n, toBinderId);
        set((st) => ({ appliedTrades: [key, ...st.appliedTrades].slice(0, 50) }));
        return { missing };
      },
      folders: [],
      createFolder: (kind, name) => {
        const id = uid();
        set((s) => ({ folders: [{ id, name, kind, createdAt: Date.now(), pos: topPos(s.folders.filter((f) => f.kind === kind)) }, ...s.folders] }));
        return id;
      },
      renameFolder: (id, name) => set((s) => ({ folders: s.folders.map((f) => (f.id === id ? { ...f, name } : f)) })),
      deleteFolder: (id) =>
        set((s) => {
          const out = <T extends { folderId?: string }>(list: T[]) =>
            list.map((x) => {
              if (x.folderId !== id) return x;
              const { folderId: _, ...rest } = x;
              return rest as T;
            });
          return { folders: s.folders.filter((f) => f.id !== id), binders: out(s.binders), decks: out(s.decks), lists: out(s.lists), closedFolders: s.closedFolders.filter((x) => x !== id) };
        }),
      arrange: (kind, a) =>
        set((s) => {
          const key = ({ binder: 'binders', deck: 'decks', list: 'lists' } as const)[kind];
          const { items, folders } = applyArrangement<Binder | Deck | CardList>(s[key], s.folders, a);
          return { [key]: items, folders } as Partial<State>;
        }),
      closedFolders: [],
      toggleFolder: (id) => set((s) => ({ closedFolders: s.closedFolders.includes(id) ? s.closedFolders.filter((x) => x !== id) : [...s.closedFolders, id] })),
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
          // Keep the price a known card already has (new card data comes without one).
          for (const c of cards) cardCache[c.id] = { ...cardCache[c.id], ...c };
          return { cardCache };
        }),

      setCatalogState: (patch) => set(patch),
      applyPrices: (prices, at) =>
        set((s) => {
          const cardCache = { ...s.cardCache };
          for (const [id, p] of Object.entries(prices)) {
            const c = cardCache[id];
            // Normal price, or Foil for cards that only come as foil (box toppers, "(Foil)" Action Points).
            if (c) cardCache[id] = { ...c, marketPrice: p.normal ?? p.foil, priceAt: at };
          }
          return { cardCache };
        }),
      dropCards: (ids) =>
        set((s) => {
          const cardCache = { ...s.cardCache };
          for (const id of ids) delete cardCache[id];
          return { cardCache };
        }),
      setSyncStatus: (syncStatus) => set({ syncStatus }),

      findCachedByNumber: (number) => {
        const full = normalizeNumber(number);
        const short = shortNumber(number);
        const all = Object.values(get().cardCache);
        const exact = all.filter((c) => normalizeNumber(c.number) === full);
        return exact.length ? exact : all.filter((c) => shortNumber(c.number) === short);
      },

      addToCollection: (cardId, delta = 1, binderId = DEFAULT_BINDER_ID) =>
        set((s) => ({
          collection:
            delta >= 0
              ? moveCopies(s.collection, cardId, null, binderId, delta, Date.now()).collection
              : moveCopies(s.collection, cardId, binderId, null, -delta, Date.now()).collection,
        })),

      setBinderQty: (cardId, binderId, qty) =>
        set((s) => {
          const places = s.collection[cardId]?.binders;
          const now = Date.now();
          const q = { qty: Math.max(0, qty), addedAt: places?.[binderId]?.addedAt ?? now };
          return { collection: withPlaces(s.collection, cardId, { ...places, [binderId]: q }, now) };
        }),

      moveCards: (cardIds, toBinderId, fromBinderId) =>
        set((s) => {
          let collection = s.collection;
          for (const cardId of cardIds) {
            // Copies in decks stay in their decks (return them from the deck instead).
            const sources = fromBinderId ? [fromBinderId] : Object.keys(collection[cardId]?.binders ?? {}).filter((b) => !isDeckLocation(b));
            for (const from of sources) collection = emptyPlace(collection, cardId, from, toBinderId);
          }
          return { collection };
        }),
      removeCards: (cardIds, binderId) =>
        set((s) => {
          let collection = s.collection;
          for (const cardId of cardIds) {
            // Every binder (copies in decks stay in their decks), or just the one.
            const sources = binderId ? [binderId] : Object.keys(collection[cardId]?.binders ?? {}).filter((b) => !isDeckLocation(b));
            for (const from of sources) collection = emptyPlace(collection, cardId, from, null);
          }
          return { collection };
        }),

      createBinder: (name) => {
        const id = uid();
        set((s) => ({ binders: [{ id, name, createdAt: Date.now(), pos: topPos(s.binders) }, ...s.binders] }));
        return id;
      },
      renameBinder: (id, name) => set((s) => ({ binders: s.binders.map((b) => (b.id === id ? { ...b, name } : b)) })),
      deleteBinder: (id, cards = {}) =>
        set((s) => {
          if (id === DEFAULT_BINDER_ID) return {};
          const target = cards.moveTo && cards.moveTo !== id ? cards.moveTo : DEFAULT_BINDER_ID;
          let collection = s.collection;
          for (const cardId of Object.keys(s.collection)) collection = emptyPlace(collection, cardId, id, cards.deleteCards ? null : target);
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
          if (top && top.cardId === cardId) {
            const merged = { ...top, count: top.count + 1, optionIds: [...new Set([...top.optionIds, ...optionIds])], unsure: top.unsure || unsure };
            return { scanQueue: [merged, ...s.scanQueue.slice(1)] };
          }
          return { scanQueue: [{ key: uid(), cardId, count: 1, optionIds, unsure }, ...s.scanQueue] };
        }),
      updateQueueItem: (key, patch) =>
        set((s) => ({
          scanQueue: s.scanQueue
            .map((q) => (q.key === key ? { ...q, ...patch } : q))
            .filter((q) => q.count > 0),
        })),
      splitQueueItem: (key, n, cardId) =>
        set((s) => {
          const i = s.scanQueue.findIndex((q) => q.key === key);
          if (i < 0) return {};
          const item = s.scanQueue[i];
          const changed = { ...item, cardId, unsure: undefined };
          if (n >= item.count) return { scanQueue: s.scanQueue.map((q, j) => (j === i ? changed : q)) };
          const queue = [...s.scanQueue];
          queue.splice(i, 1, { ...item, count: item.count - n }, { ...changed, key: uid(), count: n });
          return { scanQueue: queue };
        }),
      clearQueue: () => set({ scanQueue: [] }),
      logScan: (entry) =>
        set((s) => ({ scanHistory: [{ ...entry, id: uid(), at: Date.now() }, ...s.scanHistory].slice(0, SCAN_HISTORY_LIMIT) })),
      clearScanHistory: () => set({ scanHistory: [] }),
      commitQueue: (binderId) => {
        const { scanQueue, addToCollection } = get();
        for (const q of scanQueue) addToCollection(q.cardId, q.count, binderId);
        set({ scanQueue: [] });
      },

      createDeck: (name, series, colors) => {
        const id = uid();
        const now = Date.now();
        set((s) => ({ decks: [{ id, name, series, colors, cards: {}, createdAt: now, updatedAt: now, pos: topPos(s.decks) }, ...s.decks] }));
        return id;
      },
      addActionPoint: (deckId, cardId, delta) =>
        set((s) => {
          const deck = s.decks.find((d) => d.id === deckId);
          if (!deck || (delta > 0 && sumCounts(deck.actionPoints) + delta > ACTION_POINTS_PER_DECK)) return {};
          const actionPoints = { ...deck.actionPoints };
          const n = Math.max(0, (actionPoints[cardId] ?? 0) + delta);
          if (n === 0) delete actionPoints[cardId];
          else actionPoints[cardId] = n;
          return { decks: changeDeck(s.decks, deckId, { actionPoints }) };
        }),
      setDeckSetup: (id, series, colors) => set((s) => ({ decks: changeDeck(s.decks, id, { series, colors }) })),
      renameDeck: (id, name) => set((s) => ({ decks: changeDeck(s.decks, id, { name }) })),
      deleteDeck: (id, cards = {}) => {
        // Its copies leave first (to their binders by default), then the deck.
        get().returnFromDeck(id, null, null, { binderId: cards.moveTo, remove: cards.deleteCards });
        set((s) => ({ decks: s.decks.filter((d) => d.id !== id) }));
      },

      pullToDeck: (deckId, slotId, n, cardId) => {
        let pulled = 0;
        set((s) => {
          const deck = s.decks.find((d) => d.id === deckId);
          const st = deck && slotStatus(deck, slotId, s.cardCache, s.collection);
          if (!deck || !st) return {};
          const mode = deck.pullMode ?? 'any';
          let want = n ?? Math.max(0, st.needed - st.inDeck);
          const now = Date.now();
          const loc = deckLocation(deckId);
          // One printing if asked for; else the slot's own, then (any printing) the others as stand-ins.
          const order = pullOrder(st).filter((p) => (cardId ? p.card.id === cardId : mode === 'any' || p.card.id === slotId));
          let collection = s.collection;
          const pulledMap = { ...deck.pulled };
          for (const { card } of order) {
            for (const b of inBinders(collection, card.id)) {
              if (want <= 0) break;
              const r = moveCopies(collection, card.id, b.binderId, loc, Math.min(want, b.n), now);
              collection = r.collection;
              want -= r.moved;
              pulled += r.moved;
              const key = pulledKey(slotId, card.id, b.binderId);
              pulledMap[key] = (pulledMap[key] ?? 0) + r.moved;
            }
          }
          if (!pulled) return {};
          return { collection, decks: changeDeck(s.decks, deckId, { pulled: pulledMap }) };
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
          const entries = returnOrder(deck, slotId).filter((p) => !to.standInsOnly || p.cardId !== p.slot);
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
          return { collection, decks: changeDeck(s.decks, deckId, { pulled: pulledMap }) };
        });
        return taken;
      },

      markOwnedInDeck: (deckId, slotId, counts) =>
        set((s) => {
          const deck = s.decks.find((d) => d.id === deckId);
          if (!deck) return {};
          let collection = s.collection;
          const pulled = { ...deck.pulled };
          for (const [cardId, n] of Object.entries(counts)) {
            if (n <= 0) continue;
            collection = moveCopies(collection, cardId, null, deckLocation(deckId), n, Date.now()).collection;
            const key = pulledKey(slotId, cardId, ''); // '': these copies never were in a binder
            pulled[key] = (pulled[key] ?? 0) + n;
          }
          return { collection, decks: changeDeck(s.decks, deckId, { pulled }) };
        }),

      relabelInDeck: (deckId, slotId, fromCardId, toCardId, n) => {
        let changed = 0;
        set((s) => {
          const deck = s.decks.find((d) => d.id === deckId);
          if (!deck || fromCardId === toCardId || !s.cardCache[toCardId]) return {};
          const loc = deckLocation(deckId);
          const now = Date.now();
          let collection = s.collection;
          const pulled = { ...deck.pulled };
          // Marked-owned copies ('' origin) first: they're the ones most likely entered as a guess.
          const piles = pulledEntries(deck)
            .filter((p) => p.slot === slotId && p.cardId === fromCardId)
            .sort((a, b) => Number(!!a.from) - Number(!!b.from));
          for (const p of piles) {
            const k = Math.min(n - changed, p.n);
            if (k <= 0) break;
            const r = moveCopies(collection, fromCardId, loc, null, k, now);
            if (!r.moved) continue;
            collection = moveCopies(r.collection, toCardId, null, loc, r.moved, now).collection;
            pulled[pulledKey(slotId, fromCardId, p.from)] -= r.moved;
            const to = pulledKey(slotId, toCardId, p.from);
            pulled[to] = (pulled[to] ?? 0) + r.moved;
            changed += r.moved;
          }
          return changed ? { collection, decks: changeDeck(s.decks, deckId, { pulled }) } : {};
        });
        return changed;
      },

      setPrintings: (deckId, counts) =>
        set((s) => {
          const deck = s.decks.find((d) => d.id === deckId);
          const first = Object.keys(counts)[0];
          if (!deck || !first) return {};
          return { decks: changeDeck(s.decks, deckId, withPrintings(deck, s.cardCache, counts, !!s.cardCache[first] && isActionPoint(s.cardCache[first]))) };
        }),
      switchPrintings: (deckId, choice) => {
        let moved = 0;
        set((s) => {
          let deck = s.decks.find((d) => d.id === deckId);
          if (!deck) return {};
          const plan = switchPlan(deck, s.cardCache, choice);
          moved = plan.moved;
          for (const c of plan.changes) deck = { ...deck, ...withPrintings(deck, s.cardCache, c.counts, c.ap) };
          return moved ? { decks: changeDeck(s.decks, deckId, { cards: deck.cards, actionPoints: deck.actionPoints, pulled: deck.pulled }) } : {};
        });
        return moved;
      },
      useAsStandIns: (deckId, slotId) => {
        let moved = 0;
        set((s) => {
          const deck = s.decks.find((d) => d.id === deckId);
          if (!deck) return {};
          const r = movableToOtherPrintings(deck, s.cardCache, slotId);
          moved = r.moved;
          return moved ? { decks: changeDeck(s.decks, deckId, { pulled: r.pulled }) } : {};
        });
        return moved;
      },
      swapInExact: (deckId, slotId) => {
        const s = get();
        const deck = s.decks.find((d) => d.id === deckId);
        const st = deck && slotStatus(deck, slotId, s.cardCache, s.collection);
        if (!st || !st.standIns || !st.availableExact) return false;
        s.returnFromDeck(deckId, slotId, 1, { standInsOnly: true });
        return get().pullToDeck(deckId, slotId, 1, slotId) > 0;
      },

      pullChoices: (deckId, choices) => choices.reduce((a, c) => a + (c.n > 0 ? get().pullToDeck(deckId, c.slot, c.n, c.cardId) : 0), 0),

      setDeckPullMode: (deckId, pullMode) => set((s) => ({ decks: s.decks.map((d) => (d.id === deckId ? { ...d, pullMode } : d)) })),
      setDeckInMissing: (deckId, counted) => set((s) => ({ decks: changeDeck(s.decks, deckId, { notInMissing: counted ? undefined : true }) })),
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
        const data = readBackup(json);
        set((s) => {
          const binders = data.binders ? ensureDefaultBinder(data.binders) : s.binders;
          return {
            // The backup's cards only fill gaps: the phone's own card data may be newer.
            cardCache: { ...(data.cardCache ?? {}), ...s.cardCache },
            collection: data.collection ? upgradeCollection(data.collection) : s.collection,
            binders,
            decks: data.decks ?? s.decks,
            lists: data.lists ?? s.lists,
            folders: data.folders ?? (data.binders || data.decks || data.lists ? [] : s.folders),
            // The scanner's binder may not exist in the backup.
            scanBinderId: binders.some((b) => b.id === s.scanBinderId) ? s.scanBinderId : DEFAULT_BINDER_ID,
          };
        });
      },

      importItem: (item, cardData = {}) => {
        set((s) => ({ cardCache: { ...cardData, ...s.cardCache } }));
        if (item.kind === 'list') {
          const id = get().createList(item.name);
          set((s) => ({ lists: s.lists.map((l) => (l.id === id ? { ...l, cards: allCards(item) } : l)) }));
          return id;
        }
        if (item.kind === 'deck') {
          const id = get().createDeck(item.name, item.series, item.colors);
          set((s) => ({ decks: changeDeck(s.decks, id, { cards: { ...item.cards }, actionPoints: { ...item.actionPoints }, notes: item.notes }) }));
          return id;
        }
        const id = get().createBinder(item.name);
        const now = Date.now();
        let collection = get().collection;
        for (const [cardId, n] of Object.entries(allCards(item))) collection = moveCopies(collection, cardId, null, id, n, now).collection;
        set({ collection });
        return id;
      },

      applyCloud: (cloud, data) =>
        set((s) => {
          if (!data) return { cloud };
          const binders = ensureDefaultBinder(data.binders);
          // The scanner's binder may have been deleted on the other device.
          return { cloud, ...data, folders: data.folders ?? [], binders, scanBinderId: binders.some((b) => b.id === s.scanBinderId) ? s.scanBinderId : DEFAULT_BINDER_ID };
        }),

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
      version: 5,
      storage: splitStorage(),
      migrate: (saved: any, version) => {
        // v4 -> v5: foil copies join the normal ones (see store/upgrade.ts).
        if (version < 5 && saved) {
          saved.collection = upgradeCollection(saved.collection);
          saved.changeHistory = upgradeHistory(saved.changeHistory);
        }
        return saved;
      },
      // Not saved: sync progress, and list filters (they reset when the app restarts).
      partialize: ({ syncStatus, listFilters, tutorialOpen, ...rest }) => rest,
      onRehydrateStorage: () => (_state, error) => {
        if (!error) return;
        loadFailed = true;
        console.error('[store] Could not load saved data; saving is paused so it is not overwritten.', error);
      },
    }
  )
);
