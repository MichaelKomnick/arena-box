import { router } from 'expo-router';

/**
 * The list a card page was opened from, so the page can swipe to the previous and next cards in
 * that list's order. Kept in memory (not saved); a few at once, for card pages opened from
 * different lists further back in the navigation.
 */
const sequences = new Map<string, string[]>();
/** How many lists to remember. */
const KEEP = 8;

/**
 * Open the card at `index` of a list of card ids (as shown, top to bottom). deckId: opened from
 * a deck (Add Cards or the deck's list), so the card page offers − count + for that deck.
 */
export function openCard(ids: string[], index: number, deckId?: string) {
  const id = ids[index];
  if (!id) return;
  const token = Math.random().toString(36).slice(2, 10);
  sequences.set(token, ids);
  while (sequences.size > KEEP) sequences.delete(sequences.keys().next().value!);
  router.push(`/card/${id}?seq=${token}&i=${index}${deckId ? `&deckId=${deckId}` : ''}`);
}

/** The card ids a page was opened with, or undefined (opened on its own). */
export const cardSequence = (token?: string) => (token ? sequences.get(token) : undefined);
