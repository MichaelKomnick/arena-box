/**
 * The shapes of the app's data. These are what's saved on the phone and in backups, so renaming or
 * removing a field here needs a migration in store/useStore.ts.
 */

/** One printing of a card, from the catalog. Alternate printings are separate cards with the same number. */
export interface Card {
  /** TCGplayer product id ("715632"), or "<id>-foil" for the foil of an Action Point. */
  id: string;
  name: string;
  /** Printed card number, e.g. "UA01BT/CGH-1-001" */
  number: string;
  rarity?: string;
  imageUrl?: string;
  setId?: string;
  setName?: string;
  /** Series code derived from the card number, e.g. "CGH", "JJK" */
  series?: string;
  /** TCGplayer Market Price in USD: Normal, or Foil when it only comes as foil. */
  marketPrice?: number;
  tcgplayerUrl?: string;
  /** Printed details, as the data service names them: type, energy, ap, trigger, text, color… (see catalog/sync.ts). */
  attributes?: Record<string, unknown>;
  /** When marketPrice was last fetched (ms). */
  priceAt?: number;
  /** Fingerprint of the card's artwork, for cards with alt-art siblings (see src/scan/art.ts). */
  art?: string;
}

/** Copies of one card in one binder. */
export interface BinderQty {
  qty: number;
  /** When this place first got the card (ms). */
  addedAt: number;
}

/**
 * One card across the whole collection. qty is the total over all binders and
 * decks, kept in sync by the store so code that only cares about "how many do
 * I own" doesn't need to know about them.
 */
export interface CollectionEntry {
  cardId: string;
  qty: number;
  addedAt: number;
  /** Place -> copies there. A place is a binder id, or "deck:<id>" for copies in a deck. */
  binders: Record<string, BinderQty>;
}

/**
 * Where a binder, deck or list sits on its screen: its place in the order (lower first; unset on
 * data saved before ordering existed, which keeps its old order) and the folder it's in.
 */
export interface Placed {
  pos?: number;
  /** A Folder of the same kind; unset (or a folder that's gone): not in a folder. */
  folderId?: string;
}

/** What a folder groups: binders, decks or lists (each screen has its own folders). */
export type FolderKind = 'binder' | 'deck' | 'list';

/** A folder on the Binders, Decks or Lists screen (one level: folders don't hold folders). */
export interface Folder {
  id: string;
  name: string;
  kind: FolderKind;
  pos?: number;
  createdAt: number;
}

/** A folder for cards, usually matching a physical binder or box. */
export interface Binder extends Placed {
  id: string;
  name: string;
  createdAt: number;
}

/** A list of cards you make yourself (wishlist, trades…). Never counts toward your collection. */
export interface CardList extends Placed {
  id: string;
  name: string;
  createdAt: number;
  /** cardId (a printing) -> copies */
  cards: Record<string, number>;
}

/** A deck: what it should hold (cards, actionPoints), and which real copies are in it (pulled). */
export interface Deck extends Placed {
  id: string;
  name: string;
  /** Series code the deck is built from ("CGH"); older decks may not have one. */
  series?: string;
  /** Colors the deck plays (one is conventional, more are allowed). */
  colors?: string[];
  notes?: string;
  /** The 50 cards: cardId -> copies. Never Action Points. */
  cards: Record<string, number>;
  /** Action Point cards (3 per deck, set aside, not part of the 50): cardId -> copies. */
  actionPoints?: Record<string, number>;
  /**
   * Real copies in the deck (see deck/copies.ts): "slot|card|from" -> copies. The copies
   * themselves sit in the collection under "deck:<id>".
   */
  pulled?: Record<string, number>;
  /** Pulling fills a slot with its own printing only ('exact') or any printing ('any', default). */
  pullMode?: 'any' | 'exact';
  /** Left out of Missing Cards and Missing Alternate Printings (true); counted by default. */
  notInMissing?: boolean;
  createdAt: number;
  updatedAt: number;
}

/**
 * Why a scan should be double-checked: 'name' = matched by name only (could be a different card),
 * 'printing' = several printings share the number (regular, box topper, foil…).
 */
export type Doubt = 'name' | 'printing';

/** A scanned card waiting in the review list (Auto-add off). */
export interface QueueItem {
  key: string;
  cardId: string;
  count: number;
  /** Other cards the scan could have been (printings, same-name versions). */
  optionIds: string[];
  /** Set when the person should double-check this row. */
  unsure?: Doubt;
}

/** One scan, kept in the scan history. */
export interface ScanLogEntry {
  id: string;
  cardId: string;
  at: number;
  /** Binder it went into (Auto-add on). */
  binderId?: string;
  /** Went to the review list instead (Auto-add off). */
  queued?: boolean;
}

/** Sync state of one set in the on-device catalog. */
export interface SetSync {
  id: string;
  name: string;
  abbreviation?: string;
  releaseDate?: string;
  cardCount?: number;
  /** The data service's fingerprint of this set's file; a new value means its cards changed. */
  hash?: string;
}
