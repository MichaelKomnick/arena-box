/**
 * The settings menus of a binder, a deck and a list (Change Name, Export, View History, Delete…), with
 * the dialogs they open (and Export: share/transfer.ts). Each is one hook used in two places, so they're always the same:
 * the ⚙ on the item's own screen, and holding the item on the Binders, Decks or Lists screen.
 *
 * const settings = useDeckSettings({ onDeleted }); settings.open(deck) shows the menu (extra
 * buttons, e.g. Move To Folder, come first); render settings.element once on the screen.
 */
import { nav } from '../nav';
import React, { useState } from 'react';
import { addCardToDeck } from '../deck/addCard';
import { deckSummary, defaultPull, deckSlots, movableToOtherPrintings, PullChoice, returnPlan, slotStatus } from '../deck/copies';
import { listName, printingName } from '../scan/printings';
import { exportMenu, sharedItem } from '../share/transfer';
import { sumCounts } from '../store/collection';
import { DEFAULT_BINDER_ID, useStore } from '../store/useStore';
import { plural } from '../textFormat';
import type { Binder, CardList, Deck } from '../types';
import { MenuButton, showMenu } from './AppMenu';
import { askAboutBinderCards, BinderCardsChoice, binderContents } from './binderCards';
import { BinderPicker } from './BinderPicker';
import { DeckSetup } from './DeckSetup';
import { NamePrompt } from './NamePrompt';
import { PullItem, PullSheet } from './PullSheet';

/** A settings menu: open it for an item, and the dialogs to render on the screen. */
export interface ItemSettings<T> {
  open: (item: T, extra?: MenuButton[]) => void;
  element: React.ReactElement;
}

/** What happens after an item is deleted (its own screen goes back; a list of them stays). */
type Options = { onDeleted?: () => void };

const CANCEL: MenuButton = { text: 'Cancel', style: 'cancel' };
/** Item menus' titles are the item's name (shown only when opened by holding the item). */
const NAMED = { named: true };

/** A binder's settings: Change Name, Export, View History, Delete Binder (not for Unsorted). */
export function useBinderSettings({ onDeleted }: Options = {}): ItemSettings<Binder> {
  const [renaming, setRenaming] = useState<Binder | null>(null);
  /** Deleting a binder whose cards go to another binder: pick that binder. */
  const [movingOut, setMovingOut] = useState<{ binder: Binder; what: string } | null>(null);
  const { renameBinder, deleteBinder } = useStore.getState();

  const finish = (binder: Binder, cards?: BinderCardsChoice) => {
    deleteBinder(binder.id, cards);
    onDeleted?.();
  };

  /** Ask before deleting; with cards in it, ask what happens to them. */
  function confirmDelete(binder: Binder) {
    const { cardCount, what } = binderContents(useStore.getState().collection, binder.id);
    if (!cardCount)
      return showMenu(`Delete "${binder.name}"?`, 'This binder is empty.', [CANCEL, { text: 'Delete Binder', style: 'destructive', onPress: () => finish(binder) }]);
    askAboutBinderCards({ title: `Delete "${binder.name}"?`, binderName: binder.name, what, onChoose: (c) => finish(binder, c), onPickOther: () => setMovingOut({ binder, what }) });
  }

  return {
    open: (binder, extra = []) =>
      showMenu(extra.length ? binder.name : '', undefined, [
        ...extra,
        { text: 'Change Name', onPress: () => setRenaming(binder) },
        { text: 'Export', onPress: () => exportMenu(sharedItem('binder', binder)) },
        { text: 'View History', onPress: () => nav.push(`/history?binderId=${binder.id}`) },
        ...(binder.id === DEFAULT_BINDER_ID ? [] : [{ text: 'Delete Binder', style: 'destructive' as const, onPress: () => confirmDelete(binder) }]),
        CANCEL,
      ], NAMED),
    element: (
      <>
        <NamePrompt
          visible={!!renaming}
          title="Binder Name"
          placeholder="Binder name"
          confirmLabel="Save"
          initial={renaming?.name ?? ''}
          onSubmit={(name) => (renaming && renameBinder(renaming.id, name), setRenaming(null))}
          onClose={() => setRenaming(null)}
        />
        <BinderPicker
          visible={!!movingOut}
          title={movingOut ? `Move ${movingOut.what} to…` : ''}
          excludeId={movingOut?.binder.id}
          onPick={(to) => {
            const m = movingOut;
            setMovingOut(null);
            if (m) finish(m.binder, { moveTo: to });
          }}
          onClose={() => setMovingOut(null)}
        />
      </>
    ),
  };
}

