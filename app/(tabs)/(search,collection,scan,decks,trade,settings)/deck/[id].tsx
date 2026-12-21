/**
 * A deck: its cards and Action Points, how many real copies are in it, and what's missing. The
 * logic for real copies (pulling, stand-ins, returning) is in src/deck/copies.ts and the store.
 */
import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { nav } from '../../../../src/nav';
import React, { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { openCard } from '../../../../src/cardSequence';
import { showMenu } from '../../../../src/components/AppMenu';
import { useDeckSettings } from '../../../../src/components/ItemSettings';
import { ListControls, useFilteredRows } from '../../../../src/components/ListFilter';
import { ChangePrintingSheet } from '../../../../src/components/ChangePrintingSheet';
import { DeckStats } from '../../../../src/components/DeckStats';
import { MarkOwnedSheet } from '../../../../src/components/MarkOwnedSheet';
import { TriggerChips } from '../../../../src/components/TriggerCounter';
import { BarList, Button, CardRow, CardRowGroup, cardRows, ColorDots, HistoryButton, Input, SettingsButton, Stepper, styles, useCardColumns } from '../../../../src/components/ui';
import { isActionPoint, seriesList } from '../../../../src/deck/catalog';
import { DeckSummary, deckSlots, deckSummary, leftoverSlots, PrintingChoice, slotStatus, switchPlan } from '../../../../src/deck/copies';
import { ACTION_POINTS_PER_DECK, DECK_SIZE } from '../../../../src/deck/rules';
import { analyzeDeck } from '../../../../src/deck/validate';
import { exportMenu, sharedItem } from '../../../../src/share/transfer';
import type { RowAccess } from '../../../../src/filters';
import { compareCards } from '../../../../src/scan/parse';
import { listName, printingName } from '../../../../src/scan/printings';
import { sumCounts } from '../../../../src/store/collection';
import { useStore } from '../../../../src/store/useStore';
import { plural } from '../../../../src/textFormat';
import { colors, formatPrice } from '../../../../src/theme';
import type { Card } from '../../../../src/types';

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

/** A deck's counts plus its leftover slots (count 0) of the same kind: Action Points or cards. */
const withLeftovers = (counts: Record<string, number> | undefined, leftovers: string[], cardCache: Record<string, Card>, ap: boolean) => {
  const out = { ...counts };
  for (const id of leftovers) if (cardCache[id] && isActionPoint(cardCache[id]) === ap) out[id] = 0;
  return out;
};

/** One deck's screen (see the top of the file). */
export default function DeckDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { decks, cardCache, collection, setDeckNotes } = useStore();
  const { pullToDeck, markOwnedInDeck, swapInExact } = useStore();
  /** The deck card whose Mark As Owned sheet is open. */
  const [marking, setMarking] = useState<string | null>(null);
  /** The card whose Change Printing sheet is open. */
  const [changing, setChanging] = useState<string | null>(null);
  /** The Deck Stats sheet is open. */
  const [showStats, setShowStats] = useState(false);
  const deck = decks.find((d) => d.id === id);
  /** The deck's settings (the gear), and the copy moving shared with them. */
  const settings = useDeckSettings({ onDeleted: () => router.back() });
  const columns = useCardColumns();
  const seriesName = deck?.series ? seriesList(cardCache).find((x) => x.code === deck.series)?.name ?? deck.series : undefined;

  const report = useMemo(() => (deck ? analyzeDeck(deck, cardCache) : null), [deck, cardCache]);
  // Printings removed from the deck whose copies were kept in it show too (count 0), so they can be returned.
  const leftovers = useMemo(() => (deck ? leftoverSlots(deck) : []), [deck]);
  const allRows = useMemo(() => toRows(withLeftovers(deck?.cards, leftovers, cardCache, false), cardCache), [deck?.cards, leftovers, cardCache]);
  const apRows = useMemo(() => toRows(withLeftovers(deck?.actionPoints, leftovers, cardCache, true), cardCache), [deck?.actionPoints, leftovers, cardCache]);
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
  const pullMode = deck.pullMode ?? 'any';

  /** Pull any printing (others stand in until you get yours), or the deck's exact printings only. */
  function choosePullMode() {
    const set = (mode: 'any' | 'exact') => useStore.getState().setDeckPullMode(deck!.id, mode);
    showMenu('Pulling', 'Any Printing: other printings stand in until you get the deck\'s own. Exact Printings Only: only the printing in the deck.', [
      { text: `Any Printing${pullMode === 'any' ? ' ✓' : ''}`, onPress: () => set('any') },
      { text: `Exact Printings Only${pullMode === 'exact' ? ' ✓' : ''}`, onPress: () => set('exact') },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  /**
   * Switch Printings: every card to its cheapest, regular or most expensive printing, after a
   * confirmation that says how many copies change and, by price, which cards have printings
   * without a price (the pick is among the priced ones; none priced: the regular printing).
   */
  function switchPrintings() {
    const confirm = (choice: PrintingChoice, label: string) => {
      const plan = switchPlan(deck!, cardCache, choice);
      const names = plan.noPrice.map((c) => listName(c.name));
      const which = choice === 'expensive' ? 'most expensive' : 'cheapest';
      const warning = names.length
        ? `\n\n⚠ ${andList(names)} ${names.length === 1 ? 'has' : 'have'} printings with missing price data. The ${which} printing with known pricing was selected. If no prices were available, the regular printing was selected.`
        : '';
      if (!plan.moved) return showMenu(`Already ${label}`, `Every card in "${deck!.name}" already uses ${label.toLowerCase()}.${warning}`);
      showMenu(
        `Switch To ${label}?`,
        `${plural(plan.moved, 'card')} in "${deck!.name}" change printing. Copies already in the deck stay in it: as the printing asked for when they match, or as stand-ins. You can undo this from History.${warning}`,
        [
          { text: `Switch To ${label}`, onPress: () => useStore.getState().switchPrintings(deck!.id, choice) },
          { text: 'Cancel', style: 'cancel' },
        ]
      );
    };
    showMenu('Switch Printings', 'Change every card in the deck, and its Action Points, to one printing. Prices are TCGplayer Market Prices.', [
      { text: 'Cheapest Printings', onPress: () => confirm('cheapest', 'Cheapest Printings') },
      { text: 'Regular Printings', onPress: () => confirm('regular', 'Regular Printings') },
      { text: 'Most Expensive Printings', onPress: () => confirm('expensive', 'Most Expensive Printings') },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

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
        { text: 'Pull Stand-Ins', onPress: () => settings.pullWithChoice(deck!, [slotId]) },
        { text: 'Cancel', style: 'cancel' },
      ]);
    }
    settings.pullWithChoice(deck!, [slotId]);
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
    // More copies in the deck than it wants (its count went down, or the printing was removed).
    const extra = st ? Math.max(0, st.inDeck - st.needed) : 0;
    const status = st
      ? !st.needed
        ? `Removed from the deck, but ${plural(extra, 'copy is', 'copies are')} still in it`
        : complete && !extra
          ? `✓ ${st.needed} of ${st.needed} in deck`
          : `${Math.min(st.inDeck, st.needed)} of ${st.needed} in deck${st.standIns ? ` (${plural(st.standIns, 'stand-in')})` : ''}${extra ? ` · ${extra} extra` : ''}`
      : '';
    const owned = st?.printings.filter((p) => p.inBinders + p.inDecks > 0) ?? [];
    const canPull = st ? Math.min(st.needed - st.inDeck, st.availableExact + st.availableOther) : 0;
    const stepper = (
      <Stepper
        value={needed}
        onChange={(v) => {
          // Refuses, and says why, past the deck's limits; fewer than are in the deck asks where the extra copies go.
          settings.changeCount(deck!.id, card.id, v - needed);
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
              <Text style={[styles.muted, { color: extra ? colors.warn : complete ? colors.good : st.inDeck ? colors.warn : colors.muted, fontWeight: '600' }]}>{status}</Text>
              <Text style={styles.muted}>Own: {owned.length ? owned.map((p) => `${printingName(p.card)} ×${p.inBinders + p.inDecks}`).join(' · ') : 'none'}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, rowGap: 4, marginTop: 2 }}>
                {canPull > 0 ? <Action label={`Pull ${canPull}`} onPress={() => pull(card.id)} /> : null}
                {st.standIns && st.availableExact ? <Action label={`Swap In 1 ${printingName(st.slot)}`} onPress={() => swapInExact(deck!.id, card.id)} /> : null}
                {st.inDeck < st.needed ? <Action label="Mark As Owned" onPress={() => setMarking(card.id)} /> : null}
                {st.needed > 0 && st.printings.length > 1 ? <Action label="Change Printing" onPress={() => setChanging(card.id)} /> : null}
                {extra > 0 ? <Action label={`Return ${extra} Extra`} onPress={() => settings.askAboutExtra(deck!.id, card.id)} /> : null}
                {st.inDeck > 0 && st.needed > 0 ? <Action label="Return To Collection" onPress={() => settings.returnCopies(deck!, card.id, st.inDeck, `Return ${name} to your collection?`, `${st.inDeck} in this deck.`)} /> : null}
              </View>
            </View>
          ) : null
        }
        right={stepper}
      />
    );
  }


  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          title: deck.name,
          headerRight: () => (
            <>
              <HistoryButton onPress={() => nav.push(`/history?deckId=${deck.id}`)} />
              <SettingsButton onPress={() => settings.open(deck)} label="Deck settings" />
            </>
          ),
        }}
      />
      {settings.element}
      <DeckStats deck={showStats ? deck : null} onClose={() => setShowStats(false)} />
      <BarList
        data={cardRows(rows, columns)}
        keyExtractor={(row) => row.map((r) => r.card.id).join('|')}
        header={
          <View style={{ padding: 12, paddingBottom: 2, gap: 10 }}>
            {/* Set and colors: tap to change them. */}
            <Pressable
              onPress={() => settings.editSet(deck)}
              accessibilityRole="button"
              accessibilityHint="Changes the deck's set and colors"
              style={[styles.box, { padding: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }]}
            >
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={styles.name}>{seriesName ?? 'No Set Chosen'}</Text>
                {deck.colors?.length ? (
                  <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                    <ColorDots names={deck.colors} size={12} />
                    <Text style={styles.muted}>{deck.colors.join(', ')}</Text>
                  </View>
                ) : (
                  <Text style={styles.muted}>Tap to choose a set and colors.</Text>
                )}
              </View>
              {report.series.length ? <Tag text={report.series.join(', ')} /> : null}
              <Ionicons name="chevron-forward" size={18} color={colors.muted} />
            </Pressable>
            {deck.notInMissing ? (
              <Pressable onPress={() => useStore.getState().setDeckInMissing(deck.id, true)} accessibilityRole="button" accessibilityHint="Counts this deck in Missing Cards again">
                <Text style={styles.muted}>
                  Left out of Missing Cards. <Text style={{ color: colors.accent }}>Include It</Text>
                </Text>
              </Pressable>
            ) : null}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <StatTile label="Cards" value={`${report.total}/${DECK_SIZE}`} color={report.total === DECK_SIZE ? colors.good : report.total > DECK_SIZE ? colors.bad : colors.text} />
              <StatTile label="Market Value" value={formatPrice(report.value)} />
            </View>
            <TriggerChips cards={deck.cards} />
            {report.problems.map((p) => (
              <Text key={p.text} style={{ color: p.mustFix ? colors.bad : colors.warn, fontWeight: p.mustFix ? '700' : undefined }}>
                ⚠ {p.text}
              </Text>
            ))}
            {summary.needed > 0 ? (
              <View style={[styles.box, { padding: 12, gap: 10 }]}>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 }}>
                  <Text style={[styles.text, { fontWeight: '700' }]}>Your Copies</Text>
                  <Text style={{ color: isFull(summary) ? colors.good : colors.muted }}>{inDeckText(summary)}</Text>
                </View>
                <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.surface2, overflow: 'hidden' }}>
                  <View style={{ height: 6, width: `${Math.min(100, (summary.inDeck / summary.needed) * 100)}%`, backgroundColor: isFull(summary) ? colors.good : colors.accent }} />
                </View>
                {summary.toCollect || summary.notOwned ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {summary.toCollect ? <Tag text={`${plural(summary.toCollect, 'printing')} to collect`} /> : null}
                    {summary.notOwned ? <Tag text={`${summary.notOwned} not owned`} /> : null}
                  </View>
                ) : null}
                {canPullAll ? <Button title={`Pull All Available (${canPullAll})`} kind="ghost" onPress={() => settings.pullWithChoice(deck, deckSlots(deck))} /> : null}
                <Pressable
                  onPress={choosePullMode}
                  accessibilityRole="button"
                  accessibilityLabel={`Pulling: ${pullMode === 'any' ? 'Any Printing' : 'Exact Printings Only'}`}
                  accessibilityHint="Changes which printings are pulled into this deck"
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 8, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10 }}
                >
                  <Text style={[styles.muted, { flex: 1 }]}>Pulling</Text>
                  <Text style={[styles.text, { flexShrink: 1, textAlign: 'right' }]}>{pullMode === 'any' ? 'Any Printing' : 'Exact Printings Only'}</Text>
                  <Ionicons name="chevron-forward" size={18} color={colors.muted} />
                </Pressable>
              </View>
            ) : null}
            {/* Wraps to a second line when the three don't fit (a small phone, larger text). */}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Button title="+ Add Cards" onPress={() => nav.push(`/deck/add?deckId=${deck.id}`)} style={{ flexGrow: 1, flexShrink: 0 }} />
              <Button title="Stats" kind="ghost" onPress={() => setShowStats(true)} style={{ flexGrow: 1, flexShrink: 0 }} />
              <Button title="Share" kind="ghost" onPress={() => exportMenu(sharedItem('deck', deck))} style={{ flexGrow: 1, flexShrink: 0 }} />
            </View>
            {report.total + apTotal > 0 ? <Button title="Switch Printings" kind="ghost" onPress={switchPrintings} /> : null}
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
            <Button title="＋  Add Action Points" kind="ghost" onPress={() => nav.push(`/deck/ap?deckId=${deck.id}`)} />
            <Text style={[styles.muted, { marginBottom: 6, marginTop: 8 }]}>Notes</Text>
            <Input value={deck.notes ?? ''} onChangeText={(t) => setDeckNotes(deck.id, t)} multiline style={{ minHeight: 80, textAlignVertical: 'top' }} placeholder="Strategy, sideboard ideas…" />
          </View>
        }
      />
      <ChangePrintingSheet deck={deck} cardId={changing} onClose={() => setChanging(null)} />
      <MarkOwnedSheet
        status={marking ? slotStatus(deck, marking, cardCache, collection) : null}
        onChooseOther={
          marking && cardCache[marking] && isActionPoint(cardCache[marking])
            ? () => {
                const slot = marking;
                setMarking(null);
                nav.push(`/deck/ap?deckId=${deck.id}&standInFor=${slot}`);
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
    </View>
  );
}

/** "A", "A and B", "A, B, and C". */
const andList = (items: string[]) => (items.length < 3 ? items.join(' and ') : `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`);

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

/** A number with a small label over it, at the top of a deck. */
function StatTile({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <View style={[styles.box, { flex: 1, padding: 12, gap: 2 }]}>
      <Text style={[styles.muted, { fontSize: 13 }]}>{label}</Text>
      <Text style={{ color: color ?? colors.text, fontSize: 22, fontWeight: '800' }}>{value}</Text>
    </View>
  );
}

/** A small read-only pill: a set code, "47 printings to collect". */
function Tag({ text }: { text: string }) {
  return (
    <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 14, backgroundColor: colors.surface2 }}>
      <Text style={{ color: colors.text, fontSize: 13, fontWeight: '600' }}>{text}</Text>
    </View>
  );
}
