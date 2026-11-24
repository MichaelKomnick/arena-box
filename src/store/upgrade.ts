/**
 * Data saved by app versions up to 0.1.0 build 1 counted foil copies separately (foilQty, and f0/f1
 * in the history). Foils are their own printings now, so those copies join the normal count. Used
 * once when the saved data loads (store version 5), and on every imported backup.
 */
import type { BinderQty, CollectionEntry } from '../types';
import { makeEntry } from './collection';
import type { HistoryEntry } from './history';

/** A collection with foil copies joined to the normal ones, and its totals worked out again. */
export function upgradeCollection(saved: Record<string, any> | undefined): Record<string, CollectionEntry> {
  const out: Record<string, CollectionEntry> = {};
  for (const [cardId, e] of Object.entries(saved ?? {})) {
    const places: Record<string, BinderQty> = {};
    for (const [place, q] of Object.entries<any>(e.binders)) places[place] = { qty: (q.qty ?? 0) + (q.foilQty ?? 0), addedAt: q.addedAt ?? Date.now() };
    const entry = makeEntry(cardId, places, e.addedAt ?? Date.now());
    if (entry) out[cardId] = entry;
  }
  return out;
}

/** The same for the change history, so old changes can still be undone. */
export const upgradeHistory = (saved: any[] | undefined): HistoryEntry[] =>
  (saved ?? []).map((e) => ({
    ...e,
    cards: e.cards.map(({ f0 = 0, f1 = 0, ...c }: any) => ({ ...c, q0: c.q0 + f0, q1: c.q1 + f1 })),
  }));
