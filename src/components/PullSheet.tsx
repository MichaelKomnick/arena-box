import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { PullChoice, SlotStatus } from '../deck/copies';
import { printingLabel } from '../scan/printings';
import { colors } from '../theme';
import { Button, CardImage, Stepper, styles as ui } from './ui';

/** One deck card that needs a choice: its status, name and the suggested printings to pull. */
export interface PullItem {
  status: SlotStatus;
  name: string;
  picks: PullChoice[];
}

/**
 * Choose which printings to pull when there's more than enough in your binders across several
 * printings (same sheet style as Mark As Owned). Starts with the deck's own printing first;
 * change the counts, then Pull. Copies come from the binder holding the most.
 */
export function PullSheet({ items, onSubmit, onClose }: { items: PullItem[] | null; onSubmit: (choices: PullChoice[]) => void; onClose: () => void }) {
  const [counts, setCounts] = useState<Record<string, number>>({});
  useEffect(() => {
    const start: Record<string, number> = {};
    for (const it of items ?? []) for (const p of it.picks) start[`${p.slot}|${p.cardId}`] = p.n;
    setCounts(start);
  }, [items]);
  if (!items?.length) return null;

  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const submit = () =>
    onSubmit(
      Object.entries(counts)
        .filter(([, n]) => n > 0)
        .map(([key, n]) => {
          const [slot, cardId] = key.split('|');
          return { slot, cardId, n };
        })
    );

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={[ui.screen, { padding: 16, gap: 12 }]} edges={['top', 'bottom']}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={[ui.h2, { flex: 1 }]}>Choose Printings To Pull</Text>
          <Pressable onPress={onClose} hitSlop={10}>
            <Text style={{ color: colors.muted, fontWeight: '600' }}>Cancel</Text>
          </Pressable>
        </View>
        <Text style={ui.muted}>You have more than enough of {items.length === 1 ? 'this card' : 'these cards'} in several printings. Pick how many of each to put in the deck.</Text>
        <ScrollView contentContainerStyle={{ gap: 18, paddingVertical: 4 }}>
          {items.map((it) => {
            const want = Math.max(0, it.status.needed - it.status.inDeck);
            const chosen = [...it.status.printings, ...it.status.others].reduce((a, p) => a + (counts[`${it.status.slot.id}|${p.card.id}`] ?? 0), 0);
            // The deck's own printing first, then the others; only printings in your binders.
            // Action Points: your other Action Points can stand in too.
            const rows = [it.status.printings.find((p) => p.card.id === it.status.slot.id), ...it.status.printings.filter((p) => p.card.id !== it.status.slot.id), ...it.status.others].filter(
              (p): p is SlotStatus['printings'][number] => !!p && p.inBinders > 0
            );
            return (
              <View key={it.status.slot.id} style={{ gap: 8 }}>
                <Text style={ui.name}>
                  {it.name} <Text style={[ui.muted, chosen === want && { color: colors.good }]}>· {chosen} of {want} chosen</Text>
                </Text>
                {rows.map((p) => {
                  const key = `${it.status.slot.id}|${p.card.id}`;
                  const n = counts[key] ?? 0;
                  return (
                    <View key={key} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surface, borderRadius: 12, padding: 10 }}>
                      <CardImage card={p.card} width={56} />
                      <View style={{ flex: 1 }}>
                        <Text style={ui.name}>{it.status.others.includes(p) ? p.card.name : printingLabel(p.card).replace(/\*/g, '★')}</Text>
                        <Text style={ui.muted}>
                          {p.inBinders} in your binders{p.card.id === it.status.slot.id ? " · the deck's printing" : ''}
                        </Text>
                      </View>
                      <Stepper value={n} onChange={(v) => v >= 0 && v <= p.inBinders && (v <= n || chosen < want) && setCounts((c) => ({ ...c, [key]: v }))} />
                    </View>
                  );
                })}
              </View>
            );
          })}
        </ScrollView>
        <Button title={total ? `Pull ${total} Card${total === 1 ? '' : 's'}` : 'Pull'} disabled={!total} onPress={submit} />
      </SafeAreaView>
    </Modal>
  );
}
