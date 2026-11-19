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
  marketPrice?: number;
  printing?: string;
  tcgplayerUrl?: string;
  attributes?: Record<string, unknown>;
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

export interface Deck {
  id: string;
  name: string;
  notes?: string;
  /** cardId -> copies */
  cards: Record<string, number>;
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
