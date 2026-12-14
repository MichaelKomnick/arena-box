import { Stack, useLocalSearchParams } from 'expo-router';
import { nav } from '../../../../src/nav';
import { useDeckSettings } from '../../../../src/components/ItemSettings';
import React, { useMemo, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { cardSequence } from '../../../../src/cardSequence';
import { DETAIL_LABELS, detailText } from '../../../../src/catalog/sync';
import { BinderPicker, PickerSheet } from '../../../../src/components/BinderPicker';
import { CardPager } from '../../../../src/components/CardPager';
import { DeckSetup } from '../../../../src/components/DeckSetup';
import { Button, CardImage, Stepper, styles } from '../../../../src/components/ui';
import { addCardToDeck } from '../../../../src/deck/addCard';
import { deckMisfit, isActionPoint, printingsOf } from '../../../../src/deck/catalog';
import { deckCount, deckIdOf, isDeckLocation } from '../../../../src/deck/copies';
import { ACTION_POINTS_PER_DECK, MAX_COPIES } from '../../../../src/deck/rules';
import { printingLabel, printingName } from '../../../../src/scan/printings';
import { inScreenOrder } from '../../../../src/store/arrange';
import { copies, ownedCount, sumCounts } from '../../../../src/store/collection';
import { useStore } from '../../../../src/store/useStore';
import { tidyText } from '../../../../src/textFormat';
import { colors, formatPrice, themed } from '../../../../src/theme';
import { timeAgo } from '../../../../src/time';
import type { Card, Deck } from '../../../../src/types';

/**
 * A card's page. Opened from a list (see openCard), it swipes to the previous card (left) and the
 * next (right) in that list's order; the header shows the card on screen.
 */
export default function CardScreen() {
  const { id, seq, i, deckId } = useLocalSearchParams<{ id: string; seq?: string; i?: string; deckId?: string }>();
  const ids = cardSequence(seq);
  const start = Number(i ?? 0);
  const inList = !!ids && ids[start] === id;
  const [index, setIndex] = useState(start);
  const cardCache = useStore((s) => s.cardCache);
  const shownId = inList ? ids![index] ?? id : id;
  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: cardCache[shownId]?.name ?? 'Card' }} />
      {inList ? (
        <CardPager items={ids!} initialIndex={start} keyOf={(x) => x} cardOf={(x) => cardCache[x]} onIndexChange={setIndex} renderPage={(cardId) => <CardDetail id={cardId} deckId={deckId} />} />
      ) : (
        <CardDetail id={id} deckId={deckId} />
      )}
    </View>
  );
}

/**
 * One card's page. A card with several printings (regular, alt arts, promos) shows them all in a
 * strip; tapping one switches the page to it, with its own price and collection counts. Opened
 * on an alt art, that printing is selected, as if you'd opened the regular one and tapped it.
 */
