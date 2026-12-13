import React, { useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { limitReached, offerLimitUnlock } from '../iap';
import { inScreenOrder } from '../store/arrange';
import { copies } from '../store/collection';
import { useStore } from '../store/useStore';
import { colors } from '../theme';
import { sheetBottom } from './AppMenu';
import { Modal } from './Modal';
import { Button, Input, SheetHeader, styles } from './ui';

/** Copies per binder, for showing counts next to binder names. */
function useBinderCounts() {
  const collection = useStore((s) => s.collection);
  const counts: Record<string, number> = {};
  for (const e of Object.values(collection)) {
    for (const [id, b] of Object.entries(e.binders)) counts[id] = (counts[id] ?? 0) + copies(b);
  }
  return counts;
}

/** A choice in the sheet. */
interface PickerItem {
  id: string;
  name: string;
  /** Shown on the right (cards in it). */
  count?: number;
  /** Can't be picked (shown dimmed), e.g. a deck the card doesn't fit; detail says why. */
  disabled?: boolean;
  /** A line under the name. */
  detail?: string;
}

/**
 * Bottom sheet for picking where something goes: a binder, deck or list. A row per choice with its
 * card count, and a "＋ New …" row at the bottom: either a name field (binders, lists) or, with
 * onNew, a form of its own (decks). Making a new one respects the free limit (src/iap.ts).
 */
export function PickerSheet({
  visible,
  title,
  note,
  items,
  selectedId,
  onPick,
  onClose,
  onDismiss,
  newLabel,
  newPlaceholder,
  onCreate,
  onNew,
  unlimited,
}: {
  visible: boolean;
  title: string;
  /** A line under the title (e.g. "Lists don't count toward your collection."). */
  note?: string;
  items: PickerItem[];
  selectedId?: string;
  onPick: (id: string) => void;
  onClose: () => void;
  /** iOS: called once the sheet has finished closing (open the next sheet or close the one behind it here). */
  onDismiss?: () => void;
  /** "Binder", "Deck", "List": the new row reads "＋ New Binder". */
  newLabel: string;
  newPlaceholder?: string;
  /** Make one from a name; returns its id, which is then picked. */
  onCreate?: (name: string) => string;
  /** Make one with a form of its own (opened after this sheet closes). */
  onNew?: () => void;
  /** New ones don't count toward the free limit (folders). */
  unlimited?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');

  function create() {
    const n = name.trim();
    if (!n || !onCreate) return;
    const id = onCreate(n);
    setName('');
    setNaming(false);
    onPick(id);
  }

  function close() {
    setNaming(false);
    setName('');
    onClose();
  }

  function startNew() {
    // At the free limit, or a form of its own: close this sheet first (one sheet at a time on iOS).
    if (!unlimited && limitReached()) {
      close();
      setTimeout(offerLimitUnlock, 500);
    } else if (onNew) {
      close();
      setTimeout(onNew, 500);
    } else setNaming(true);
  }

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={close} onDismiss={onDismiss}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' }} onPress={close} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {/* Same fixed bottom space as the app's menus (insets read outside the Modal). */}
        <View style={{ backgroundColor: colors.surface, borderTopLeftRadius: 16, borderTopRightRadius: 16, maxHeight: windowHeight * 0.8, paddingBottom: sheetBottom(insets.bottom) }}>
          <View style={{ padding: 16, paddingBottom: note && !naming ? 2 : 8 }}>
            <SheetHeader title={naming ? `New ${newLabel}` : title} onClose={close} />
          </View>
          {note && !naming ? <Text style={[styles.muted, { paddingHorizontal: 16, paddingBottom: 8 }]}>{note}</Text> : null}
          {naming ? (
            <View style={{ padding: 16, paddingTop: 4, gap: 12 }}>
              <Input value={name} onChangeText={setName} placeholder={newPlaceholder} autoFocus onSubmitEditing={create} returnKeyType="done" />
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Button title="Back" kind="ghost" onPress={() => setNaming(false)} style={{ flex: 1 }} />
                <Button title="Create" onPress={create} disabled={!name.trim()} style={{ flex: 1 }} />
              </View>
            </View>
          ) : (
            <FlatList
              data={items}
              keyExtractor={(b) => b.id}
              renderItem={({ item }) => (
                <Pressable
                  onPress={() => onPick(item.id)}
                  disabled={item.disabled}
                  accessibilityState={{ disabled: item.disabled }}
                  style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surface2 }, item.disabled && { opacity: 0.45 }]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name}>{item.name}</Text>
                    {item.detail ? <Text style={styles.muted}>{item.detail}</Text> : null}
                  </View>
                  {item.count != null ? <Text style={styles.muted}>{item.count}</Text> : null}
                  <Text style={{ color: colors.accent, fontWeight: '800', width: 24, textAlign: 'right' }}>{item.id === selectedId ? '✓' : ''}</Text>
                </Pressable>
              )}
              ListFooterComponent={
                onCreate || onNew ? (
                  <Pressable onPress={startNew} style={({ pressed }) => [styles.row, { paddingVertical: 14 }, pressed && { backgroundColor: colors.surface2 }]}>
                    <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 16 }}>＋  New {newLabel}</Text>
                  </Pressable>
                ) : null
              }
            />
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Binder picker (PickerSheet with your binders). excludeId hides one binder (e.g. the one you're moving cards out of). */
export function BinderPicker({
  visible,
  title,
  selectedId,
  excludeId,
  onPick,
  onClose,
  onDismiss,
}: {
  visible: boolean;
  title: string;
  selectedId?: string;
  excludeId?: string;
  onPick: (binderId: string) => void;
  onClose: () => void;
  onDismiss?: () => void;
}) {
  const binders = useStore((s) => s.binders);
  const folders = useStore((s) => s.folders);
  const createBinder = useStore((s) => s.createBinder);
  const counts = useBinderCounts();
  return (
    <PickerSheet
      visible={visible}
      title={title}
      items={inScreenOrder(binders, folders, 'binder').filter((b) => b.id !== excludeId).map((b) => ({ id: b.id, name: b.name, count: counts[b.id] ?? 0 }))}
      selectedId={selectedId}
      onPick={onPick}
      onClose={onClose}
      onDismiss={onDismiss}
      newLabel="Binder"
      newPlaceholder="e.g. Jujutsu Kaisen binder"
      onCreate={createBinder}
    />
  );
}
