import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { Card, CollectionEntry, Deck } from '../types';
import { normalizeNumber, shortNumber } from '../scan/parse';

interface State {
  apiKey: string;
  /** Every card we've ever fetched, so browsing/scanning works offline and saves API quota. */
  cardCache: Record<string, Card>;
  collection: Record<string, CollectionEntry>;
  decks: Deck[];
  dailyRemaining?: number;
  /** The first-launch API key tutorial was finished or skipped. */
  onboardingDone: boolean;
  /** Whether the API key tutorial is showing (not persisted). */
  tutorialOpen: boolean;

  openTutorial: () => void;
  /** Close the tutorial and remember that the user has seen it. */
  closeTutorial: () => void;
  setApiKey: (k: string) => void;
  setDailyRemaining: (n?: number) => void;
  cacheCards: (cards: Card[]) => void;
  findCachedByNumber: (number: string) => Card[];

  addToCollection: (cardId: string, delta?: number, foil?: boolean) => void;
  setCollectionQty: (cardId: string, qty: number, foilQty: number) => void;

  createDeck: (name: string) => string;
  renameDeck: (id: string, name: string) => void;
  deleteDeck: (id: string) => void;
  setDeckNotes: (id: string, notes: string) => void;
  addToDeck: (deckId: string, cardId: string, delta?: number) => void;

  importData: (json: string) => void;
}

const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      apiKey: '',
      cardCache: {},
      collection: {},
      decks: [],
      onboardingDone: false,
      tutorialOpen: false,

      openTutorial: () => set({ tutorialOpen: true }),
      closeTutorial: () => set({ tutorialOpen: false, onboardingDone: true }),
      setApiKey: (apiKey) => set({ apiKey: apiKey.trim() }),
      setDailyRemaining: (dailyRemaining) => dailyRemaining !== undefined && set({ dailyRemaining }),

      cacheCards: (cards) =>
        set((s) => {
          const cardCache = { ...s.cardCache };
          for (const c of cards) cardCache[c.id] = { ...cardCache[c.id], ...c };
          return { cardCache };
        }),

      findCachedByNumber: (number) => {
        const full = normalizeNumber(number);
        const short = shortNumber(number);
        const all = Object.values(get().cardCache);
        const exact = all.filter((c) => normalizeNumber(c.number) === full);
        return exact.length ? exact : all.filter((c) => shortNumber(c.number) === short);
      },

      addToCollection: (cardId, delta = 1, foil = false) =>
        set((s) => {
          const prev = s.collection[cardId] ?? { cardId, qty: 0, foilQty: 0, addedAt: Date.now() };
          const next = {
            ...prev,
            qty: foil ? prev.qty : Math.max(0, prev.qty + delta),
            foilQty: foil ? Math.max(0, prev.foilQty + delta) : prev.foilQty,
          };
          const collection = { ...s.collection };
          if (next.qty + next.foilQty === 0) delete collection[cardId];
          else collection[cardId] = next;
          return { collection };
        }),

      setCollectionQty: (cardId, qty, foilQty) =>
        set((s) => {
          const collection = { ...s.collection };
          if (qty + foilQty <= 0) delete collection[cardId];
          else collection[cardId] = { cardId, qty, foilQty, addedAt: s.collection[cardId]?.addedAt ?? Date.now() };
          return { collection };
        }),

      createDeck: (name) => {
        const id = uid();
        const now = Date.now();
        set((s) => ({ decks: [{ id, name, cards: {}, createdAt: now, updatedAt: now }, ...s.decks] }));
        return id;
      },
      renameDeck: (id, name) => set((s) => ({ decks: s.decks.map((d) => (d.id === id ? { ...d, name, updatedAt: Date.now() } : d)) })),
      deleteDeck: (id) => set((s) => ({ decks: s.decks.filter((d) => d.id !== id) })),
      setDeckNotes: (id, notes) => set((s) => ({ decks: s.decks.map((d) => (d.id === id ? { ...d, notes } : d)) })),
      addToDeck: (deckId, cardId, delta = 1) =>
        set((s) => ({
          decks: s.decks.map((d) => {
            if (d.id !== deckId) return d;
            const cards = { ...d.cards };
            const n = Math.max(0, (cards[cardId] ?? 0) + delta);
            if (n === 0) delete cards[cardId];
            else cards[cardId] = n;
            return { ...d, cards, updatedAt: Date.now() };
          }),
        })),

      importData: (json) => {
        const data = JSON.parse(json);
        set((s) => ({
          cardCache: { ...s.cardCache, ...(data.cardCache ?? {}) },
          collection: data.collection ?? s.collection,
          decks: data.decks ?? s.decks,
        }));
      },
    }),
    {
      name: 'arenabox-store',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: ({ tutorialOpen, ...rest }) => rest,
    }
  )
);
