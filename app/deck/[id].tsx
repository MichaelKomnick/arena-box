/**
 * A deck: its cards and Action Points, how many real copies are in it, and what's missing. The
 * logic for real copies (pulling, stand-ins, returning) is in src/deck/copies.ts and the store.
 */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, Share, Text, View } from 'react-native';
import { openCard } from '../../src/cardSequence';
import { showMenu } from '../../src/components/AppMenu';
import { BinderPicker } from '../../src/components/BinderPicker';
import { DeckSetup } from '../../src/components/DeckSetup';
import { ListControls, useFilteredRows } from '../../src/components/ListFilter';
import { MarkOwnedSheet } from '../../src/components/MarkOwnedSheet';
import { NamePrompt } from '../../src/components/NamePrompt';
import { PullItem, PullSheet } from '../../src/components/PullSheet';
import { TriggerCounter } from '../../src/components/TriggerCounter';
import { BarList, Button, CardRow, CardRowGroup, cardRows, ColorDots, Input, SettingsButton, Stepper, styles, useCardColumns } from '../../src/components/ui';
import { addCardToDeck } from '../../src/deck/addCard';
import { isActionPoint, seriesList } from '../../src/deck/catalog';
import { DeckSummary, deckSlots, deckSummary, defaultPull, PullChoice, returnPlan, slotStatus } from '../../src/deck/copies';
import { ACTION_POINTS_PER_DECK, DECK_SIZE } from '../../src/deck/rules';
import { analyzeDeck, deckToText } from '../../src/deck/validate';
import type { RowAccess } from '../../src/filters';
import { compareCards } from '../../src/scan/parse';
import { listName, printingName } from '../../src/scan/printings';
import { sumCounts } from '../../src/store/collection';
import { DEFAULT_BINDER_ID, useStore } from '../../src/store/useStore';
import { plural } from '../../src/textFormat';
import { colors, marketValueText } from '../../src/theme';
import type { Card } from '../../src/types';

/** A card in the deck and how many it wants. */
type Row = { card: Card; n: number };
/** How the filters read a row. */
const ACCESS: RowAccess<Row> = { card: (r) => r.card };

/** A deck's counts as rows, by name (cards not in the catalog yet are left out). */
const toRows = (counts: Record<string, number> | undefined, cardCache: Record<string, Card>): Row[] =>
  Object.entries(counts ?? {})
    .map(([id, n]) => ({ card: cardCache[id], n }))
    .filter((r) => r.card)
    .sort((a, b) => compareCards(a.card, b.card));

