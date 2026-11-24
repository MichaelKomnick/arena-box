import React, { useState } from 'react';
import { FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { sheetBottom } from './AppMenu';
import { useStore } from '../store/useStore';
import { colors } from '../theme';
import { Button, Input, styles } from './ui';

/** Copies per binder, for showing counts next to binder names. */
export function useBinderCounts() {
  const collection = useStore((s) => s.collection);
  const counts: Record<string, number> = {};
  for (const e of Object.values(collection)) {
    for (const [id, b] of Object.entries(e.binders)) counts[id] = (counts[id] ?? 0) + b.qty + b.foilQty;
  }
  return counts;
}

/**
 * Bottom-sheet list of binders with a "new binder" field.
 * excludeId hides one binder (e.g. the one you're moving cards out of).
 */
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
  /** iOS: called once the sheet has finished closing (open the next sheet or close the one behind it here). */
  onDismiss?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const binders = useStore((s) => s.binders);
  const createBinder = useStore((s) => s.createBinder);
  const counts = useBinderCounts();
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');

  function create() {
    const n = name.trim();
    if (!n) return;
    const id = createBinder(n);
    setName('');
    setNaming(false);
    onPick(id);
  }

  function close() {
    setNaming(false);
    setName('');
    onClose();
  }

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={close} onDismiss={onDismiss}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' }} onPress={close} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {/* Same fixed bottom space as the app's menus (insets read outside the Modal). */}
        <View style={{ backgroundColor: colors.surface, borderTopLeftRadius: 16, borderTopRightRadius: 16, maxHeight: 520, paddingBottom: sheetBottom(insets.bottom) }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', padding: 16, paddingBottom: 8 }}>
            <Text style={[styles.h2, { flex: 1 }]}>{naming ? 'New binder' : title}</Text>
            <Pressable onPress={close} hitSlop={10}>
              <Text style={{ color: colors.muted, fontWeight: '600' }}>Cancel</Text>
            </Pressable>
          </View>
          {naming ? (
            <View style={{ padding: 16, paddingTop: 4, gap: 12 }}>
              <Input value={name} onChangeText={setName} placeholder="e.g. Jujutsu Kaisen binder" autoFocus onSubmitEditing={create} returnKeyType="done" />
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Button title="Back" kind="ghost" onPress={() => setNaming(false)} style={{ flex: 1 }} />
                <Button title="Create" onPress={create} disabled={!name.trim()} style={{ flex: 1 }} />
              </View>
            </View>
          ) : (
          <FlatList
            data={binders.filter((b) => b.id !== excludeId)}
            keyExtractor={(b) => b.id}
            renderItem={({ item }) => (
              <Pressable onPress={() => onPick(item.id)} style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surface2 }]}>
                <Text style={[styles.name, { flex: 1 }]}>
                  {item.name}
                </Text>
                <Text style={styles.muted}>{counts[item.id] ?? 0}</Text>
                <Text style={{ color: colors.accent, fontWeight: '800', width: 24, textAlign: 'right' }}>{item.id === selectedId ? '✓' : ''}</Text>
              </Pressable>
            )}
            ListFooterComponent={
              <Pressable onPress={() => setNaming(true)} style={({ pressed }) => [styles.row, { paddingVertical: 14 }, pressed && { backgroundColor: colors.surface2 }]}>
                <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 16 }}>＋  New Binder</Text>
              </Pressable>
            }
          />
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