/** Your own list's settings: Change Name, Export, Delete List. */
export function useListSettings({ onDeleted }: Options = {}): ItemSettings<CardList> {
  const [renaming, setRenaming] = useState<CardList | null>(null);
  const { renameList, deleteList } = useStore.getState();
  return {
    open: (list, extra = []) =>
      showMenu(extra.length ? list.name : '', undefined, [
        ...extra,
        { text: 'Change Name', onPress: () => setRenaming(list) },
        { text: 'Export', onPress: () => exportMenu(sharedItem('list', list)) },
        {
          text: 'Delete List',
          style: 'destructive',
          onPress: () =>
            showMenu(`Delete "${list.name}"?`, "Only the list goes; your collection and decks don't change.", [
              CANCEL,
              { text: 'Delete List', style: 'destructive', onPress: () => (deleteList(list.id), onDeleted?.()) },
            ]),
        },
        CANCEL,
      ], NAMED),
    element: (
      <NamePrompt
        visible={!!renaming}
        title="List Name"
        placeholder="List name"
        confirmLabel="Save"
        initial={renaming?.name ?? ''}
        onSubmit={(name) => (renaming && renameList(renaming.id, name), setRenaming(null))}
        onClose={() => setRenaming(null)}
      />
    ),
  };
}

/** A deck's settings, and the copy moving they share with the deck's own screen. */
export interface DeckSettings extends ItemSettings<Deck> {
  /** Pull these cards with any printing: what needs a choice goes to the pull sheet. One history entry. */
  pullWithChoice: (deck: Deck, slotIds: string[]) => void;
  /** Take copies out of a deck (slotId null: all): to their binders, another binder, or out of the collection. */
  returnCopies: (deck: Deck, slotId: string | null, n: number | null, title: string, message: string, onDone?: () => void, first?: MenuButton[]) => void;
  /**
   * Change how many of a card a deck wants (addCardToDeck). When that leaves more copies in the
   * deck than it now wants, asks where the extra copies go: their binders, another binder, out of
   * the collection, or (when another printing of the card in the deck needs copies) standing in for it.
   */
  changeCount: (deckId: string, cardId: string, delta: number) => void;
  /** Ask about a slot's extra copies (more in the deck than it wants), as changeCount does. */
  askAboutExtra: (deckId: string, slotId: string) => void;
  /** Open Change Set And Colors for a deck. */
  editSet: (deck: Deck) => void;
}

/**
 * A deck's settings: Change Name, Change Set And Colors, Pull All Available, Return All To
 * Collection, the pull setting, Export, View History, Delete Deck.
 */
