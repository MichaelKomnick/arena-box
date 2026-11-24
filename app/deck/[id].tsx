import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useMemo, useState } from 'react';
import {FlatList, Pressable, Share, StyleSheet, Text, View} from 'react-native';
import { DeckSetup } from '../../src/components/DeckSetup';
import { NamePrompt } from '../../src/components/NamePrompt';
import { COLOR_SWATCH, isActionPoint, seriesList } from '../../src/deck/catalog';
import { Button, CardRow, CardRowGroup, cardRows, SettingsButton, Input, listName, Stepper, styles, useCardLayout } from '../../src/components/ui';
import { ListControls, useFilteredRows } from '../../src/components/ListFilter';
import type { RowAccess } from '../../src/filters';
import type { Card } from '../../src/types';
import { analyzeDeck, DECK_SIZE, deckToText } from '../../src/deck/validate';
import { deckSlots, deckSummary, defaultPull, PullChoice, returnPlan, slotStatus } from '../../src/deck/copies';
import { PullItem, PullSheet } from '../../src/components/PullSheet';
import { BinderPicker } from '../../src/components/BinderPicker';
import { printingLabel } from '../../src/scan/printings';
import { compareCards } from '../../src/scan/parse';
import { ACTION_POINTS_PER_DECK, DEFAULT_BINDER_ID, recordAs, useStore } from '../../src/store/useStore';
import { MarkOwnedSheet } from '../../src/components/MarkOwnedSheet';
import { openCard } from '../../src/cardSequence';
import { addCardToDeck } from '../../src/deck/addCard';
import { TriggerCounter } from '../../src/components/TriggerCounter';
import { colors, formatPrice, marketValueText, themed } from '../../src/theme';
import { showMenu } from '../../src/components/AppMenu';

/** How the filters read a deck row. */
const ACCESS: RowAccess<{ card: Card; n: number }> = { card: (r) => r.card };

