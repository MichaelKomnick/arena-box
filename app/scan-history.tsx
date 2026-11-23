import { router, Stack } from 'expo-router';
import React, { useMemo } from 'react';
import {Pressable, SectionList, Text, View} from 'react-native';
import { CardRow, CardRowGroup, cardRows, HeaderButton, LayoutToggle, styles, useCardLayout } from '../src/components/ui';
import { useStore } from '../src/store/useStore';
import { openCard } from '../src/cardSequence';
import { colors, formatPrice } from '../src/theme';
import { byDay, timeLabel } from '../src/time';
import { showMenu } from '../src/components/AppMenu';

/** Every scan, newest first, grouped by day. */
export default function ScanHistoryScreen() {
  const history = useStore((s) => s.scanHistory);
  const cardCache = useStore((s) => s.cardCache);
  const binders = useStore((s) => s.binders);
  const clearScanHistory = useStore((s) => s.clearScanHistory);

  const layout = useCardLayout();
  // Scans in the order shown: a card's page swipes through these.
  const shownScans = useMemo(() => history.filter((e) => cardCache[e.cardId]), [history, cardCache]);
  // Scans of cards still in the catalog, by day, in the chosen layout (two per row in Grid).
  const sections = useMemo(
    () => byDay(history.filter((e) => cardCache[e.cardId])).map((sec) => ({ ...sec, data: cardRows(sec.data, layout) })),
    [history, cardCache, layout]
  );

  function confirmClear() {
    showMenu('Clear scan history?', 'This only removes the history list. Cards in your collection and review list stay.', [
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
        keyExtractor={(row) => row.map((e) => e.id).join('|')}
        stickySectionHeadersEnabled
        ListHeaderComponent={
          history.length ? (
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: 16, paddingTop: 12 }}>
              <LayoutToggle />
            </View>
          ) : null
        }
        renderSectionHeader={({ section }) => (
          <View style={{ backgroundColor: colors.bg, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6, flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={styles.h2}>{section.title}</Text>
            <Text style={styles.muted}>{section.count} scans</Text>
          </View>
        )}
        renderItem={({ item: row }) => (
          <CardRowGroup
            items={row}
            render={(item) => {
          const card = cardCache[item.cardId];
          const where = item.queued ? 'Review list' : binders.find((b) => b.id === item.binderId)?.name ?? 'Deleted binder';
          if (!card) return null;
          return (
            <CardRow
              card={card}
              onPress={() => openCard(shownScans.map((e) => e.cardId), shownScans.indexOf(item))}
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
          />
        )}
        ListEmptyComponent={<Text style={styles.empty}>No scans yet. Cards you scan will show up here with the time they were scanned.</Text>}
      />
    </View>
  );
}
