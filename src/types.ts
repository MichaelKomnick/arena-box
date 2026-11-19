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

export interface CollectionEntry {
  cardId: string;
  qty: number;
  foilQty: number;
  addedAt: number;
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