function CardDetail({ id, deckId }: { id: string; deckId?: string }) {
  const { width, height } = useWindowDimensions();
  const { cardCache, collection, binders, setBinderQty, moveCards, addToCollection, decks, lists, folders, addToList, createDeck, createList } = useStore();
  const [selectedId, setSelectedId] = useState(id);
  // Every printing of this card: same number and name, regular first.
  const printings = useMemo(() => printingsOf(cardCache, id), [cardCache, id]);
  const card = cardCache[selectedId] ?? cardCache[id];
  // Opened from a deck (Add Cards, or the deck's list): − count + for that deck, per printing.
  const deck = deckId ? decks.find((d) => d.id === deckId) : undefined;
  const own = card ? collection[card.id] : undefined;
  const onLists = card ? lists.filter((l) => l.cards[card.id]) : [];
  // Which sheet is open: a deck or list to add to, the New Deck form, or a binder (to add a copy
  // to, or to move every copy out of one into another).
  const [pickingDeck, setPickingDeck] = useState(false);
  const [makingDeck, setMakingDeck] = useState(false);
  const [pickingList, setPickingList] = useState(false);
  const [picker, setPicker] = useState<{ mode: 'add' } | { mode: 'move'; from: string } | null>(null);
  /** Lowering a deck's count asks where the extra copies go (see changeCount). */
  const deckSettings = useDeckSettings();

  if (!card)
    return (
      <View style={styles.screen}>
        <Text style={styles.empty}>Card not found. It may still be downloading; check Settings → Card Data.</Text>
      </View>
    );

  const binderName = (bid: string) => binders.find((b) => b.id === bid)?.name ?? 'Binder';
  // Binders holding this card, in the same order as the binder list.
  const held = binders.filter((b) => own?.binders[b.id]).map((b) => ({ binder: b, q: own!.binders[b.id] }));

  /** A binder was picked in the binder sheet. */
  function onPick(binderId: string) {
    if (!picker) return;
    if (picker.mode === 'add') addToCollection(card.id, 1, binderId);
    else moveCards([card.id], binderId, picker.from);
    setPicker(null);
  }

  const inDecks = decks.filter((d) => deckCount(d, card.id));

  const attrs = Object.entries(card.attributes ?? {}).filter(([k, v]) => v != null && v !== '' && k in DETAIL_LABELS);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: 16, paddingBottom: 48 }}>
      <View style={{ alignItems: 'center' }}>
        <CardImage card={card} width={Math.min(width - 64, height * 0.45, 340)} large />
      </View>
      <Text style={[styles.h1, { marginTop: 16 }]}>{card.name}</Text>
      <Text style={styles.muted}>
        {card.number} · {card.rarity ?? '—'} {card.series ? `· ${card.series}` : ''}
      </Text>
      <Text style={styles.muted}>{card.setName}</Text>
      <Text style={[styles.muted, { color: colors.warn, fontWeight: '700' }]}>Printing: {printingLabel(card)}</Text>
      {/* TCGplayer Market Price: an estimate from recent TCGplayer sales, not a guaranteed price. */}
      <Text style={[styles.muted, { marginTop: 8 }]}>TCGplayer Market Price</Text>
      <Text style={[styles.h2, { color: colors.good }]}>{formatPrice(card.marketPrice)}</Text>
      <Text style={styles.muted}>
        TCGplayer's estimate from recent sales on its site; cards can sell for more or less.
        {card.priceAt ? ` Updated ${timeAgo(card.priceAt)}.` : ''}
      </Text>

      {deck ? <DeckCopies deck={deck} printings={printings} onChange={(cardId, delta) => deckSettings.changeCount(deck.id, cardId, delta)} /> : null}
      {printings.length > 1 ? (
        <View style={{ marginTop: 16, gap: 8 }}>
          <Text style={styles.h2}>Printings</Text>
          <Text style={styles.muted}>Tap a picture to view that printing.</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
            {printings.map((p) => {
              const on = p.id === card.id;
              const n = ownedCount(collection, p.id);
              return (
                <Pressable
                  key={p.id}
                  onPress={() => setSelectedId(p.id)}
                  style={[ps.tile, on && { borderColor: colors.accent }]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`View ${printingLabel(p)}`}
                >
                  <CardImage card={p} width={96} />
                  <Text style={ps.label}>{printingLabel(p)}</Text>
                  <Text style={[styles.muted, { fontSize: 12, color: n ? colors.good : colors.muted }]}>own {n}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}
      <View style={[styles.box, { marginTop: 16 }]}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <Text style={styles.h2}>In Your Collection</Text>
          {own ? <Text style={styles.muted}>{copies(own)} total</Text> : null}
        </View>
        {held.length === 0 ? <Text style={styles.muted}>You don't have this card yet.</Text> : null}
        {held.map(({ binder, q }) => (
          <View key={binder.id} style={{ gap: 8, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.border }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={[styles.name, { flex: 1 }]}>
                📁 {binder.name}
              </Text>
              {binders.length > 1 ? (
                <Pressable onPress={() => setPicker({ mode: 'move', from: binder.id })} hitSlop={8}>
                  <Text style={{ color: colors.accent, fontWeight: '700' }}>Move</Text>
                </Pressable>
              ) : null}
            </View>
            <Stepper label="Copies" value={q.qty} onChange={(n) => setBinderQty(card.id, binder.id, n)} />
          </View>
        ))}
        {/* Copies in decks: managed from the deck (Return, Pull…), listed here so the total adds up. */}
        {Object.entries(own?.binders ?? {})
          .filter(([loc]) => isDeckLocation(loc))
          .map(([loc, q]) => {
            const d = decks.find((x) => x.id === deckIdOf(loc));
            return (
              <View key={loc} style={styles.boxRow}>
                <Text style={[styles.name, { flex: 1 }]}>
                  "{d?.name ?? 'Deleted'}" deck ×{copies(q)}
                </Text>
                {d ? (
                  <Pressable onPress={() => nav.push(`/deck/${d.id}`)} hitSlop={8}>
                    <Text style={{ color: colors.accent, fontWeight: '700' }}>Open Deck</Text>
                  </Pressable>
                ) : null}
              </View>
            );
          })}
        <Button title={held.length ? 'Add To Another Binder' : 'Add To a Binder'} kind="ghost" onPress={() => setPicker({ mode: 'add' })} />
      </View>
      {deckSettings.element}
      <BinderPicker
        visible={!!picker}
        title={picker?.mode === 'move' ? `Move from ${binderName(picker.from)} to…` : 'Add 1 copy to…'}
        excludeId={picker?.mode === 'move' ? picker.from : undefined}
        onPick={onPick}
        onClose={() => setPicker(null)}
      />

      {/* Decks and lists with this printing, each with − count +, like the binders above; Add To…
          opens the same sheet as the binders' (pick one, or make a new one). */}
      <View style={[styles.box, { marginTop: 16 }]}>
        <Text style={styles.h2}>In Your Decks</Text>
        {inDecks.length === 0 ? <Text style={styles.muted}>Not in any of your decks.</Text> : null}
        {inDecks.map((d) => (
          <View key={d.id} style={styles.boxRow}>
            <Pressable onPress={() => nav.push(`/deck/${d.id}`)} style={{ flex: 1 }} hitSlop={6}>
              <Text style={styles.name}>{d.name}</Text>
              <Text style={[styles.muted, { color: colors.accent }]}>Open Deck ›</Text>
            </Pressable>
            <Stepper value={deckCount(d, card.id)} onChange={(n) => deckSettings.changeCount(d.id, card.id, n - deckCount(d, card.id))} />
          </View>
        ))}
        <Button title={inDecks.length ? 'Add To Another Deck' : 'Add To a Deck'} kind="ghost" onPress={() => setPickingDeck(true)} />
      </View>
      <View style={[styles.box, { marginTop: 16 }]}>
        <Text style={styles.h2}>On Your Lists</Text>
        <Text style={styles.muted}>Lists don't count toward your collection.</Text>
        {onLists.map((l) => (
          <View key={l.id} style={styles.boxRow}>
            <Pressable onPress={() => nav.push(`/list/${l.id}`)} style={{ flex: 1 }} hitSlop={6}>
              <Text style={styles.name}>{l.name}</Text>
              <Text style={[styles.muted, { color: colors.accent }]}>Open List ›</Text>
            </Pressable>
            <Stepper value={l.cards[card.id]} onChange={(n) => addToList(l.id, card.id, n - l.cards[card.id])} />
          </View>
        ))}
        <Button title={onLists.length ? 'Add To Another List' : 'Add To a List'} kind="ghost" onPress={() => setPickingList(true)} />
      </View>
      <PickerSheet
        visible={pickingDeck}
        title="Add 1 copy to…"
        // Decks this card doesn't fit (other set or colors) are shown dimmed, with why.
        items={inScreenOrder(decks, folders, 'deck')
          .filter((d) => !deckCount(d, card.id))
          .map((d) => {
            const misfit = deckMisfit(card, d, cardCache);
            return { id: d.id, name: d.name, count: sumCounts(d.cards), disabled: !!misfit, detail: misfit };
          })}
        onPick={(deckId) => {
          setPickingDeck(false);
          // After the sheet has closed, so a "4 copies already" note can show.
          setTimeout(() => addCardToDeck(deckId, card.id, 1), 450);
        }}
        onClose={() => setPickingDeck(false)}
        newLabel="Deck"
        onNew={() => setMakingDeck(true)}
      />
      <DeckSetup
        visible={makingDeck}
        mode="create"
        onClose={() => setMakingDeck(false)}
        onSubmit={(v) => {
          const id = createDeck(v.name, v.series, v.colors);
          setMakingDeck(false);
          // After the form has closed, so a "doesn't fit" note can show.
          setTimeout(() => addCardToDeck(id, card.id, 1), 450);
        }}
      />
      <PickerSheet
        visible={pickingList}
        title="Add 1 copy to…"
        note="Lists don't count toward your collection."
        items={inScreenOrder(lists, folders, 'list').filter((l) => !l.cards[card.id]).map((l) => ({ id: l.id, name: l.name, count: sumCounts(l.cards) }))}
        onPick={(listId) => {
          setPickingList(false);
          addToList(listId, card.id, 1);
        }}
        onClose={() => setPickingList(false)}
        newLabel="List"
        newPlaceholder="e.g. Wishlist"
        onCreate={createList}
      />
      {card.tcgplayerUrl ? <Button title="View On TCGplayer" kind="ghost" onPress={() => Linking.openURL(card.tcgplayerUrl!)} style={{ marginTop: 8 }} /> : null}

      {attrs.length ? (
        <View style={{ marginTop: 20, gap: 6 }}>
          <Text style={styles.h2}>Details</Text>
          {attrs.map(([k, v]) => (
            <Text key={k} style={styles.text}>
              <Text style={styles.muted}>{DETAIL_LABELS[k] ?? k}: </Text>
              {tidyText(detailText(k, v))}
            </Text>
          ))}
        </View>
      ) : null}
    </ScrollView>
  );
}

/** Printing tiles in the card page's Printings strip. */
const ps = themed(() => StyleSheet.create({
  tile: { width: 112, alignItems: 'center', gap: 6, padding: 6, borderRadius: 10, borderWidth: 2, borderColor: 'transparent', backgroundColor: colors.surface },
  label: { color: colors.text, fontWeight: '700', fontSize: 12, textAlign: 'center' },
}));

/**
 * Opened from a deck: how many of each printing the deck wants, with − count + (like Add Cards'
 * rows). The limit (4 copies, or 3 Action Points) counts every printing.
 */
function DeckCopies({ deck, printings, onChange }: { deck: Deck; printings: Card[]; onChange: (cardId: string, delta: number) => void }) {
  const ap = printings.some(isActionPoint);
  const total = ap ? sumCounts(deck.actionPoints) : printings.reduce((a, p) => a + deckCount(deck, p.id), 0);
  const limit = ap ? ACTION_POINTS_PER_DECK : MAX_COPIES;
  return (
    <View style={[styles.box, { marginTop: 16 }]}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
        <Text style={[styles.h2, { flex: 1 }]}>In "{deck.name}"</Text>
        <Text style={[styles.muted, total >= limit && { color: colors.good }]}>
          {total} of {limit} {ap ? 'Action Points' : 'copies'}
        </Text>
      </View>
      {printings.map((p) => (
        <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Text style={[styles.text, { flex: 1 }]}>{printingName(p)}</Text>
          <Stepper value={deckCount(deck, p.id)} onChange={(v) => onChange(p.id, v - deckCount(deck, p.id))} />
        </View>
      ))}
    </View>
  );
}
