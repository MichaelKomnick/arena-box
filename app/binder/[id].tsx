import { router, Stack, useLocalSearchParams } from 'expo-router';
import React from 'react';
import { Alert, Text, View } from 'react-native';
import { CollectionList } from '../../src/components/CollectionList';
import { Button, Input, styles } from '../../src/components/ui';
import { DEFAULT_BINDER_ID, useStore } from '../../src/store/useStore';

/** One binder's cards, or every card when id is "all". */
export default function BinderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const binders = useStore((s) => s.binders);
  const renameBinder = useStore((s) => s.renameBinder);
  const deleteBinder = useStore((s) => s.deleteBinder);

  if (id === 'all')
    return (
      <View style={styles.screen}>
        <Stack.Screen options={{ title: 'All cards' }} />
        <CollectionList emptyText="Your collection is empty. Scan cards or search to add them." />
      </View>
    );

  const binder = binders.find((b) => b.id === id);
  if (!binder) return <Text style={styles.empty}>Binder not found.</Text>;
  const isDefault = binder.id === DEFAULT_BINDER_ID;

  function confirmDelete() {
    Alert.alert(`Delete "${binder!.name}"?`, 'Its cards will move to Unsorted. Nothing is removed from your collection.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete Binder', style: 'destructive', onPress: () => (deleteBinder(binder!.id), router.back()) },
    ]);
  }

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: binder.name || 'Binder' }} />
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
    </View>
  );
}
