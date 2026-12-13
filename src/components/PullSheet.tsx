import React, { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PullChoice, pullOrder, SlotStatus, stillNeeded } from '../deck/copies';
import { listName, printingName } from '../scan/printings';
import { sumCounts } from '../store/collection';
import { plural } from '../textFormat';
import { colors } from '../theme';
import { Modal } from './Modal';
import { Button, CardImage, SheetHeader, Stepper, styles as ui } from './ui';

/** One deck card that needs a choice: its status and the suggested printings to pull. */
export interface PullItem {
  status: SlotStatus;
  picks: PullChoice[];
}

/**
 * Choose which printings to pull when there's more than enough in your binders across several
 * printings (same sheet style as Mark As Owned). Starts with the deck's own printing first;
 * change the counts, then Pull. Copies come from the binder holding the most.
 */
export function PullSheet({ items, onSubmit, onClose }: { items: PullItem[] | null; onSubmit: (choices: PullChoice[]) => void; onClose: () => void }) {
  /** "slot|card" -> copies to pull. */
  const [counts, setCounts] = useState<Record<string, number>>({});
  useEffect(() => {
    const start: Record<string, number> = {};
    for (const it of items ?? []) for (const p of it.picks) start[`${p.slot}|${p.cardId}`] = p.n;
    setCounts(start);
  }, [items]);
  if (!items?.length) return null;

  const total = sumCounts(counts);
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
        <SheetHeader title="Choose Printings To Pull" onClose={onClose} />
        <Text style={ui.muted}>You have more than enough of {items.length === 1 ? 'this card' : 'these cards'} in several printings. Pick how many of each to put in the deck.</Text>
        <ScrollView contentContainerStyle={{ gap: 18, paddingVertical: 4 }}>
          {items.map(({ status }) => {
            const slotId = status.slot.id;
            const want = stillNeeded(status);
            // Only printings in your binders (Action Points: your other Action Points can stand in too).
            const rows = pullOrder(status).filter((p) => p.inBinders > 0);
            const keyOf = (cardId: string) => `${slotId}|${cardId}`;
            const chosen = rows.reduce((a, p) => a + (counts[keyOf(p.card.id)] ?? 0), 0);
            return (
              <View key={slotId} style={{ gap: 8 }}>
                <Text style={ui.name}>
                  {listName(status.slot.name)} <Text style={[ui.muted, chosen === want && { color: colors.good }]}>· {chosen} of {want} chosen</Text>
                </Text>
                {rows.map((p) => {
                  const key = keyOf(p.card.id);
                  const n = counts[key] ?? 0;
                  return (
                    <View key={key} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surface, borderRadius: 12, padding: 10 }}>
                      <CardImage card={p.card} width={56} />
                      <View style={{ flex: 1 }}>
                        <Text style={ui.name}>{status.others.includes(p) ? listName(p.card.name) : printingName(p.card)}</Text>
                        <Text style={ui.muted}>
                          {p.inBinders} in your binders{p.card.id === slotId ? " · the deck's printing" : ''}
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
        <Button title={total ? `Pull ${plural(total, 'Card')}` : 'Pull'} disabled={!total} onPress={submit} />
      </SafeAreaView>
    </Modal>
  );
}
