/**
 * ArenaBox Pro, the one in-app purchase (see src/iap.ts for buying and restoring). It unlocks:
 * - more than FREE_LIMIT binders, decks and lists in total;
 * - the paid color themes and accent colors.
 * Saved on the phone, so it works offline; the app checks it with the store when it can.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/** Binders, decks and lists you make (not Unsorted or the automatic Missing lists), in total. */
export const FREE_LIMIT = 5;

/** Whether ArenaBox Pro is on. */
interface Unlocks {
  pro: boolean;
  setPro: (on: boolean) => void;
}

/** The saved unlock (its own key, so importing a backup can't change it). */
export const useUnlocks = create<Unlocks>()(
  persist(
    (set) => ({
      pro: false,
      setPro: (pro) => set({ pro }),
    }),
    {
      name: 'arenabox-unlocks',
      version: 1, // the saved format
      storage: createJSONStorage(() => AsyncStorage),
      partialize: ({ pro }) => ({ pro }),
    }
  )
);