export function useDeckSettings({ onDeleted }: Options = {}): DeckSettings {
  const [renaming, setRenaming] = useState<Deck | null>(null);
  const [editing, setEditing] = useState<Deck | null>(null);
  /** Binder picker for "Choose Another Binder" (returning cards) and moving a deleted deck's cards. */
  const [picker, setPicker] = useState<{ title: string; onPick: (binderId: string) => void } | null>(null);
  /** The pull sheet: cards that need a choice of printings, and picks with nothing to decide. */
  const [pulling, setPulling] = useState<{ deckId: string; ask: PullItem[]; auto: PullChoice[] } | null>(null);
  const st = useStore.getState;

  /** Where copies would go by default, in words: "Main Binder ×3 · Unsorted ×1". */
  function homes(deck: Deck, slotId: string | null, n: number | null) {
    const { binders } = st();
    const plan = returnPlan(deck, slotId, n, new Set(binders.map((b) => b.id)), DEFAULT_BINDER_ID);
    return [...plan].map(([b, k]) => `${binders.find((x) => x.id === b)?.name ?? 'Unsorted'} ×${k}`).join(' · ');
  }

  function pullWithChoice(deck: Deck, slotIds: string[]) {
    const { cardCache, collection, pullChoices } = st();
    const auto: PullChoice[] = [];
    const ask: PullItem[] = [];
    for (const id of slotIds) {
      const s = slotStatus(deck, id, cardCache, collection);
      if (!s || s.inDeck >= s.needed) continue;
      const d = defaultPull(s);
      if (d.choice) ask.push({ status: s, picks: d.picks });
      else auto.push(...d.picks);
    }
    if (ask.length) setPulling({ deckId: deck.id, ask, auto });
    else if (auto.length) pullChoices(deck.id, auto);
  }

  function returnCopies(deck: Deck, slotId: string | null, n: number | null, title: string, message: string, onDone?: () => void, first: MenuButton[] = []) {
    const { returnFromDeck } = st();
    const where = homes(deck, slotId, n);
    showMenu(title, where ? `${message}\n\nTo their binders: ${where}` : message, [
      ...first,
      { text: 'Return To Their Binders', onPress: () => (returnFromDeck(deck.id, slotId, n), onDone?.()) },
      { text: 'Choose Another Binder', onPress: () => setPicker({ title: 'Return to…', onPick: (b) => (returnFromDeck(deck.id, slotId, n, { binderId: b }), onDone?.()) }) },
      {
        text: 'Remove From Collection',
        style: 'destructive',
        onPress: () =>
          showMenu('Remove from your collection?', 'For cards you sold, traded or lost. You can undo this from History.', [
            CANCEL,
            { text: 'Remove From Collection', style: 'destructive', onPress: () => (returnFromDeck(deck.id, slotId, n, { remove: true }), onDone?.()) },
          ]),
      },
      { text: onDone ? 'Cancel' : 'Keep In Deck', style: 'cancel' },
    ]);
  }

  function askAboutExtra(deckId: string, slotId: string) {
    const { decks, cardCache, collection, useAsStandIns } = st();
    const deck = decks.find((d) => d.id === deckId);
    const s = deck && slotStatus(deck, slotId, cardCache, collection);
    if (!deck || !s || s.inDeck <= s.needed) return;
    const extra = s.inDeck - s.needed;
    const name = listName(s.slot.name);
    // Another printing of the card in the deck still needs copies: these can stand in for it.
    const standIn = movableToOtherPrintings(deck, cardCache, slotId);
    const first: MenuButton[] = standIn.moved
      ? [{ text: `Keep As Stand-In For ${standIn.to.map((id) => printingName(cardCache[id])).join(' And ')}`, onPress: () => useAsStandIns(deckId, slotId) }]
      : [];
    const message = s.needed
      ? `The deck now needs ${s.needed} ${printingName(s.slot)} but has ${s.inDeck} in it.`
      : `${plural(extra, `copy of ${printingName(s.slot)}`, `copies of ${printingName(s.slot)}`)} ${extra === 1 ? 'is' : 'are'} still in the deck.`;
    returnCopies(deck, slotId, extra, `Return ${extra} ${name} to your collection?`, message, undefined, first);
  }

  function changeCount(deckId: string, cardId: string, delta: number) {
    addCardToDeck(deckId, cardId, delta); // refuses, and says why, past the deck's limits
    if (delta < 0) askAboutExtra(deckId, cardId);
  }

  function confirmDelete(deck: Deck) {
    const { deleteDeck } = st();
    const held = sumCounts(deck.pulled);
    const done = () => onDeleted?.();
    // Cards in the deck: the same three choices as deleting a binder, worded for a deck.
    if (held > 0) {
      const what = plural(held, 'card');
      return showMenu(`Delete "${deck.name}"?`, `It holds ${what}. What should happen to them?\n\nTo their binders: ${homes(deck, null, null)}`, [
        { text: 'Return Cards To Their Binders', onPress: () => (deleteDeck(deck.id), done()) },
        { text: 'Move Cards To Another Binder', onPress: () => setPicker({ title: `Move ${what} to…`, onPick: (b) => (deleteDeck(deck.id, { moveTo: b }), done()) }) },
        {
          text: 'Delete Deck And Cards',
          style: 'destructive',
          onPress: () =>
            showMenu('Delete the cards too?', `${what} will be removed from your collection along with "${deck.name}". You can undo this from History.`, [
              CANCEL,
              { text: 'Delete Deck And Cards', style: 'destructive', onPress: () => (deleteDeck(deck.id, { deleteCards: true }), done()) },
            ]),
        },
        CANCEL,
      ]);
    }
    showMenu('Delete deck?', `${deck.name}\n\nYou can undo this from History.`, [CANCEL, { text: 'Delete', style: 'destructive', onPress: () => (deleteDeck(deck.id), done()) }]);
  }

  function open(deck: Deck, extra: MenuButton[] = []) {
    const { cardCache, collection, setDeckPullMode, setDeckInMissing } = st();
    // Pull All covers the cards and the Action Points.
    const canPullAll = deckSummary(deck, cardCache, collection).canPull + deckSummary(deck, cardCache, collection, 'ap').canPull;
    const held = sumCounts(deck.pulled);
    const pullMode = deck.pullMode ?? 'any';
    showMenu(extra.length ? deck.name : '', undefined, [
      ...extra,
      { text: 'Change Name', onPress: () => setRenaming(deck) },
      { text: 'Change Set And Colors', onPress: () => setEditing(deck) },
      ...(canPullAll ? [{ text: `Pull All Available (${canPullAll})`, onPress: () => pullWithChoice(deck, deckSlots(deck)) }] : []),
      ...(held > 0 ? [{ text: 'Return All To Collection', onPress: () => returnCopies(deck, null, null, 'Return every card in this deck to your collection?', 'They go back to the binders they came from, or wherever you choose.', () => {}) }] : []),
      { text: pullMode === 'any' ? 'Pull Exact Printings Only' : 'Pull Any Printing', onPress: () => setDeckPullMode(deck.id, pullMode === 'any' ? 'exact' : 'any') },
      // Missing Cards and Missing Alternate Printings count every deck unless it's left out.
      { text: deck.notInMissing ? 'Include In Missing Cards' : 'Leave Out Of Missing Cards', onPress: () => setDeckInMissing(deck.id, !!deck.notInMissing) },
      { text: 'Export', onPress: () => exportMenu(sharedItem('deck', deck)) },
      { text: 'View History', onPress: () => nav.push(`/history?deckId=${deck.id}`) },
      { text: 'Delete Deck', style: 'destructive', onPress: () => confirmDelete(deck) },
      CANCEL,
    ], NAMED);
  }

  const element = (
    <>
      <NamePrompt
        visible={!!renaming}
        title="Deck Name"
        placeholder="Deck name"
        confirmLabel="Save"
        initial={renaming?.name ?? ''}
        onSubmit={(name) => (renaming && st().renameDeck(renaming.id, name), setRenaming(null))}
        onClose={() => setRenaming(null)}
      />
      <DeckSetup
        visible={!!editing}
        mode="edit"
        initial={editing ? { name: editing.name, series: editing.series, colors: editing.colors } : undefined}
        onClose={() => setEditing(null)}
        onSubmit={(v) => {
          if (editing) st().setDeckSetup(editing.id, v.series, v.colors);
          setEditing(null);
        }}
      />
      <PullSheet
        items={pulling?.ask ?? null}
        onClose={() => setPulling(null)}
        onSubmit={(chosen) => {
          const p = pulling;
          setPulling(null);
          if (p) st().pullChoices(p.deckId, [...p.auto, ...chosen]);
        }}
      />
      <BinderPicker
        visible={!!picker}
        title={picker?.title ?? ''}
        onPick={(b) => {
          const p = picker;
          setPicker(null);
          p?.onPick(b);
        }}
        onClose={() => setPicker(null)}
      />
    </>
  );

  return { open, element, pullWithChoice, returnCopies, changeCount, askAboutExtra, editSet: setEditing };
}
