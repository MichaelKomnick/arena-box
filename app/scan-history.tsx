import { router, Stack } from 'expo-router';
import React, { useMemo } from 'react';
import { Alert, Pressable, SectionList, Text, View } from 'react-native';
import { CardImage, styles } from '../src/components/ui';
import { useStore } from '../src/store/useStore';
import { colors, formatPrice } from '../src/theme';
import type { ScanLogEntry } from '../src/types';

function dayLabel(at: number) {
  const d = new Date(at);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
}

const timeLabel = (at: number) => new Date(at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

/** Every scan, newest first, grouped by day. */
export default function ScanHistoryScreen() {
  const history = useStore((s) => s.scanHistory);
  const cardCache = useStore((s) => s.cardCache);
  const binders = useStore((s) => s.binders);
  const clearScanHistory = useStore((s) => s.clearScanHistory);

  const sections = useMemo(() => {
    const out: { title: string; count: number; data: ScanLogEntry[] }[] = [];
    for (const e of history) {
      const title = dayLabel(e.at);
      let sec = out[out.length - 1];
      if (!sec || sec.title !== title) out.push((sec = { title, count: 0, data: [] }));
      sec.data.push(e);
      sec.count += 1;
    }
    return out;
  }, [history]);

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
              <Pressable onPress={confirmClear} hitSlop={10}>
                <Text style={{ color: colors.bad, fontWeight: '600', fontSize: 16 }}>Clear</Text>
              </Pressable>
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
          return (
            <Pressable
              onPress={() => card && router.push(`/card/${card.id}`)}
              style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surface2 }]}
            >
              <CardImage card={card} width={34} />
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={styles.name} numberOfLines={1}>
                  {card?.name ?? 'Unknown card'}
                </Text>
                <Text style={styles.muted} numberOfLines={1}>
                  {card?.number ?? ''} {card?.marketPrice != null ? `· ${formatPrice(card.marketPrice)}` : ''}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end', marginLeft: 8, maxWidth: 130 }}>
                <Text style={styles.text}>{timeLabel(item.at)}</Text>
                <Text style={[styles.muted, item.queued && { color: colors.warn }]} numberOfLines={1}>
                  {item.queued ? '⧗ ' : '📁 '}
                  {where}
                </Text>
              </View>
            </Pressable>
          );
        }}
        ListEmptyComponent={<Text style={styles.empty}>No scans yet. Cards you scan will show up here with the time they were scanned.</Text>}
      />
    </View>
  );
}
