import React, { useMemo, useState } from 'react';
import { Alert, FlatList, Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { shortNumber } from '../scan/parse';
import { useStore } from '../store/useStore';
import { colors, formatPrice } from '../theme';
import type { Card, QueueItem } from '../types';
import { BinderPicker } from './BinderPicker';
import { Button, CardImage, styles as ui } from './ui';

/** "Rem (012)" -> "rem": the database appends the number to names. */
const baseName = (n: string) => n.replace(/\s*\([^)]*\)/g, '').trim().toLowerCase();

/** Cards a queued scan could be: the scan's own matches, other printings, and same-name versions. */
function useAlternatives(item: QueueItem | null): Card[] {
  const cardCache = useStore((s) => s.cardCache);
  return useMemo(() => {
    if (!item) return [];
    const card = cardCache[item.cardId];
    const ids = new Set(item.optionIds);
    ids.add(item.cardId);
    if (card) {
      const short = shortNumber(card.number);
      const name = baseName(card.name);
      for (const c of Object.values(cardCache)) {
        if (shortNumber(c.number) === short || baseName(c.name) === name) ids.add(c.id);
      }
    }
    return [...ids]
      .map((id) => cardCache[id])
      .filter((c): c is Card => !!c)
      .sort((a, b) => a.number.localeCompare(b.number));
  }, [item, cardCache]);
}

/** Full-screen grid for picking which card / printing a scan really was. */
function CardChooser({ item, onClose }: { item: QueueItem | null; onClose: () => void }) {
  const { width } = useWindowDimensions();
  const updateQueueItem = useStore((s) => s.updateQueueItem);
  const options = useAlternatives(item);
  const w = Math.floor((width - 16 * 2 - 10 * 2) / 3);

  return (
    <Modal visible={!!item} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={[ui.screen, { padding: 16 }]} edges={['top', 'bottom']}>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}>
          <Text style={[ui.h2, { flex: 1 }]}>Which card is it?</Text>
          <Pressable onPress={onClose} hitSlop={10}>
            <Text style={{ color: colors.muted, fontWeight: '600' }}>Done</Text>
          </Pressable>
        </View>
        <Text style={[ui.muted, { marginBottom: 12 }]}>Same-name cards differ by color and the number in the bottom left.</Text>
        <FlatList
          data={options}
          numColumns={3}
          keyExtractor={(c) => c.id}
          columnWrapperStyle={{ gap: 10 }}
          contentContainerStyle={{ gap: 14, paddingBottom: 24 }}
          renderItem={({ item: c }) => {
            const selected = c.id === item?.cardId;
            return (
              <Pressable
                onPress={() => {
                  if (item) updateQueueItem(item.key, { cardId: c.id, unsure: false });
                  onClose();
                }}
                style={{ width: w }}
              >
                <View style={[s.chooseImg, selected && { borderColor: colors.accent }]}>
                  <CardImage card={c} width={w - 6} />
                </View>
                <Text style={s.chooseName} numberOfLines={1}>
                  {c.name}
                </Text>
                <Text style={ui.muted} numberOfLines={1}>
                  {shortNumber(c.number)}
                </Text>
                <Text style={ui.muted} numberOfLines={1}>
                  {c.rarity ?? ''} {formatPrice(c.marketPrice)}
                </Text>
              </Pressable>
            );
          }}
          ListEmptyComponent={<Text style={ui.empty}>No other versions saved on this device.</Text>}
        />
      </SafeAreaView>
    </Modal>
  );
}

