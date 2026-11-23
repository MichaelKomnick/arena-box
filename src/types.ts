export interface Card {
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
  /** TCGplayer Market Price (USD) of the card's main version: Normal, or Foil when it only comes as foil. */
  marketPrice?: number;
  /**
   * TCGplayer Market Price of the foil version, when the same card (same ID) also comes in foil,
   * e.g. Action Points (AP01 Normal $0.54, Foil $29.23).
   */
  foilPrice?: number;
  printing?: string;
  tcgplayerUrl?: string;
  attributes?: Record<string, unknown>;
  /** When marketPrice was last fetched (ms). */
  priceAt?: number;
  /** 'feed' = from the ArenaBox data service; unset = older tcgapi.dev data (IDs differ). */
  source?: 'feed';
  /** Fingerprint of the card's artwork, for cards with alt-art siblings (see src/scan/art.ts). */
  art?: string;
}

/** Copies of one card in one binder. */
export interface BinderQty {
  qty: number;
  foilQty: number;
  addedAt: number;
}

/**
 * One card across the whole collection. qty/foilQty are totals over all
 * binders, kept in sync by the store so code that only cares about "how many
 * do I own" doesn't need to know about binders.
 */
export interface CollectionEntry {
  cardId: string;
  qty: number;
  foilQty: number;
  addedAt: number;
  /** binderId -> copies in that binder */
  binders: Record<string, BinderQty>;
}

/** A folder for cards, usually matching a physical binder or box. */
export interface Binder {
  id: string;
  name: string;
  createdAt: number;
}

/** A list of cards you make yourself (wishlist, trades…). Never counts toward your collection. */
export interface CardList {
  id: string;
  name: string;
  createdAt: number;
  /** cardId (a printing) -> copies */
  cards: Record<string, number>;
}

export interface Deck {
  id: string;
  name: string;
  /** Series code the deck is built from ("CGH"); older decks may not have one. */
  series?: string;
  /** Colors the deck plays (one is conventional, more are allowed). */
  colors?: string[];
  notes?: string;
  /** cardId -> copies */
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
  createdAt: number;
  updatedAt: number;
}

export interface CardSet {
  id: string;
  name: string;
  abbreviation?: string;
  releaseDate?: string;
  cardCount?: number;
}

export type Doubt = 'name' | 'printing';

/** A scanned card waiting in the review list (Auto-add off). */
export interface QueueItem {
  key: string;
  cardId: string;
  count: number;
  foil: boolean;
  /** Other cards the scan could have been (printings, same-name versions). */
  optionIds: string[];
  /**
   * Why the user should double-check this scan: 'name' = matched by name only (could be a
   * different card), 'printing' = several printings share the number (regular vs box topper…).
   * true is the older form of 'name'.
   */
  unsure?: Doubt | boolean;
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
  syncedAt?: number;
}
