import { Collection, copies } from '../store/collection';
import { DEFAULT_BINDER_ID } from '../store/useStore';
import { plural } from '../textFormat';
import { showMenu } from './AppMenu';

/** What happens to a binder's cards when the binder goes away. */
export interface BinderCardsChoice {
  moveTo?: string;
  deleteCards?: boolean;
}

/** "12 cards (15 copies)", for prompts. */
export const cardsAndCopies = (cards: number, copyCount: number) => `${plural(cards, 'card')} (${plural(copyCount, 'copy', 'copies')})`;

/** How many cards a binder holds, and the same in words. */
export function binderContents(collection: Collection, binderId: string) {
  const piles = Object.values(collection).flatMap((e) => e.binders[binderId] ?? []);
  return { cardCount: piles.length, what: cardsAndCopies(piles.length, piles.reduce((a, q) => a + copies(q), 0)) };
}

/**
 * The question asked whenever a binder that holds cards goes away: deleting it, or undoing its
 * creation. Same choices both times: move the cards to Unsorted, move them to another binder
 * (onPickOther opens the binder picker), or remove them too (confirmed once more).
 */
export function askAboutBinderCards({
  title,
  binderName,
  what,
  onChoose,
  onPickOther,
}: {
  title: string;
  binderName: string;
  what: string;
  onChoose: (choice: BinderCardsChoice) => void;
  onPickOther: () => void;
}) {
  showMenu(title, `It holds ${what}. What should happen to them?`, [
    { text: 'Move Cards To Unsorted', onPress: () => onChoose({ moveTo: DEFAULT_BINDER_ID }) },
    { text: 'Move Cards To Another Binder', onPress: onPickOther },
    {
      text: 'Delete Binder And Cards',
      style: 'destructive',
      // Removing cards is a big change, so confirm once more (it can be undone from History).
      onPress: () =>
        showMenu('Delete the cards too?', `${what} will be removed from your collection along with "${binderName}". You can undo this from History.`, [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Delete Binder And Cards', style: 'destructive', onPress: () => onChoose({ deleteCards: true }) },
        ]),
    },
    { text: 'Cancel', style: 'cancel' },
  ]);
}