export default function DeckDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { decks, cardCache, collection, binders, addToDeck, renameDeck, deleteDeck, setDeckNotes, setDeckSetup, addActionPoint } = useStore();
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
  const layout = useCardLayout();
  const seriesName = deck?.series ? seriesList(cardCache).find((x) => x.code === deck.series)?.name ?? deck.series : undefined;

  const report = useMemo(() => (deck ? analyzeDeck(deck, cardCache, collection) : null), [deck, cardCache, collection]);
  const apRows = useMemo(
    () =>
      Object.entries(deck?.actionPoints ?? {})
        .map(([cid, n]) => ({ card: cardCache[cid], n }))
        .filter((r) => r.card)
        .sort((a, b) => compareCards(a.card, b.card)),
    [deck?.actionPoints, cardCache]
  );
  const apTotal = apRows.reduce((a, r) => a + r.n, 0);
  const allRows = useMemo(
    () =>
      deck
        ? Object.entries(deck.cards)
            .map(([cid, n]) => ({ card: cardCache[cid], n }))
            .filter((r) => r.card)
            .sort((a, b) => compareCards(a.card, b.card))
        : [],
    [deck, cardCache]
  );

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
  const held = summary.inDeck + summary.standIns + apSummary.inDeck + apSummary.standIns;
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
      if (d.choice) ask.push({ status: st, name: listName(st.slot.name), picks: d.picks });
      else auto.push(...d.picks);
    }
    if (ask.length) setPulling({ ask, auto });
    else if (auto.length) pullChoices(deck!.id, auto);
  }

  /** Copies you have in hand but never added: straight into the deck, how many of each printing (sheet). */
  function markOwned(slotId: string) {
    setMarking(slotId);
  }

  /**
   * Take copies out of the deck (slotId null: every card): back to the binders they came from,
   * to another binder, or out of the collection (sold, lost). Stand-ins come out first.
   */
  function returnCopies(slotId: string | null, n: number | null, title: string, message: string, onDone?: () => void) {
    // Where "Return To Their Binders" sends them: each copy's binder, or Unsorted if it's gone.
    const plan = returnPlan(deck!, slotId, n, new Set(binders.map((b) => b.id)), DEFAULT_BINDER_ID);
    const where = [...plan].map(([b, k]) => `${binders.find((x) => x.id === b)?.name ?? 'Unsorted'} ×${k}`).join(' · ');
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
      const copies = Object.values(deck!.pulled ?? {}).reduce((a, b) => a + b, 0);
      const what = `${copies} card${copies === 1 ? '' : 's'}`;
      const done = () => router.back();
      const plan = returnPlan(deck!, null, null, new Set(binders.map((b) => b.id)), DEFAULT_BINDER_ID);
      const where = [...plan].map(([b, k]) => `${binders.find((x) => x.id === b)?.name ?? 'Unsorted'} ×${k}`).join(' · ');
      return showMenu(`Delete "${deck!.name}"?`, `It holds ${what}. What should happen to them?\n\nTo their binders: ${where}`, [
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
  function slotRow(card: Card, needed: number, kind: 'card' | 'ap', ids: string[]) {
    const st = slotStatus(deck!, card.id, cardCache, collection);
    const name = listName(card.name);
    const complete = !!st && st.inDeck >= st.needed && !st.standIns;
    const status = st
      ? complete
        ? `✓ ${st.needed} of ${st.needed} in deck`
        : `${Math.min(st.inDeck, st.needed)} of ${st.needed} in deck${st.standIns ? ` (${st.standIns} stand-in${st.standIns === 1 ? '' : 's'})` : ''}`
      : '';
    const owned = st?.printings.filter((p) => p.inBinders + p.inDecks > 0) ?? [];
    const canPull = st ? Math.min(st.needed - st.inDeck, st.availableExact + st.availableOther) : 0;
    const stepper = (
      <Stepper
        value={needed}
        onChange={(v) => {
          if (kind === 'ap') addActionPoint(deck!.id, card.id, v - needed);
          else addCardToDeck(deck!.id, card.id, v - needed); // never past 4 of the card number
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
                {st.inDeck < st.needed ? <Action label="Mark As Owned" onPress={() => markOwned(card.id)} /> : null}
                {st.inDeck > 0 ? <Action label="Return To Collection" onPress={() => returnCopies(card.id, st.inDeck, `Return ${name} to your collection?`, `${st.inDeck} in this deck.`)} /> : null}
              </View>
            </View>
          ) : null
        }
        right={stepper}
      />
    );
  }

  /** Deck settings, behind the header's Edit button so they can't be changed by accident. */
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
      <FlatList
        data={cardRows(rows, layout)}
        keyExtractor={(row) => row.map((r) => r.card.id).join('|')}
        ListHeaderComponent={
          <View style={{ padding: 12, gap: 10 }}>
            {/* Set and colors, shown only; change them in the deck's settings (gear, top right). */}
            <View style={s.setup}>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={styles.name}>{seriesName ?? 'No set chosen'}</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                  {(deck.colors ?? []).map((c) => (
                    <View key={c} style={s.colorTag}>
                      <View style={[s.dot, { backgroundColor: COLOR_SWATCH[c] }]} />
                      <Text style={styles.muted}>{c}</Text>
                    </View>
                  ))}
                  {!deck.colors?.length ? <Text style={styles.muted}>No set yet: tap the settings gear (⚙) at the top to choose a set and colors.</Text> : null}
                </View>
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
              <ListControls list="deck" rows={allRows} access={ACCESS} hide={['sets', 'recent']} />
            </View>
            {rows.length !== allRows.length ? <Text style={styles.muted}>Showing {rows.length} of {allRows.length} different cards (filters on).</Text> : null}
            <TriggerCounter cards={deck.cards} />
            {report.series.length ? <Text style={styles.muted}>Series: {report.series.join(', ')}</Text> : null}
            {report.problems.map((p) => (
              <Text key={p} style={{ color: p.startsWith('Too many') ? colors.bad : colors.warn, fontWeight: p.startsWith('Too many') ? '700' : undefined }}>
                ⚠ {p}
              </Text>
            ))}
            {summary.needed > 0 ? (
              <View style={{ gap: 2 }}>
                <Text style={{ color: summary.inDeck >= summary.needed && !summary.standIns ? colors.good : colors.text, fontWeight: '600' }}>
                  {summary.inDeck} of {summary.needed} in deck
                  {summary.standIns ? ` · ${summary.standIns} stand-in${summary.standIns === 1 ? '' : 's'}` : ''}
                  {summary.toCollect ? ` · ${summary.toCollect} printing${summary.toCollect === 1 ? '' : 's'} still to collect` : ''}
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
        renderItem={({ item: row }) => (
          <CardRowGroup
            items={row}
            render={(item) => slotRow(item.card, item.n, 'card', rowIds)}
          />
        )}
        ListEmptyComponent={<Text style={styles.empty}>Tap “Add cards” to search and add cards to this deck.</Text>}
        ListFooterComponent={
          <View style={{ padding: 12, gap: 8 }}>
            {/* Action Points: 3 per deck, set aside, not part of the 50 cards. */}
            <Text style={styles.h2}>
              Action Points ({apTotal}/{ACTION_POINTS_PER_DECK})
            </Text>
            {apSummary.needed ? (
              <Text style={[styles.muted, { color: apSummary.inDeck >= apSummary.needed && !apSummary.standIns ? colors.good : colors.muted }]}>
                {apSummary.inDeck} of {apSummary.needed} in deck{apSummary.standIns ? ` · ${apSummary.standIns} stand-in${apSummary.standIns === 1 ? '' : 's'}` : ''}
              </Text>
            ) : null}
            <View style={{ marginHorizontal: -12 }}>
              {cardRows(apRows, layout).map((row) => (
                <CardRowGroup
                  key={row.map((r) => r.card.id).join('|')}
                  items={row}
                  render={({ card, n }) => slotRow(card, n, 'ap', apIds)}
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
        name={marking ? listName(cardCache[marking]?.name ?? '') : ''}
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
          // One history entry for the whole batch (the same merge key joins them).
          const key = `owned:${deck.id}:${slot}:${Date.now()}`;
          for (const [cardId, n] of Object.entries(counts)) if (n > 0) recordAs('deck', () => markOwnedInDeck(deck.id, slot, cardId, n), key);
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

const s = themed(() => StyleSheet.create({
  setup: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.surface, borderRadius: 12, padding: 12 },
  colorTag: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  dot: { width: 12, height: 12, borderRadius: 6 },
}));

/** A printing's short name for deck lines: "Regular", "SR★★", "Box Topper Foil". */
const printingName = (c: Card) => printingLabel(c).replace(/\*/g, '★');

/** A small text action under a deck card (Pull 2, Swap In, Mark As Owned, Return To Collection). */
function Action({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={8} accessibilityRole="button">
      <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 13 }}>{label}</Text>
    </Pressable>
  );
}
