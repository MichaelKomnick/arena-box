import { router, Stack, useLocalSearchParams } from 'expo-router';
import { nav } from '../../../../src/nav';
import React from 'react';
import { Text, View } from 'react-native';
import { CollectionList } from '../../../../src/components/CollectionList';
import { useBinderSettings } from '../../../../src/components/ItemSettings';
import { HistoryButton, SettingsButton, styles } from '../../../../src/components/ui';
import { useStore } from '../../../../src/store/useStore';

/** One binder's cards, or every card when id is "all". */
export default function BinderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const binders = useStore((s) => s.binders);
  /** The binder's settings (the gear); deleting it leaves its screen. */
  const settings = useBinderSettings({ onDeleted: () => router.back() });

  if (id === 'all')
    return (
      <View style={styles.screen}>
        <Stack.Screen options={{ title: 'All cards', headerRight: () => <HistoryButton onPress={() => nav.push('/history')} /> }} />
        <CollectionList emptyText="Your collection is empty. Scan cards or search to add them." />
      </View>
    );

  const binder = binders.find((b) => b.id === id);
  if (!binder) return <Text style={styles.empty}>Binder not found.</Text>;

  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          title: binder.name || 'Binder',
          headerRight: () => (
            <>
              <HistoryButton onPress={() => nav.push(`/history?binderId=${binder.id}`)} />
              <SettingsButton onPress={() => settings.open(binder)} label="Binder settings" />
            </>
          ),
        }}
      />
      {settings.element}
      <CollectionList
        binderId={binder.id}
        emptyText="This binder is empty. Pick it on the Scan tab, or add cards from a card's page."
      />
    </View>
  );
}
