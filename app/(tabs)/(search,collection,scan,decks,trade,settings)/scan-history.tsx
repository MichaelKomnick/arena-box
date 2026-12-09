import { Stack } from 'expo-router';
import React, { useMemo } from 'react';
import { SectionList, Text, View } from 'react-native';
import { openCard } from '../../../src/cardSequence';
import { showMenu } from '../../../src/components/AppMenu';
import { CardRow, CardRowGroup, cardRows, DayHeader, HeaderButton, LayoutHeaderButton, styles, useCardColumns } from '../../../src/components/ui';
import { useStore } from '../../../src/store/useStore';
import { plural } from '../../../src/textFormat';
import { colors } from '../../../src/theme';
import { byDay, timeLabel } from '../../../src/time';

/** Every scan, newest first, grouped by day. */
export default function ScanHistoryScreen() {
  const history = useStore((s) => s.scanHistory);
  const cardCache = useStore((s) => s.cardCache);
  const binders = useStore((s) => s.binders);
  const clearScanHistory = useStore((s) => s.clearScanHistory);

  const columns = useCardColumns();
  // Scans of cards still in the catalog, in the order shown: a card's page swipes through these.
  const shownScans = useMemo(() => history.filter((e) => cardCache[e.cardId]), [history, cardCache]);
  // By day, in the chosen layout (several per row in Grid).
  const sections = useMemo(() => byDay(shownScans).map((sec) => ({ ...sec, data: cardRows(sec.data, columns) })), [shownScans, columns]);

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
          // List/Grid sits up here so it stays in reach (the day headers stick to the top while scrolling).
          headerRight: () =>
            history.length ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
                <LayoutHeaderButton />
                <HeaderButton title="Clear" danger onPress={confirmClear} />
              </View>
            ) : null,
        }}
      />
      <SectionList
        sections={sections}
        keyExtractor={(row) => row.map((e) => e.id).join('|')}
        stickySectionHeadersEnabled
        renderSectionHeader={({ section }) => <DayHeader title={section.title} count={plural(section.count, 'scan')} />}
        renderItem={({ item: row }) => (
          <CardRowGroup columns={columns}
            items={row}
            render={(item) => (
              <CardRow
                card={cardCache[item.cardId]}
                onPress={() => openCard(shownScans.map((e) => e.cardId), shownScans.indexOf(item))}
                right={
                  <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 12 }}>
                    <Text style={[styles.muted, item.queued && { color: colors.warn }]}>
                      {item.queued ? '⧗ Review list' : `📁 ${binders.find((b) => b.id === item.binderId)?.name ?? 'Deleted binder'}`}
                    </Text>
                    <Text style={styles.text}>{timeLabel(item.at)}</Text>
                  </View>
                }
              />
            )}
          />
        )}
        ListEmptyComponent={<Text style={styles.empty}>No scans yet. Cards you scan will show up here with the time they were scanned.</Text>}
      />
    </View>
  );
}
