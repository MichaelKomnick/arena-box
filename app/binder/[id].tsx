import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { BinderPicker } from '../../src/components/BinderPicker';
import { askAboutBinderCards, binderContents } from '../../src/components/binderCards';
import { Alert, Text, View } from 'react-native';
import { CollectionList } from '../../src/components/CollectionList';
import { Button, HistoryButton, Input, styles } from '../../src/components/ui';
import { DEFAULT_BINDER_ID, useStore } from '../../src/store/useStore';

/** One binder's cards, or every card when id is "all". */
export default function BinderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const binders = useStore((s) => s.binders);
  const renameBinder = useStore((s) => s.renameBinder);
  const deleteBinder = useStore((s) => s.deleteBinder);
  const collection = useStore((s) => s.collection);
  /** Picking the binder to move this binder's cards into before deleting it. */
  const [movingOut, setMovingOut] = useState(false);

  if (id === 'all')
    return (
      <View style={styles.screen}>
        <Stack.Screen options={{ title: 'All cards', headerRight: () => <HistoryButton onPress={() => router.push('/history')} /> }} />
        <CollectionList emptyText="Your collection is empty. Scan cards or search to add them." />
      </View>
    );

  const binder = binders.find((b) => b.id === id);
  if (!binder) return <Text style={styles.empty}>Binder not found.</Text>;
  const isDefault = binder.id === DEFAULT_BINDER_ID;

  // Cards and copies in this binder, for the delete prompts.
  const { cardCount, what } = binderContents(collection, binder.id);

  const finish = (cards?: { moveTo?: string; deleteCards?: boolean }) => {
    deleteBinder(binder!.id, cards);
    router.back();
  };

  function confirmDelete() {
    if (!cardCount) {
      return Alert.alert(`Delete "${binder!.name}"?`, 'This binder is empty.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete Binder', style: 'destructive', onPress: () => finish() },
      ]);
    }
    askAboutBinderCards({
      title: `Delete "${binder!.name}"?`,
      binderName: binder!.name,
      what,
      onChoose: finish,
      onPickOther: () => setMovingOut(true),
    });
  }

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: binder.name || 'Binder', headerRight: () => <HistoryButton onPress={() => router.push(`/history?binderId=${binder.id}`)} /> }} />
      <CollectionList
        binderId={binder.id}
        emptyText="This binder is empty. Pick it on the Scan tab, or add cards from a card's page."
        header={
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Input
              value={binder.name}
              onChangeText={(t) => renameBinder(binder.id, t)}
              onEndEditing={() => !binder.name.trim() && renameBinder(binder.id, isDefault ? 'Unsorted' : 'Binder')}
              placeholder="Binder name"
              style={{ flex: 1 }}
            />
            {!isDefault && <Button title="Delete this Binder" kind="danger" onPress={confirmDelete} />}
          </View>
        }
      />
      <BinderPicker
        visible={movingOut}
        title={`Move ${what} to…`}
        excludeId={binder.id}
        onPick={(to) => {
          setMovingOut(false);
          finish({ moveTo: to });
        }}
        onClose={() => setMovingOut(false)}
      />
    </View>
  );
}
