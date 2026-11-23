import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { SlotStatus } from '../deck/copies';
import { printingLabel } from '../scan/printings';
import { colors } from '../theme';
import { Button, CardImage, Stepper, styles as ui } from './ui';

/**
 * Mark As Owned: copies you have in hand but never added. Pick how many of each printing; they
 * join your collection straight into the deck (same sheet style as New Deck: title, Cancel,
 * button at the bottom). Up to what the deck still needs for this card.
 */
export function MarkOwnedSheet({
  status,
  name,
  onChooseOther,
  onSubmit,
  onClose,
}: {
  /** The deck card being marked (null: closed). */
  status: SlotStatus | null;
  name: string;
  /** Action Points: opens the Add Action Points screen to pick other Action Points as stand-ins. */
  onChooseOther?: () => void;
  onSubmit: (counts: Record<string, number>) => void;
  onClose: () => void;
}) {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const open = !!status;
  useEffect(() => setCounts({}), [open, status?.slot.id]);
  if (!status) return null;

  const missing = Math.max(0, status.needed - status.inDeck);
  const chosen = Object.values(counts).reduce((a, b) => a + b, 0);
  // The deck card's own printing first, then the others.
  const printings = [status.slot, ...status.printings.map((p) => p.card).filter((c) => c.id !== status.slot.id)];

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={[ui.screen, { padding: 16, gap: 12 }]} edges={['top', 'bottom']}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={[ui.h2, { flex: 1 }]}>Mark As Owned</Text>
          <Pressable onPress={onClose} hitSlop={10}>
            <Text style={{ color: colors.muted, fontWeight: '600' }}>Cancel</Text>
          </Pressable>
        </View>
        <Text style={ui.muted}>
          {name}: the deck still needs {missing}. Pick how many of each printing you have in hand; they're added to your collection, straight into this deck.
        </Text>
        <ScrollView contentContainerStyle={{ gap: 12, paddingVertical: 4 }}>
          {printings.map((c) => {
            const n = counts[c.id] ?? 0;
            return (
              <View key={c.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surface, borderRadius: 12, padding: 10 }}>
                <CardImage card={c} width={56} />
                <View style={{ flex: 1 }}>
                  <Text style={ui.name}>{printingLabel(c).replace(/\*/g, '★')}</Text>
                  {c.id === status.slot.id ? (
                    <Text style={ui.muted}>The printing this deck asks for</Text>
                  ) : (
                    <Text style={ui.muted}>Stands in until you get the deck's printing</Text>
                  )}
                </View>
                <Stepper value={n} onChange={(v) => v >= 0 && (v <= n || chosen < missing) && setCounts((p) => ({ ...p, [c.id]: v }))} />
              </View>
            );
          })}
          {onChooseOther ? (
            <View style={{ gap: 6, marginTop: 6 }}>
              <Text style={ui.name}>Other Action Points</Text>
              <Text style={ui.muted}>Any Action Point can stand in until you get this one. Pick them from every set, the same way as Add Action Points.</Text>
              <Button title="Choose From All Action Points" kind="ghost" onPress={onChooseOther} />
            </View>
          ) : null}
        </ScrollView>
        <Button title={chosen ? `Mark ${chosen} As Owned` : 'Mark As Owned'} disabled={!chosen} onPress={() => onSubmit(counts)} />
        <Text style={[ui.muted, { textAlign: 'center' }]}>
          {chosen} of {missing} chosen{chosen >= missing ? ' (the deck needs no more)' : ''}
        </Text>
      </SafeAreaView>
    </Modal>
  );
}
