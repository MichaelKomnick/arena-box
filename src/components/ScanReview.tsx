/**
 * Scanned cards: their rows, the sheet for correcting one, and (Auto-Add off) the review list that
 * holds scans until they're added to a binder.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { baseName, shortNumber } from '../scan/parse';
import { hasFoilPrinting, printingLabel, variantScore } from '../scan/printings';
import { useStore } from '../store/useStore';
import { plural } from '../textFormat';
import { colors, copiesValue, formatPrice, marketValueText, themed } from '../theme';
import type { Card, Doubt, QueueItem } from '../types';
import { BinderPicker } from './BinderPicker';
import { Modal } from './Modal';
import { Button, CardImage, CardRow, CardRowGroup, cardRows, CopyStepper, LayoutToggle, SheetHeader, Stepper, styles as ui, useCardColumns } from './ui';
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

/**
 * Why a scanned row should be checked. foilChoice: the card also has a "(Foil)" printing (Action
 * Points); the camera can't see foil, so the question is just normal or foil.
 */
const doubtLabel = (doubt: Doubt, foilChoice: boolean) =>
  doubt !== 'printing' ? '⚠ Tap to confirm which card' : foilChoice ? '⚠ Normal or Foil? Tap to choose' : '⚠ Check printing: tap to compare';

/** A scanned card's row: which printing it is (or why to check it), and − count +. Tap it to change the card. */
export function ScannedRow({ card, count, unsure, note, onPress, onChange }: { card: Card; count: number; unsure?: Doubt; note?: string; onPress: () => void; onChange: (delta: 1 | -1) => void }) {
  const foilChoice = useStore((s) => hasFoilPrinting(card.id, s.cardCache));
  return (
    <CardRow
      card={card}
      onPress={onPress}
      badge={unsure ? '⚠' : undefined} // Grid shows no text, so flag cards to check here too
      detail={
        <Text style={[s.small, { color: unsure ? colors.warn : colors.accent }]}>
          {unsure ? doubtLabel(unsure, foilChoice) : `${printingLabel(card)} · Change ›`}
          {note ? ` · ${note}` : ''}
        </Text>
      }
      right={<CopyStepper count={count} name={card.name} onChange={onChange} />}
    />
  );
}

/** The Scan tab's "Scanned Cards" button, with how many and what they're worth. */
export function ScannedCardsButton({ count, value, check, onPress }: { count: number; value: number; check?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.listBtn, pressed && { opacity: 0.7 }]} accessibilityRole="button">
      <Text style={s.listBtnTxt}>
        📋 Scanned Cards{check ? <Text style={{ color: colors.warn }}> ⚠</Text> : null}
      </Text>
      <Text style={[s.small, { color: colors.muted }]}>
        {plural(count, 'card')} · <Text style={{ color: colors.good }}>{marketValueText(value)}</Text>
      </Text>
    </Pressable>
  );
}

/** A correction to a scanned row. */
export interface ScanEdit {
  cardId: string;
  /** How many of the row's copies to change. */
  n: number;
}

/**
 * Sheet for correcting a scanned row: how many copies (if more than one) and which
 * card/printing (foils are their own printings). Changed copies become their own row; the rest
 * stay as they were.
 */
