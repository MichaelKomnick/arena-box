import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { DETAIL_LABELS, detailText } from '../catalog/sync';
import type { DeckCard } from '../deck/catalog';
import { MAX_COPIES } from '../deck/validate';
import { printingLabel } from '../scan/printings';
import { colors, formatPrice } from '../theme';
import type { Card, Deck } from '../types';
import { BackHeader } from './BackHeader';
import { CardPager } from './CardPager';
import { CardImage, Stepper, styles as ui } from './ui';
import { tidyText } from '../textFormat';

/**
 * A card from Add Cards, full screen: its picture and details, and every printing (regular,
 * alt arts, promos) with its own − / + for the deck. The 4-copy limit counts all printings.
 * Swipe to the previous card (left) or the next (right) in Add Cards' order.
 */
export function DeckCardSheet({
  groups,
  index,
  initialId,
  deck,
  owned,
  insetTop,
  onChange,
  onClose,
}: {
  /** Add Cards' cards, in the order shown. */
  groups: DeckCard[];
  /** The card that was tapped (null: closed). */
  index: number | null;
  /** The printing that was tapped. */
  initialId?: string;
  deck: Deck;
  /** Copies owned per card id. */
  owned: Record<string, number>;
  /** Safe-area top inset, read outside the Modal. */
  insetTop: number;
  onChange: (cardId: string, delta: number) => void;
  onClose: () => void;
}) {
  const [shown, setShown] = useState(index ?? 0);
  useEffect(() => setShown(index ?? 0), [index]);
  if (index == null || !groups[index]) return null;

  return (
    <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <View style={ui.screen}>
        <BackHeader title={(groups[shown] ?? groups[index]).regular.name} onBack={onClose} insetTop={insetTop} />
        <CardPager
          items={groups}
          initialIndex={index}
          keyOf={(g) => g.regular.id}
          cardOf={(g) => g.regular}
          onIndexChange={setShown}
          renderPage={(g, i) => (
            <SheetPage group={g} initialId={i === index ? initialId : undefined} deck={deck} owned={owned} onChange={onChange} />
          )}
        />
      </View>
    </Modal>
  );
}

/** One card's page in the sheet: picture, printings with − / +, details. Remembers the printing viewed. */
function SheetPage({
  group,
  initialId,
  deck,
  owned,
  onChange,
}: {
  group: DeckCard;
  initialId?: string;
  deck: Deck;
  owned: Record<string, number>;
  onChange: (cardId: string, delta: number) => void;
}) {
  const { width } = useWindowDimensions();
  const [selectedId, setSelectedId] = useState<string | undefined>(initialId);

  const selected: Card = group.printings.find((c) => c.id === selectedId) ?? group.regular;
  const inDeck = (id: string) => deck.cards[id] ?? 0;
  const numberTotal = group.printings.reduce((a, c) => a + inDeck(c.id), 0);
  const attrs = Object.entries(selected.attributes ?? {}).filter(([k, v]) => v != null && v !== '' && k in DETAIL_LABELS);
  const big = Math.min(width - 64, 300);

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 48 }}>
      <View style={{ alignItems: 'center' }}>
        <CardImage card={selected} width={big} large zoom={false} />
      </View>
      <View style={{ gap: 4 }}>
        <Text style={ui.h2}>{selected.name}</Text>
        <Text style={ui.muted}>
          {selected.number} · {selected.rarity ?? '—'} · {printingLabel(selected)} · {formatPrice(selected.marketPrice)}
        </Text>
        {!group.colors.length ? (
          <Text style={[ui.muted, { color: colors.warn }]}>
            Unknown color: the card data doesn't say this card's color yet. Check the picture to make sure it fits your deck.
          </Text>
        ) : null}
      </View>

      <Text style={ui.h2}>Printings</Text>
      <Text style={ui.muted}>
        {numberTotal} of {MAX_COPIES} copies of this card in the deck. Tap a picture to view that printing.
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
        {group.printings.map((c) => {
          const n = inDeck(c.id);
          const on = c.id === selected.id;
          return (
            <View key={c.id} style={[s.tile, on && { borderColor: colors.accent }]}>
              <Pressable onPress={() => setSelectedId(c.id)} accessibilityLabel={`View ${printingLabel(c)}`}>
                <CardImage card={c} width={96} zoom={false} />
              </Pressable>
              <Text style={s.tileLabel}>{printingLabel(c)}</Text>
              <Text style={[ui.muted, { fontSize: 12 }]}>own {owned[c.id] ?? 0}</Text>
              <Stepper
                value={n}
                onChange={(v) => {
                  const delta = v - n;
                  if (delta > 0 && numberTotal >= MAX_COPIES) return; // 4 copies per card number
                  onChange(c.id, delta);
                }}
              />
            </View>
          );
        })}
      </ScrollView>

      {attrs.length ? (
        <View style={{ gap: 6 }}>
          <Text style={ui.h2}>Details</Text>
          {attrs.map(([k, v]) => (
            <Text key={k} style={ui.text}>
              <Text style={ui.muted}>{DETAIL_LABELS[k]}: </Text>
              {tidyText(detailText(k, v))}
            </Text>
          ))}
        </View>
      ) : null}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  tile: { width: 112, alignItems: 'center', gap: 6, padding: 6, borderRadius: 10, borderWidth: 2, borderColor: 'transparent', backgroundColor: colors.surface },
  tileLabel: { color: colors.text, fontWeight: '700', fontSize: 12, textAlign: 'center' },
});