/** One deck's screen (see the top of the file). */
export default function DeckDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { decks, cardCache, collection, binders, renameDeck, deleteDeck, setDeckNotes, setDeckSetup } = useStore();
  const { pullToDeck, returnFromDeck, markOwnedInDeck, swapInExact, setDeckPullMode, pullChoices } = useStore();
  /** Binder picker for "Choose Another Binder" (returning cards) and moving a deleted deck's cards. */
  const [picker, setPicker] = useState<{ title: string; onPick: (binderId: string) => void } | null>(null);
  /** The deck card whose Mark As Owned sheet is open. */
  const [marking, setMarking] = useState<string | null>(null);
  /** The pull sheet: cards that need a choice of printings, and picks with nothing to decide. */
  const [pulling, setPulling] = useState<{ ask: PullItem[]; auto: PullChoice[] } | null>(null);
  const deck = decks.find((d) => d.id === id);
  const [editingSetup, setEditingSetup] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const columns = useCardColumns();
  const seriesName = deck?.series ? seriesList(cardCache).find((x) => x.code === deck.series)?.name ?? deck.series : undefined;

  const report = useMemo(() => (deck ? analyzeDeck(deck, cardCache) : null), [deck, cardCache]);
  const allRows = useMemo(() => toRows(deck?.cards, cardCache), [deck?.cards, cardCache]);
  const apRows = useMemo(() => toRows(deck?.actionPoints, cardCache), [deck?.actionPoints, cardCache]);
  const apTotal = sumCounts(deck?.actionPoints);

  // The deck's cards with its remembered filters and sort (name order by default).
  const rows = useFilteredRows('deck', allRows, ACCESS);

  if (!deck || !report) return <Text style={styles.empty}>Deck not found.</Text>;

  // A card's page swipes through the deck's cards (or its Action Points) in the order shown.
  const rowIds = rows.map((r) => r.card.id);
  const apIds = apRows.map((r) => r.card.id);

  const summary = deckSummary(deck, cardCache, collection);
  const apSummary = deckSummary(deck, cardCache, collection, 'ap');
  // Pull All covers the cards and the Action Points.
  const canPullAll = summary.canPull + apSummary.canPull;
  /** Real copies in the deck. */
  const held = sumCounts(deck.pulled);
  const pullMode = deck.pullMode ?? 'any';

  /**
   * Pull a card's missing copies. Pull setting "any printing": when more than enough copies are
   * spread over several printings, a sheet asks how many of each; otherwise it pulls straight
   * away (the deck's own printing first). "Exact printings only": only the deck's printing,
   * offering others as stand-ins when that's all there is.
   */
  function pull(slotId: string) {
    const st = slotStatus(deck!, slotId, cardCache, collection);
    if (!st) return;
    const name = listName(st.slot.name);
    if (pullMode === 'exact') {
      if (st.availableExact) return pullToDeck(deck!.id, slotId);
      return showMenu(`No ${printingName(st.slot)} to pull`, `You don't have a spare ${name} ${printingName(st.slot)}. Pull other printings as stand-ins until you get it?`, [
        { text: 'Pull Stand-Ins', onPress: () => pullWithChoice([slotId]) },
        { text: 'Cancel', style: 'cancel' },
      ]);
    }
    pullWithChoice([slotId]);
  }

  /**
   * Pull these cards with any printing (Pull All, or one card): cards with nothing to decide are
   * pulled as suggested; the rest go to the pull sheet. Everything is one history entry.
   */
  function pullWithChoice(slotIds: string[]) {
    const auto: PullChoice[] = [];
    const ask: PullItem[] = [];
    for (const id of slotIds) {
      const st = slotStatus(deck!, id, cardCache, collection);
      if (!st || st.inDeck >= st.needed) continue;
      const d = defaultPull(st);
      if (d.choice) ask.push({ status: st, picks: d.picks });
      else auto.push(...d.picks);
    }
    if (ask.length) setPulling({ ask, auto });
    else if (auto.length) pullChoices(deck!.id, auto);
  }

  /** Where copies would go by default, in words: "Main Binder ×3 · Unsorted ×1". */
  function homes(slotId: string | null, n: number | null) {
    const plan = returnPlan(deck!, slotId, n, new Set(binders.map((b) => b.id)), DEFAULT_BINDER_ID);
    return [...plan].map(([b, k]) => `${binders.find((x) => x.id === b)?.name ?? 'Unsorted'} ×${k}`).join(' · ');
  }

  /**
   * Take copies out of the deck (slotId null: every card): back to the binders they came from,
   * to another binder, or out of the collection (sold, lost). Stand-ins come out first.
   */
  function returnCopies(slotId: string | null, n: number | null, title: string, message: string, onDone?: () => void) {
    const where = homes(slotId, n);
    showMenu(title, where ? `${message}\n\nTo their binders: ${where}` : message, [
      { text: 'Return To Their Binders', onPress: () => (returnFromDeck(deck!.id, slotId, n), onDone?.()) },
      { text: 'Choose Another Binder', onPress: () => setPicker({ title: 'Return to…', onPick: (b) => (returnFromDeck(deck!.id, slotId, n, { binderId: b }), onDone?.()) }) },
      {
        text: 'Remove From Collection',
        style: 'destructive',
        onPress: () =>
          showMenu('Remove from your collection?', 'For cards you sold, traded or lost. You can undo this from History.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Remove From Collection', style: 'destructive', onPress: () => (returnFromDeck(deck!.id, slotId, n, { remove: true }), onDone?.()) },
          ]),
      },
      { text: onDone ? 'Cancel' : 'Keep In Deck', style: 'cancel' },
    ]);
  }

  function confirmDelete() {
    // Cards in the deck: the same three choices as deleting a binder, worded for a deck.
    if (held > 0) {
      const what = plural(held, 'card');
      const done = () => router.back();
      return showMenu(`Delete "${deck!.name}"?`, `It holds ${what}. What should happen to them?\n\nTo their binders: ${homes(null, null)}`, [
        { text: 'Return Cards To Their Binders', onPress: () => (deleteDeck(deck!.id), done()) },
        { text: 'Move Cards To Another Binder', onPress: () => setPicker({ title: `Move ${what} to…`, onPick: (b) => (deleteDeck(deck!.id, { moveTo: b }), done()) }) },
        {
          text: 'Delete Deck And Cards',
          style: 'destructive',
          onPress: () =>
            showMenu('Delete the cards too?', `${what} will be removed from your collection along with "${deck!.name}". You can undo this from History.`, [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Delete Deck And Cards', style: 'destructive', onPress: () => (deleteDeck(deck!.id, { deleteCards: true }), done()) },
            ]),
        },
        { text: 'Cancel', style: 'cancel' },
      ]);
    }
    showMenu('Delete deck?', `${deck!.name}\n\nYou can undo this from History.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => (deleteDeck(deck!.id), router.back()) },
    ]);
  }

  /**
   * A deck card or Action Point: how many the deck needs (stepper), how many are in it (and
   * stand-ins), what you own of each printing, and Pull / Swap In / Mark As Owned / Return To Collection.
   * Same in List and Grid.
   */
  function slotRow({ card, n: needed }: Row, ids: string[]) {
    const st = slotStatus(deck!, card.id, cardCache, collection);
    const name = listName(card.name);
    const complete = !!st && st.inDeck >= st.needed && !st.standIns;
    const status = st
      ? complete
        ? `✓ ${st.needed} of ${st.needed} in deck`
        : `${Math.min(st.inDeck, st.needed)} of ${st.needed} in deck${st.standIns ? ` (${plural(st.standIns, 'stand-in')})` : ''}`
      : '';
    const owned = st?.printings.filter((p) => p.inBinders + p.inDecks > 0) ?? [];
    const canPull = st ? Math.min(st.needed - st.inDeck, st.availableExact + st.availableOther) : 0;
    const stepper = (
      <Stepper
        value={needed}
        onChange={(v) => {
          addCardToDeck(deck!.id, card.id, v - needed); // refuses, and says why, past the deck's limits
          // Fewer needed than are in the deck: offer to put the extra copies back.
          if (st && v < st.inDeck) returnCopies(card.id, st.inDeck - v, `Return ${st.inDeck - v} ${name} to your collection?`, `The deck now needs ${v} but has ${st.inDeck} in it.`);
        }}
      />
    );
    return (
      <CardRow
        card={card}
        onPress={() => openCard(ids, ids.indexOf(card.id), deck!.id)}
        detail={
          st ? (
            <View style={{ gap: 2, marginTop: 2 }}>
              <Text style={[styles.muted, { color: complete ? colors.good : st.inDeck ? colors.warn : colors.muted, fontWeight: '600' }]}>{status}</Text>
              <Text style={styles.muted}>Own: {owned.length ? owned.map((p) => `${printingName(p.card)} ×${p.inBinders + p.inDecks}`).join(' · ') : 'none'}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, rowGap: 4, marginTop: 2 }}>
                {canPull > 0 ? <Action label={`Pull ${canPull}`} onPress={() => pull(card.id)} /> : null}
                {st.standIns && st.availableExact ? <Action label={`Swap In 1 ${printingName(st.slot)}`} onPress={() => swapInExact(deck!.id, card.id)} /> : null}
                {st.inDeck < st.needed ? <Action label="Mark As Owned" onPress={() => setMarking(card.id)} /> : null}
                {st.inDeck > 0 ? <Action label="Return To Collection" onPress={() => returnCopies(card.id, st.inDeck, `Return ${name} to your collection?`, `${st.inDeck} in this deck.`)} /> : null}
              </View>
            </View>
          ) : null
        }
        right={stepper}
      />
    );
  }

  /** Deck settings, behind the header's gear so they can't be changed by accident. */
  function openSettings() {
    showMenu('', undefined, [ // no title: the deck's name is in the header behind
      { text: 'Change Name', onPress: () => setRenaming(true) },
      { text: 'Change Set And Colors', onPress: () => setEditingSetup(true) },
      ...(canPullAll ? [{ text: `Pull All Available (${canPullAll})`, onPress: () => pullWithChoice(deckSlots(deck!)) }] : []),
      ...(held > 0
        ? [{ text: 'Return All To Collection', onPress: () => returnCopies(null, null, 'Return every card in this deck to your collection?', 'They go back to the binders they came from, or wherever you choose.', () => {}) }]
        : []),
      {
        text: pullMode === 'any' ? 'Pull Exact Printings Only' : 'Pull Any Printing',
        onPress: () => setDeckPullMode(deck!.id, pullMode === 'any' ? 'exact' : 'any'),
      },
      { text: 'View History', onPress: () => router.push(`/history?deckId=${deck!.id}`) },
      { text: 'Delete Deck', style: 'destructive', onPress: confirmDelete },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          title: deck.name,
          headerRight: () => <SettingsButton onPress={openSettings} label="Deck settings" />,
        }}
      />
      <NamePrompt
        visible={renaming}
        title="Deck Name"
        placeholder="Deck name"
        confirmLabel="Save"
        initial={deck.name}
        onSubmit={(name) => {
          renameDeck(deck.id, name);
          setRenaming(false);
        }}
        onClose={() => setRenaming(false)}
      />
      <BarList
        data={cardRows(rows, columns)}
        keyExtractor={(row) => row.map((r) => r.card.id).join('|')}
        header={
          <View style={{ padding: 12, paddingBottom: 2, gap: 10 }}>
            {/* Set and colors, shown only; change them in the deck's settings (gear, top right). */}
            <View style={[styles.box, { padding: 12, gap: 4 }]}>
              <View style={{ gap: 4 }}>
                <Text style={styles.name}>{seriesName ?? 'No set chosen'}</Text>
                {deck.colors?.length ? (
                  <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                    <ColorDots names={deck.colors} size={12} />
                    <Text style={styles.muted}>{deck.colors.join(', ')}</Text>
                  </View>
                ) : (
                  <Text style={styles.muted}>No set yet: tap the settings gear (⚙) at the top to choose a set and colors.</Text>
                )}
              </View>
            </View>
            <DeckSetup
              visible={editingSetup}
              mode="edit"
              initial={{ name: deck.name, series: deck.series, colors: deck.colors }}
              onClose={() => setEditingSetup(false)}
              onSubmit={(v) => {
                setDeckSetup(deck.id, v.series, v.colors);
                setEditingSetup(false);
              }}
            />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <Text style={[styles.h2, { color: report.total === DECK_SIZE ? colors.good : colors.text }]}>
                {report.total}/{DECK_SIZE} cards
              </Text>
              <Text style={[styles.text, { flex: 1, color: colors.good }]}>{marketValueText(report.value)}</Text>
            </View>
            <TriggerCounter cards={deck.cards} />
            {report.series.length ? <Text style={styles.muted}>Series: {report.series.join(', ')}</Text> : null}
            {report.problems.map((p) => (
              <Text key={p.text} style={{ color: p.mustFix ? colors.bad : colors.warn, fontWeight: p.mustFix ? '700' : undefined }}>
                ⚠ {p.text}
              </Text>
            ))}
            {summary.needed > 0 ? (
              <View style={{ gap: 2 }}>
                <Text style={{ color: isFull(summary) ? colors.good : colors.text, fontWeight: '600' }}>
                  {inDeckText(summary)}
                  {summary.toCollect ? ` · ${plural(summary.toCollect, 'printing')} still to collect` : ''}
                  {summary.notOwned ? ` · ${summary.notOwned} not owned` : ''}
                </Text>
                {canPullAll ? <Button title={`Pull All Available (${canPullAll})`} kind="ghost" onPress={() => pullWithChoice(deckSlots(deck))} style={{ marginTop: 6 }} /> : null}
                <Text style={styles.muted}>Pulling: {pullMode === 'any' ? 'any printing (others stand in until you get yours)' : 'exact printings only'}. Change it in the deck's settings (⚙).</Text>
              </View>
            ) : null}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button title="+ Add Cards" onPress={() => router.push(`/deck/add?deckId=${deck.id}`)} style={{ flex: 1 }} />
              <Button title="Share" kind="ghost" onPress={() => Share.share({ message: deckToText(deck, cardCache) })} />
            </View>
          </View>
        }
        bar={
          <>
            <Text style={[styles.muted, { flex: 1, marginLeft: 4 }]}>
              {rows.length === allRows.length ? plural(allRows.length, 'different card') : `${rows.length} of ${plural(allRows.length, 'different card')}`}
            </Text>
            <ListControls list="deck" rows={allRows} access={ACCESS} hide={['sets', 'recent']} />
          </>
        }
        renderItem={({ item: row }) => (
          <CardRowGroup columns={columns}
            items={row}
            render={(item) => slotRow(item, rowIds)}
          />
        )}
        empty={<Text style={styles.empty}>Tap Add Cards to search and add cards to this deck.</Text>}
        footer={
          <View style={{ padding: 12, gap: 8 }}>
            {/* Action Points: 3 per deck, set aside, not part of the 50 cards. */}
            <Text style={styles.h2}>
              Action Points ({apTotal}/{ACTION_POINTS_PER_DECK})
            </Text>
            {apSummary.needed ? (
              <Text style={[styles.muted, { color: isFull(apSummary) ? colors.good : colors.muted }]}>
                {inDeckText(apSummary)}
              </Text>
            ) : null}
            <View style={{ marginHorizontal: -12 }}>
              {cardRows(apRows, columns).map((row) => (
                <CardRowGroup columns={columns}
                  key={row.map((r) => r.card.id).join('|')}
                  items={row}
                  render={(item) => slotRow(item, apIds)}
                />
              ))}
            </View>
            <Button title="＋  Add Action Points" kind="ghost" onPress={() => router.push(`/deck/ap?deckId=${deck.id}`)} />
            <Text style={[styles.muted, { marginBottom: 6, marginTop: 8 }]}>Notes</Text>
            <Input value={deck.notes ?? ''} onChangeText={(t) => setDeckNotes(deck.id, t)} multiline style={{ minHeight: 80, textAlignVertical: 'top' }} placeholder="Strategy, sideboard ideas…" />
          </View>
        }
      />
      <PullSheet
        items={pulling?.ask ?? null}
        onClose={() => setPulling(null)}
        onSubmit={(chosen) => {
          const p = pulling;
          setPulling(null);
          if (p) pullChoices(deck.id, [...p.auto, ...chosen]);
        }}
      />
      <MarkOwnedSheet
        status={marking ? slotStatus(deck, marking, cardCache, collection) : null}
        onChooseOther={
          marking && cardCache[marking] && isActionPoint(cardCache[marking])
            ? () => {
                const slot = marking;
                setMarking(null);
                router.push(`/deck/ap?deckId=${deck.id}&standInFor=${slot}`);
              }
            : undefined
        }
        onClose={() => setMarking(null)}
        onSubmit={(counts) => {
          const slot = marking!;
          setMarking(null);
          markOwnedInDeck(deck.id, slot, counts);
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
    </View>
  );
}

/** "38 of 50 in deck · 2 stand-ins" */
const inDeckText = (sum: DeckSummary) => `${sum.inDeck} of ${sum.needed} in deck${sum.standIns ? ` · ${plural(sum.standIns, 'stand-in')}` : ''}`;
/** Every slot filled with its own printing. */
const isFull = (sum: DeckSummary) => sum.inDeck >= sum.needed && !sum.standIns;

/** A small text action under a deck card (Pull 2, Swap In, Mark As Owned, Return To Collection). */
function Action({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={8} accessibilityRole="button">
      <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 13 }}>{label}</Text>
    </Pressable>
  );
}