/** Review list shown on the Scan tab when Auto-add is off. */
export function ScanReview({ onAdded }: { onAdded: (message: string) => void }) {
  const queue = useStore((s) => s.scanQueue);
  const cardCache = useStore((s) => s.cardCache);
  const binders = useStore((s) => s.binders);
  const updateQueueItem = useStore((s) => s.updateQueueItem);
  const clearQueue = useStore((s) => s.clearQueue);
  const commitQueue = useStore((s) => s.commitQueue);
  const [choosing, setChoosing] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  /** The full-screen review list. */
  const [open, setOpen] = useState(false);

  const total = queue.reduce((a, q) => a + q.count, 0);
  const value = queue.reduce((a, q) => a + q.count * (cardCache[q.cardId]?.marketPrice ?? 0), 0);
  const unsure = queue.filter((q) => q.unsure).length;
  const choosingItem = queue.find((q) => q.key === choosing) ?? null;
  const addLabel = `Add ${total} card${total === 1 ? '' : 's'} to binder…`;

  function confirmClear() {
    Alert.alert('Clear the review list?', `${total} scanned card${total === 1 ? '' : 's'} will be discarded. Nothing in your collection changes.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear', style: 'destructive', onPress: () => (clearQueue(), setOpen(false)) },
    ]);
  }

  function addTo(binderId: string) {
    const name = binders.find((b) => b.id === binderId)?.name ?? 'binder';
    commitQueue(binderId);
    setPicking(false);
    setOpen(false);
    onAdded(`Added ${total} card${total === 1 ? '' : 's'} to ${name}.`);
  }

  const renderRow = ({ item }: { item: QueueItem }) => {
    const card = cardCache[item.cardId];
    if (!card) return null;
    return (
      <View style={s.row}>
        <Pressable style={s.rowMain} onPress={() => setChoosing(item.key)} accessibilityHint="Choose a different card or printing">
          <CardImage card={card} width={30} />
          <View style={{ flex: 1, marginLeft: 8 }}>
            <Text style={s.name} numberOfLines={1}>
              {card.name}
            </Text>
            <Text style={[s.small, { color: item.unsure ? colors.warn : colors.muted }]} numberOfLines={1}>
              {item.unsure ? '⚠ Tap to confirm which card' : `${shortNumber(card.number)} · ${card.rarity ?? ''} · Change ›`}
            </Text>
          </View>
        </Pressable>
        <Pressable
          onPress={() => updateQueueItem(item.key, { foil: !item.foil })}
          hitSlop={6}
          accessibilityRole="switch"
          accessibilityState={{ checked: item.foil }}
          accessibilityLabel={`${card.name} is foil`}
          style={[s.foilPill, item.foil && s.foilPillOn]}
        >
          <Text style={[s.foilTxt, item.foil && { color: '#1a1300' }]}>★ Foil</Text>
        </Pressable>
        <Pressable hitSlop={8} onPress={() => updateQueueItem(item.key, { count: item.count - 1 })} accessibilityLabel={`Remove one ${card.name}`}>
          <Text style={[s.step, { color: colors.bad }]}>−</Text>
        </Pressable>
        <Text style={s.count}>{item.count}</Text>
        <Pressable hitSlop={8} onPress={() => updateQueueItem(item.key, { count: item.count + 1 })} accessibilityLabel={`Add another ${card.name}`}>
          <Text style={[s.step, { color: colors.good }]}>+</Text>
        </Pressable>
      </View>
    );
  };

  const unsureNote = unsure ? (
    <Text style={[s.small, { color: colors.warn }]}>
      {unsure} card{unsure === 1 ? ' was' : 's were'} matched by name only. Tap {unsure === 1 ? 'it' : 'them'} to confirm.
    </Text>
  ) : null;

  return (
    <View>
      <View style={s.head}>
        <Text style={s.small}>
          Review list: {total} cards · <Text style={{ color: colors.good }}>{formatPrice(value)}</Text>
          {unsure ? <Text style={{ color: colors.warn }}> · ⚠ {unsure}</Text> : null}
        </Text>
        {queue.length ? (
          <Pressable onPress={() => setOpen(true)} hitSlop={10}>
            <Text style={s.viewAll}>View all ›</Text>
          </Pressable>
        ) : null}
      </View>
      <FlatList
        data={queue}
        style={{ maxHeight: 96 }}
        keyExtractor={(q) => q.key}
        renderItem={renderRow}
        ListEmptyComponent={<Text style={[s.small, { color: colors.muted, paddingVertical: 8 }]}>Scanned cards will collect here for you to review.</Text>}
      />
      {queue.length ? (
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
          <Button title="Clear" kind="ghost" onPress={confirmClear} />
          <Button title={addLabel} onPress={() => setPicking(true)} style={{ flex: 1 }} />
        </View>
      ) : null}

      {/* Pickers opened from the compact list. The full-screen list has its own copies,
          because iOS can only show a modal on top of another from inside it. */}
      {!open && <CardChooser item={choosingItem} onClose={() => setChoosing(null)} />}
      {!open && <BinderPicker visible={picking} title={`Add ${total} card${total === 1 ? '' : 's'} to…`} onPick={addTo} onClose={() => setPicking(false)} />}

      <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setOpen(false)}>
        <SafeAreaView style={[ui.screen, { padding: 16, gap: 8 }]} edges={['top', 'bottom']}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={[ui.h2, { flex: 1 }]}>Review list</Text>
            <Pressable onPress={() => setOpen(false)} hitSlop={10}>
              <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 16 }}>Done</Text>
            </Pressable>
          </View>
          <Text style={ui.muted}>
            {total} cards · {formatPrice(value)} · tap a card to change which card or printing it is
          </Text>
          <FlatList data={queue} keyExtractor={(q) => q.key} renderItem={renderRow} style={{ flex: 1 }} />
          {unsureNote}
          {queue.length ? (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button title="Clear" kind="ghost" onPress={confirmClear} />
              <Button title={addLabel} onPress={() => setPicking(true)} style={{ flex: 1 }} />
            </View>
          ) : null}
        </SafeAreaView>
        {open && <CardChooser item={choosingItem} onClose={() => setChoosing(null)} />}
        {open && <BinderPicker visible={picking} title={`Add ${total} card${total === 1 ? '' : 's'} to…`} onPick={addTo} onClose={() => setPicking(false)} />}
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  small: { color: colors.text, fontSize: 12 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  viewAll: { color: colors.accent, fontWeight: '700', fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 5, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  name: { color: colors.text, fontWeight: '600' },
  foilPill: { borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 3, marginLeft: 8 },
  foilPillOn: { backgroundColor: colors.warn, borderColor: colors.warn },
  foilTxt: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  step: { fontWeight: '800', fontSize: 18, paddingHorizontal: 8 },
  count: { color: colors.text, fontWeight: '700', minWidth: 18, textAlign: 'center' },
  chooseImg: { borderWidth: 3, borderColor: 'transparent', borderRadius: 9, padding: 0 },
  chooseName: { color: colors.text, fontWeight: '600', fontSize: 12, marginTop: 4 },
});
