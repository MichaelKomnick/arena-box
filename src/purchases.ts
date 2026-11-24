/**
 * What's unlocked by in-app purchase (see src/iap.ts for buying and restoring):
 * - unlimited: more than FREE_LIMIT binders, decks and lists in total.
 * - themes: the paid color themes and accent colors.
 * Saved on the phone, so they work offline; the app checks them with the store when it can.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/** Binders, decks and lists you make (not Unsorted or the automatic Missing lists), in total. */
export const FREE_LIMIT = 5;

/** The two purchases. */
export type Unlock = 'unlimited' | 'themes';

/** Which unlocks are on. */
interface Unlocks {
  unlimited: boolean;
  themes: boolean;
  setUnlocked: (u: Partial<Record<Unlock, boolean>>) => void;
}

/** The saved unlocks (its own key, so importing a backup can't change them). */
export const useUnlocks = create<Unlocks>()(
  persist(
    (set) => ({
      unlimited: false,
      themes: false,
      setUnlocked: (u) => set(u),
    }),
    {
      name: 'arenabox-unlocks',
      version: 1, // the saved format
      storage: createJSONStorage(() => AsyncStorage),
      partialize: ({ unlimited, themes }) => ({ unlimited, themes }),
    }
  )
);
