import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { printingsOf } from '../deck/catalog';
import { deckCount, inBinders, inDecks } from '../deck/copies';
import { listName, printingName } from '../scan/printings';
import { sumCounts } from '../store/collection';
import { useStore } from '../store/useStore';
import { colors, formatPrice } from '../theme';
import type { Deck } from '../types';
import { Modal } from './Modal';
import { Button, CardImage, SheetHeader, Stepper, styles as ui } from './ui';

/**
 * Change Printing: how many of each printing of a card the deck asks for, e.g. 2 of 4 Endeavor as
 * the SR★. The total stays the same. Copies already in the deck fill their own printing, or stand
 * in for the card's other printings (same sheet style as Mark As Owned).
 */
export function ChangePrintingSheet({ deck, cardId, onClose }: { deck: Deck; cardId: string | null; onClose: () => void }) {
  const cardCache = useStore((s) => s.cardCache);
  const collection = useStore((s) => s.collection);
  const setPrintings = useStore((s) => s.setPrintings);
  const printings = useMemo(() => (cardId ? printingsOf(cardCache, cardId) : []), [cardCache, cardId]);
  const current = useMemo(() => Object.fromEntries(printings.map((c) => [c.id, deckCount(deck, c.id)])), [printings, deck]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  useEffect(() => setCounts(current), [cardId]);
  if (!cardId || !printings.length) return null;

  const total = sumCounts(current);
  const chosen = sumCounts(counts);
  const changed = printings.some((c) => (counts[c.id] ?? 0) !== current[c.id]);

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={[ui.screen, { padding: 16, gap: 12 }]} edges={['top', 'bottom']}>
        <SheetHeader title="Change Printing" onClose={onClose} />
        <Text style={ui.muted}>
          {listName(printings[0].name)}: the deck has {total}. Pick how many of each printing it should ask for. Copies already in the deck stay in it: as the printing asked for when
          they match, or as stand-ins when they don't.
        </Text>
        <ScrollView contentContainerStyle={{ gap: 12, paddingVertical: 4 }}>
          {printings.map((c) => {
            const n = counts[c.id] ?? 0;
            const owned = inBinders(collection, c.id).reduce((a, x) => a + x.n, 0) + inDecks(collection, c.id);
            return (
              <View key={c.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surface, borderRadius: 12, padding: 10 }}>
                <CardImage card={c} width={56} />
                <View style={{ flex: 1 }}>
                  <Text style={ui.name}>{printingName(c)}</Text>
                  <Text style={ui.muted}>
                    {c.marketPrice != null ? formatPrice(c.marketPrice) : 'No price'} · You own {owned}
                  </Text>
                </View>
                <Stepper value={n} onChange={(v) => v >= 0 && (v <= n || chosen < total) && setCounts((p) => ({ ...p, [c.id]: v }))} />
              </View>
            );
          })}
        </ScrollView>
        <Button
          title="Save"
          disabled={!changed || chosen !== total}
          onPress={() => {
            setPrintings(deck.id, Object.fromEntries(printings.map((c) => [c.id, counts[c.id] ?? 0])));
            onClose();
          }}
        />
        <Text style={[ui.muted, { textAlign: 'center' }]}>
          {chosen} of {total} chosen{chosen < total ? `: pick ${total - chosen} more` : ''}
        </Text>
      </SafeAreaView>
    </Modal>
  );
}
