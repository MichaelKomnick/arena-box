import React, { useEffect, useMemo, useRef, useState } from 'react';
import {FlatList, Modal, Pressable, StyleSheet, Text, useWindowDimensions, View} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { baseName, shortNumber } from '../scan/parse';
import { printingLabel, variantScore } from '../scan/printings';
import { useStore } from '../store/useStore';
import { colors, copiesValue, formatPrice, priceText, marketValueText, themed } from '../theme';
import type { Card, Doubt, QueueItem } from '../types';
import { BinderPicker } from './BinderPicker';
import { Button, CardImage, CardRow, CardRowGroup, cardRows, LayoutToggle, Stepper, styles as ui, useCardLayout } from './ui';
import { AppMenuHost, showMenu } from './AppMenu';


/** Cards a scan could be: the scan's own matches, other printings, and same-name versions. */
function useAlternatives(currentId: string | undefined, optionIds: string[]): Card[] {
  const cardCache = useStore((s) => s.cardCache);
  return useMemo(() => {
    if (!currentId) return [];
    const card = cardCache[currentId];
    const ids = new Set(optionIds);
    ids.add(currentId);
    if (card) {
      const short = shortNumber(card.number);
      const name = baseName(card.name);
      for (const c of Object.values(cardCache)) {
        if (shortNumber(c.number) === short || baseName(c.name) === name) ids.add(c.id);
      }
    }
    // Same number as the current card first (its printings), then other same-name cards.
    const short = card ? shortNumber(card.number) : '';
    return [...ids]
      .map((id) => cardCache[id])
      .filter((c): c is Card => !!c)
      .sort((a, b) => Number(shortNumber(b.number) === short) - Number(shortNumber(a.number) === short) || variantScore(a) - variantScore(b) || a.number.localeCompare(b.number));
  }, [currentId, optionIds, cardCache]);
}

/** Text for a row that needs checking. */
/**
 * foilChoice: the card also has a "(Foil)" printing (Action Points, starter deck SRs): the camera
 * can't see foil, so the question is just normal or foil.
 */
export const doubtLabel = (d: Doubt | boolean | undefined, foilChoice?: boolean) =>
  d === 'printing' ? (foilChoice ? '⚠ Normal or Foil? Tap to choose' : '⚠ Check printing: tap to compare') : d ? '⚠ Tap to confirm which card' : '';

/** Whether a card has a "(Foil)" printing (the data service publishes it as "<id>-foil"), or is one. */
export const hasFoilPrinting = (cardId: string, cardCache: Record<string, unknown>) => cardId.endsWith('-foil') || !!cardCache[`${cardId}-foil`];

export interface ScanEdit {
  cardId: string;
  foil: boolean;
  /** How many of the row's copies to change. */
  n: number;
}

/**
 * Sheet for correcting a scanned row: how many copies (if more than one) and which
 * card/printing. (Foil box toppers etc. are their own printings in the card data.) Changed copies become their own row; the rest stay as they were.
 */
export function CardEditor({
  currentId,
  optionIds = [],
  count = 1,
  foil = false,
  onApply,
  onClose,
}: {
  /** The row's card; the editor is open while this is set. */
  currentId?: string;
  optionIds?: string[];
  count?: number;
  foil?: boolean;
  onApply: (edit: ScanEdit) => void;
  onClose: () => void;
}) {
  const { width } = useWindowDimensions();
  const options = useAlternatives(currentId, optionIds);
  const w = Math.floor((width - 16 * 2 - 10 * 2) / 3);
  const [selected, setSelected] = useState(currentId);
  const [n, setN] = useState(1);
  // Start fresh each time it opens for a row.
  useEffect(() => {
    setSelected(currentId);
    setN(1);
  }, [currentId, foil, count]);

  const changed = selected !== currentId;
  const many = count > 1;

  return (
    <Modal visible={!!currentId} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={[ui.screen, { padding: 16, gap: 12 }]} edges={['top', 'bottom']}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={[ui.h2, { flex: 1 }]}>Change scanned card</Text>
          <Pressable onPress={onClose} hitSlop={10}>
            <Text style={{ color: colors.muted, fontWeight: '600' }}>Cancel</Text>
          </Pressable>
        </View>

        {many ? (
          <View style={s.editRow}>
            <Text style={[ui.text, { flex: 1 }]}>
              Change how many of the {count} copies?
            </Text>
            <Stepper value={n} onChange={(v) => setN(Math.min(count, Math.max(1, v)))} />
          </View>
        ) : null}

        <Text style={ui.muted}>
          Printings of the same card (regular, box topper, promo) share a number; same-name cards differ by color and number.
        </Text>
        <FlatList
          data={options}
          numColumns={3}
          keyExtractor={(c) => c.id}
          columnWrapperStyle={{ gap: 10 }}
          contentContainerStyle={{ gap: 14, paddingBottom: 12 }}
          style={{ flex: 1 }}
          renderItem={({ item: c }) => (
            <Pressable onPress={() => setSelected(c.id)} style={{ width: w }} accessibilityState={{ selected: c.id === selected }}>
              <View style={[s.chooseImg, c.id === selected && { borderColor: colors.accent }]}>
                <CardImage card={c} width={w - 6} />
              </View>
              <Text style={s.chooseName}>{c.name}</Text>
              <Text style={[ui.muted, { color: colors.warn, fontWeight: '700' }]}>{printingLabel(c)}</Text>
              <Text style={ui.muted}>{c.number}</Text>
              <Text style={ui.muted}>
                {c.rarity ?? ''} · {priceText(c.marketPrice)}
              </Text>
            </Pressable>
          )}
          ListEmptyComponent={<Text style={ui.empty}>No other versions saved on this device.</Text>}
        />
        <Button
          title={!changed ? 'Looks Right' : many ? `Change ${n} Of ${count} Copies` : 'Save Change'}
          onPress={() => {
            if (selected) onApply({ cardId: selected, foil, n: changed ? n : count });
            onClose();
          }}
        />
      </SafeAreaView>
    </Modal>
  );
}

