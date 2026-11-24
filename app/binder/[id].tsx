import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { BinderPicker } from '../../src/components/BinderPicker';
import { askAboutBinderCards, BinderCardsChoice, binderContents } from '../../src/components/binderCards';
import { CollectionList } from '../../src/components/CollectionList';
import { NamePrompt } from '../../src/components/NamePrompt';
import { HistoryButton, SettingsButton, styles } from '../../src/components/ui';
import { DEFAULT_BINDER_ID, useStore } from '../../src/store/useStore';
import { showMenu } from '../../src/components/AppMenu';

/** One binder's cards, or every card when id is "all". */
export default function BinderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const binders = useStore((s) => s.binders);
  const renameBinder = useStore((s) => s.renameBinder);
  const deleteBinder = useStore((s) => s.deleteBinder);
  const collection = useStore((s) => s.collection);
  /** Picking the binder to move this binder's cards into before deleting it. */
  const [movingOut, setMovingOut] = useState(false);
  const [renaming, setRenaming] = useState(false);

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

  /** Delete the binder, doing this with its cards, and leave its screen. */
  const finish = (cards?: BinderCardsChoice) => {
    deleteBinder(binder!.id, cards);
    router.back();
  };

  /** Ask before deleting; with cards in it, ask what happens to them. */
  function confirmDelete() {
    if (!cardCount) {
      return showMenu(`Delete "${binder!.name}"?`, 'This binder is empty.', [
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

  /** Binder settings, behind the header's gear (same as a deck's). Unsorted can't be deleted. */
  function openSettings() {
    showMenu('', undefined, [ // no title: the binder's name is in the header behind
      { text: 'Change Name', onPress: () => setRenaming(true) },
      { text: 'View History', onPress: () => router.push(`/history?binderId=${binder!.id}`) },
      ...(isDefault ? [] : [{ text: 'Delete Binder', style: 'destructive' as const, onPress: confirmDelete }]),
      { text: 'Cancel', style: 'cancel' as const },
    ]);
  }

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: binder.name || 'Binder', headerRight: () => <SettingsButton onPress={openSettings} label="Binder settings" /> }} />
      <NamePrompt
        visible={renaming}
        title="Binder Name"
        placeholder="Binder name"
        confirmLabel="Save"
        initial={binder.name}
        onSubmit={(name) => {
          renameBinder(binder.id, name);
          setRenaming(false);
        }}
        onClose={() => setRenaming(false)}
      />
      <CollectionList
        binderId={binder.id}
        emptyText="This binder is empty. Pick it on the Scan tab, or add cards from a card's page."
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
