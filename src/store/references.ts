import { pulledEntries } from '../deck/copies';
import type { CardList, CollectionEntry, Deck, QueueItem, ScanLogEntry } from '../types';

/**
 * Every card id your data points at. Used wherever cards could be dropped or must be kept:
 * syncing (a card removed from the catalog stays while you still have it), moving old card ids,
 * and backups (which carry the cards they mention). Pass only the parts that matter.
 */
export function referencedCardIds(data: {
  collection?: Record<string, CollectionEntry>;
  decks?: Deck[];
  lists?: CardList[];
  scanQueue?: QueueItem[];
  scanHistory?: ScanLogEntry[];
}): Set<string> {
  return new Set([
    ...Object.keys(data.collection ?? {}),
    ...(data.decks ?? []).flatMap((d) => [
      ...Object.keys(d.cards),
      ...Object.keys(d.actionPoints ?? {}),
      ...pulledEntries(d).flatMap((p) => [p.slot, p.cardId]),
    ]),
    ...(data.lists ?? []).flatMap((l) => Object.keys(l.cards)),
    ...(data.scanQueue ?? []).flatMap((q) => [q.cardId, ...q.optionIds]),
    ...(data.scanHistory ?? []).map((h) => h.cardId),
  ]);
}