/** Review list shown on the Scan tab when Auto-add is off. */
export function ScanReview({
  onAdded,
  onMenuChange,
}: {
  onAdded: (message: string) => void;
  /** Called with true while the list, editor or binder picker is open (the scanner pauses). */
  onMenuChange?: (open: boolean) => void;
}) {
  const queue = useStore((s) => s.scanQueue);
  const cardCache = useStore((s) => s.cardCache);
  const layout = useCardLayout();
  const binders = useStore((s) => s.binders);
  const updateQueueItem = useStore((s) => s.updateQueueItem);
  const splitQueueItem = useStore((s) => s.splitQueueItem);
  const clearQueue = useStore((s) => s.clearQueue);
  const commitQueue = useStore((s) => s.commitQueue);
  const [choosing, setChoosing] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  /** The full-screen review list. */
  const [open, setOpen] = useState(false);

  const menuOpen = open || picking || !!choosing;
  useEffect(() => onMenuChange?.(menuOpen), [menuOpen, onMenuChange]);

  const total = queue.reduce((a, q) => a + q.count, 0);
  const value = queue.reduce((a, q) => a + (q.foil ? copiesValue(cardCache[q.cardId], 0, q.count) : copiesValue(cardCache[q.cardId], q.count)), 0);
  const unsure = queue.filter((q) => q.unsure).length;
  const choosingItem = queue.find((q) => q.key === choosing) ?? null;
  const editor = (
    <CardEditor
      currentId={choosingItem?.cardId}
      optionIds={choosingItem?.optionIds}
      count={choosingItem?.count}
      foil={choosingItem?.foil}
      onApply={(e) =>
        choosingItem &&
        // "Looks right" on the same card just clears the check flag.
        (e.cardId === choosingItem.cardId && e.foil === choosingItem.foil
          ? updateQueueItem(choosingItem.key, { unsure: undefined })
          : splitQueueItem(choosingItem.key, e.n, { cardId: e.cardId, foil: e.foil }))
      }
      onClose={() => setChoosing(null)}
    />
  );
  const addLabel = `Add ${total} Card${total === 1 ? '' : 's'} To Binder`;

  function confirmClear() {
    showMenu('Clear scanned cards?', `${total} scanned card${total === 1 ? '' : 's'} will be discarded. Nothing in your collection changes.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear', style: 'destructive', onPress: () => (clearQueue(), setOpen(false)) },
    ]);
  }

  /**
   * After adding from the Scanned Cards sheet, that sheet closes only once the binder picker on
   * top of it has finished closing: iOS left a blank screen that couldn't be closed when both
   * closed at the same moment.
   */
  const closeAfterPicker = useRef(false);
  const finishPicker = () => {
    if (!closeAfterPicker.current) return;
    closeAfterPicker.current = false;
    setOpen(false);
  };

  function addTo(binderId: string) {
    const name = binders.find((b) => b.id === binderId)?.name ?? 'binder';
    commitQueue(binderId);
    setPicking(false);
    if (open) {
      closeAfterPicker.current = true;
      // onDismiss does it on iOS; this covers Android, where onDismiss doesn't run.
      setTimeout(finishPicker, 500);
    }
    onAdded(`Added ${total} card${total === 1 ? '' : 's'} to ${name}.`);
  }

  const renderRow = ({ item }: { item: QueueItem }) => {
    const card = cardCache[item.cardId];
    if (!card) return null;
    // Same layout as every card list (CardRow): tap to change the card or printing.
    return (
      <CardRow
        card={card}
        onPress={() => setChoosing(item.key)}
        badge={item.unsure ? '⚠' : undefined} // Grid shows no text, so flag cards to check here too
        detail={
          <Text style={[s.small, { color: item.unsure ? colors.warn : colors.accent }]}>
            {item.unsure ? doubtLabel(item.unsure, hasFoilPrinting(card.id, cardCache)) : `${printingLabel(card)} · Change ›`}
          </Text>
        }
        right={
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Pressable hitSlop={8} onPress={() => updateQueueItem(item.key, { count: item.count - 1 })} accessibilityLabel={`Remove one ${card.name}`}>
              <Text style={[s.step, { color: colors.bad }]}>−</Text>
            </Pressable>
            <Text style={s.count}>{item.count}</Text>
            <Pressable hitSlop={8} onPress={() => updateQueueItem(item.key, { count: item.count + 1 })} accessibilityLabel={`Add another ${card.name}`}>
              <Text style={[s.step, { color: colors.good }]}>+</Text>
            </Pressable>
          </View>
        }
      />
    );
  };

  const unsureNote = unsure ? (
    <Text style={[s.small, { color: colors.warn }]}>
      {unsure} card{unsure === 1 ? ' needs' : 's need'} a quick check (⚠). Tap {unsure === 1 ? 'it' : 'them'} to confirm the card or printing.
    </Text>
  ) : null;

  return (
    <View>
      {/* One fixed-height row, so the panel (and the card outline above it) never changes size. */}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Pressable onPress={() => setOpen(true)} style={({ pressed }) => [s.listBtn, pressed && { opacity: 0.7 }]} accessibilityRole="button">
          <Text style={s.listBtnTxt}>
            📋 Scanned Cards{unsure ? <Text style={{ color: colors.warn }}> ⚠</Text> : null}
          </Text>
          <Text style={[s.small, { color: colors.muted }]}>
            {total} card{total === 1 ? '' : 's'} · <Text style={{ color: colors.good }}>{marketValueText(value)}</Text>
          </Text>
        </Pressable>
        <Button title="Add To Binder" onPress={() => setPicking(true)} disabled={!total} />
      </View>

      {/* Pickers opened from the Scan tab. The full-screen list has its own copies,
          because iOS can only show a modal on top of another from inside it. */}
      {!open && editor}
      {!open && <BinderPicker visible={picking} title={`Add ${total} card${total === 1 ? '' : 's'} to…`} onPick={addTo} onClose={() => setPicking(false)} />}

      <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setOpen(false)}>
        <SafeAreaView style={[ui.screen, { padding: 16, gap: 8 }]} edges={['top', 'bottom']}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={[ui.h2, { flex: 1 }]}>Scanned Cards</Text>
            <LayoutToggle />
            <Pressable onPress={() => setOpen(false)} hitSlop={10} style={{ marginLeft: 12 }}>
              <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 16 }}>Done</Text>
            </Pressable>
          </View>
          <Text style={ui.muted}>
            {total} cards · {marketValueText(value)} · not in your collection until you add them. Tap a card to change which card or printing it is.
          </Text>
          <FlatList
            data={cardRows(queue.filter((q) => cardCache[q.cardId]), layout)}
            keyExtractor={(row) => row.map((q) => q.key).join('|')}
            renderItem={({ item: row }) => <CardRowGroup items={row} render={(item) => renderRow({ item })} />}
            style={{ flex: 1, marginHorizontal: -16 }} // cards span the sheet's full width, like other lists
            ListEmptyComponent={<Text style={ui.empty}>Cards you scan will collect here for you to check before adding them.</Text>}
          />
          {unsureNote}
          {queue.length ? (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button title="Clear" kind="ghost" onPress={confirmClear} />
              <Button title={addLabel} onPress={() => setPicking(true)} style={{ flex: 1 }} />
            </View>
          ) : null}
        </SafeAreaView>
        {open && editor}
        {/* Menus opened while this sheet is up (e.g. Clear) appear inside it. */}
        {open && <AppMenuHost />}
        {open && <BinderPicker visible={picking} title={`Add ${total} card${total === 1 ? '' : 's'} to…`} onPick={addTo} onClose={() => setPicking(false)} onDismiss={finishPicker} />}
      </Modal>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  small: { color: colors.text, fontSize: 12 },
  listBtn: { flex: 1, backgroundColor: colors.surface2, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 6, justifyContent: 'center', minHeight: 46 },
  listBtnTxt: { color: colors.text, fontWeight: '700' },
  step: { fontWeight: '800', fontSize: 18, paddingHorizontal: 8 },
  count: { color: colors.text, fontWeight: '700', minWidth: 18, textAlign: 'center' },
  chooseImg: { borderWidth: 3, borderColor: 'transparent', borderRadius: 9, padding: 0 },
  chooseName: { color: colors.text, fontWeight: '600', fontSize: 12, marginTop: 4 },
  editRow: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surface, borderRadius: 12, padding: 12 },
}));