export function CardEditor({
  currentId,
  optionIds = [],
  count = 1,
  onApply,
  onClose,
}: {
  /** The row's card; the editor is open while this is set. */
  currentId?: string;
  optionIds?: string[];
  count?: number;
  onApply: (edit: ScanEdit) => void;
  onClose: () => void;
}) {
  const options = useAlternatives(currentId, optionIds);
  // Three per row on a phone, more on an iPad (whose sheet is narrower than its screen, so measure it).
  const [listWidth, setListWidth] = useState(0);
  const perRow = Math.max(3, Math.floor((listWidth + 10) / 150));
  const w = Math.floor((listWidth - 10 * (perRow - 1)) / perRow);
  const [selected, setSelected] = useState(currentId);
  const [n, setN] = useState(1);
  // Start fresh each time it opens for a row.
  useEffect(() => {
    setSelected(currentId);
    setN(1);
  }, [currentId, count]);

  const changed = selected !== currentId;
  const many = count > 1;

  return (
    <Modal visible={!!currentId} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={[ui.screen, { padding: 16, gap: 12 }]} edges={['top', 'bottom']}>
        <SheetHeader title="Change scanned card" onClose={onClose} />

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
          key={perRow} // a list can't change its columns, so it's made anew
          data={listWidth ? options : []}
          onLayout={(e) => setListWidth(e.nativeEvent.layout.width)}
          numColumns={perRow}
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
                {c.rarity ?? ''} · {formatPrice(c.marketPrice)}
              </Text>
            </Pressable>
          )}
          ListEmptyComponent={listWidth ? <Text style={ui.empty}>No other versions saved on this device.</Text> : null}
        />
        <Button
          title={!changed ? 'Looks Right' : many ? `Change ${n} Of ${count} Copies` : 'Save Change'}
          onPress={() => {
            if (selected) onApply({ cardId: selected, n: changed ? n : count });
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
  const [listWidth, setListWidth] = useState<number>();
  const columns = useCardColumns(listWidth); // the sheet is narrower than the screen on an iPad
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
  const value = queue.reduce((a, q) => a + copiesValue(cardCache[q.cardId], q.count), 0);
  const unsure = queue.filter((q) => q.unsure).length;
  const choosingItem = queue.find((q) => q.key === choosing) ?? null;
  const editor = (
    <CardEditor
      currentId={choosingItem?.cardId}
      optionIds={choosingItem?.optionIds}
      count={choosingItem?.count}
      onApply={(e) =>
        choosingItem &&
        // "Looks right" on the same card just clears the check flag.
        (e.cardId === choosingItem.cardId ? updateQueueItem(choosingItem.key, { unsure: undefined }) : splitQueueItem(choosingItem.key, e.n, e.cardId))
      }
      onClose={() => setChoosing(null)}
    />
  );
  const addLabel = `Add ${plural(total, 'Card')} To Binder`;

  function confirmClear() {
    showMenu('Clear scanned cards?', `${plural(total, 'scanned card')} will be discarded. Nothing in your collection changes.`, [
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
    onAdded(`Added ${plural(total, 'card')} to ${name}.`);
  }

  // onDismiss: see closeAfterPicker (it does nothing when opened from the Scan tab).
  const binderPicker = <BinderPicker visible={picking} title={`Add ${plural(total, 'card')} to…`} onPick={addTo} onClose={() => setPicking(false)} onDismiss={finishPicker} />;

  const renderRow = ({ item }: { item: QueueItem }) => {
    const card = cardCache[item.cardId];
    if (!card) return null;
    return (
      <ScannedRow
        card={card}
        count={item.count}
        unsure={item.unsure}
        onPress={() => setChoosing(item.key)}
        onChange={(delta) => updateQueueItem(item.key, { count: item.count + delta })}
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
        <ScannedCardsButton count={total} value={value} check={!!unsure} onPress={() => setOpen(true)} />
        <Button title="Add To Binder" onPress={() => setPicking(true)} disabled={!total} />
      </View>

      {/* Pickers opened from the Scan tab. The full-screen list has its own copies,
          because iOS can only show a modal on top of another from inside it. */}
      {!open && editor}
      {!open && binderPicker}

      <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setOpen(false)}>
        <SafeAreaView style={[ui.screen, { padding: 16, gap: 8 }]} edges={['top', 'bottom']}>
          <SheetHeader title="Scanned Cards" close="Done" onClose={() => setOpen(false)} right={<LayoutToggle />} />
          <Text style={ui.muted}>
            {total} cards · {marketValueText(value)} · not in your collection until you add them. Tap a card to change which card or printing it is.
          </Text>
          <FlatList
            data={cardRows(queue.filter((q) => cardCache[q.cardId]), columns)}
            keyExtractor={(row) => row.map((q) => q.key).join('|')}
            renderItem={({ item: row }) => <CardRowGroup columns={columns} items={row} render={(item) => renderRow({ item })} />}
            onLayout={(e) => setListWidth(e.nativeEvent.layout.width)}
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
        {open && binderPicker}
      </Modal>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  small: { color: colors.text, fontSize: 12 },
  listBtn: { flex: 1, backgroundColor: colors.surface2, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 6, justifyContent: 'center', minHeight: 46 },
  listBtnTxt: { color: colors.text, fontWeight: '700' },
  chooseImg: { borderWidth: 3, borderColor: 'transparent', borderRadius: 9, padding: 0 },
  chooseName: { color: colors.text, fontWeight: '600', fontSize: 12, marginTop: 4 },
  editRow: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surface, borderRadius: 12, padding: 12 },
}));
