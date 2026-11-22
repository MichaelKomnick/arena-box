import { Stack, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { DETAIL_LABELS, detailText } from '../../src/catalog/sync';
import { printingLabel } from '../../src/scan/printings';
import { BinderPicker } from '../../src/components/BinderPicker';
import { Button, CardImage, Stepper, styles } from '../../src/components/ui';
import { useStore } from '../../src/store/useStore';
import { cardSequence } from '../../src/cardSequence';
import { CardPager } from '../../src/components/CardPager';
import { colors, formatPrice } from '../../src/theme';
import { timeAgo } from '../../src/time';
import { tidyText } from '../../src/textFormat';

/**
 * A card's page. Opened from a list (see openCard), it swipes to the previous card (left) and the
 * next (right) in that list's order; the header shows the card on screen.
 */
export default function CardScreen() {
  const { id, seq, i } = useLocalSearchParams<{ id: string; seq?: string; i?: string }>();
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
        <CardPager items={ids!} initialIndex={start} keyOf={(x) => x} cardOf={(x) => cardCache[x]} onIndexChange={setIndex} renderPage={(cardId) => <CardDetail id={cardId} />} />
      ) : (
        <CardDetail id={id} />
      )}
    </View>
  );
}

function CardDetail({ id }: { id: string }) {
  const { width } = useWindowDimensions();
  const { cardCache, collection, binders, setBinderQty, moveCard, addToCollection, decks, addToDeck } = useStore();
  const card = cardCache[id];
  const own = collection[id];
  /** Binder picker: add a copy to a binder, or move all copies out of one. */
  const [picker, setPicker] = useState<{ mode: 'add' } | { mode: 'move'; from: string } | null>(null);

  if (!card)
    return (
      <View style={styles.screen}>
        <Text style={styles.empty}>Card not found. It may still be downloading; check Settings → Card Data.</Text>
      </View>
    );

  const binderName = (bid: string) => binders.find((b) => b.id === bid)?.name ?? 'Binder';
  // Binders holding this card, in the same order as the binder list.
  const held = binders.filter((b) => own?.binders[b.id]).map((b) => ({ binder: b, q: own!.binders[b.id] }));

  function onPick(binderId: string) {
    if (!picker) return;
    if (picker.mode === 'add') addToCollection(card.id, 1, false, binderId);
    else moveCard(card.id, picker.from, binderId);
    setPicker(null);
  }

  function pickDeck() {
    if (!decks.length) return Alert.alert('No decks yet', 'Create a deck in the Decks tab first.');
    Alert.alert(
      'Add to deck',
      card.name,
      [
        ...decks.slice(0, 6).map((d) => ({
          text: `${d.name} (${Object.values(d.cards).reduce((a, b) => a + b, 0)})`,
          onPress: () => addToDeck(d.id, card.id, 1),
        })),
        { text: 'Cancel', style: 'cancel' as const },
      ]
    );
  }

  const attrs = Object.entries(card.attributes ?? {}).filter(([k, v]) => v != null && v !== '' && k in DETAIL_LABELS);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: 16, paddingBottom: 48 }}>
      <View style={{ alignItems: 'center' }}>
        <CardImage card={card} width={Math.min(width - 64, 340)} large />
      </View>
      <Text style={[styles.h1, { marginTop: 16 }]}>{card.name}</Text>
      <Text style={styles.muted}>
        {card.number} · {card.rarity ?? '—'} {card.series ? `· ${card.series}` : ''}
      </Text>
      <Text style={styles.muted}>{card.setName}</Text>
      <Text style={[styles.muted, { color: colors.warn, fontWeight: '700' }]}>Printing: {printingLabel(card)}</Text>
      <Text style={[styles.h2, { color: colors.good, marginTop: 8 }]}>Market {formatPrice(card.marketPrice)}</Text>
      {card.priceAt ? <Text style={styles.muted}>Price updated {timeAgo(card.priceAt)}</Text> : null}

      <View style={{ backgroundColor: colors.surface, borderRadius: 12, padding: 16, marginTop: 16, gap: 12 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <Text style={styles.h2}>In your collection</Text>
          {own ? <Text style={styles.muted}>{own.qty + own.foilQty} total</Text> : null}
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
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Stepper label="Copies" value={q.qty} onChange={(n) => setBinderQty(card.id, binder.id, n, q.foilQty)} />
              {/* Foil is gone (special foils are their own printings); only shown to clear older foil counts. */}
              {q.foilQty > 0 ? <Stepper label="Foil (older)" value={q.foilQty} onChange={(n) => setBinderQty(card.id, binder.id, q.qty, n)} /> : null}
            </View>
          </View>
        ))}
        <Button title={held.length ? 'Add To Another Binder' : 'Add To a Binder'} kind="ghost" onPress={() => setPicker({ mode: 'add' })} />
      </View>
      <BinderPicker
        visible={!!picker}
        title={picker?.mode === 'move' ? `Move from ${binderName(picker.from)} to…` : 'Add 1 copy to…'}
        excludeId={picker?.mode === 'move' ? picker.from : undefined}
        onPick={onPick}
        onClose={() => setPicker(null)}
      />

      <Button title="Add To Deck" kind="ghost" onPress={pickDeck} style={{ marginTop: 12 }} />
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
