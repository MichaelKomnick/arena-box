import { router, Stack } from 'expo-router';
import React, { useMemo } from 'react';
import { Alert, Pressable, SectionList, Text, View } from 'react-native';
import { CardRow, HeaderButton, styles } from '../src/components/ui';
import { useStore } from '../src/store/useStore';
import { colors, formatPrice } from '../src/theme';
import { byDay, timeLabel } from '../src/time';

/** Every scan, newest first, grouped by day. */
export default function ScanHistoryScreen() {
  const history = useStore((s) => s.scanHistory);
  const cardCache = useStore((s) => s.cardCache);
  const binders = useStore((s) => s.binders);
  const clearScanHistory = useStore((s) => s.clearScanHistory);

  const sections = useMemo(() => byDay(history), [history]);

  function confirmClear() {
    Alert.alert('Clear scan history?', 'This only removes the history list. Cards in your collection and review list stay.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear', style: 'destructive', onPress: clearScanHistory },
    ]);
  }

  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          headerRight: () =>
            history.length ? (
              <HeaderButton title="Clear" danger onPress={confirmClear} />
            ) : null,
        }}
      />
      <SectionList
        sections={sections}
        keyExtractor={(e) => e.id}
        stickySectionHeadersEnabled
        renderSectionHeader={({ section }) => (
          <View style={{ backgroundColor: colors.bg, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6, flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={styles.h2}>{section.title}</Text>
            <Text style={styles.muted}>{section.count} scans</Text>
          </View>
        )}
        renderItem={({ item }) => {
          const card = cardCache[item.cardId];
          const where = item.queued ? 'Review list' : binders.find((b) => b.id === item.binderId)?.name ?? 'Deleted binder';
          if (!card) return null;
          return (
            <CardRow
              card={card}
              onPress={() => router.push(`/card/${card.id}`)}
              right={
                <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
                  <Text style={[styles.muted, item.queued && { color: colors.warn }]}>
                    {item.queued ? '⧗ ' : '📁 '}
                    {where}
                  </Text>
                  <Text style={styles.text}>{timeLabel(item.at)}</Text>
                </View>
              }
            />
          );
        }}
        ListEmptyComponent={<Text style={styles.empty}>No scans yet. Cards you scan will show up here with the time they were scanned.</Text>}
      />
    </View>
  );
}
