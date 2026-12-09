import { Ionicons } from '@expo/vector-icons';
import { nav } from '../../../../src/nav';
import { Stack, useLocalSearchParams } from 'expo-router';
import React, { useMemo } from 'react';
import { Pressable, SectionList, Text, View } from 'react-native';
import { CardImage, DayHeader, HeaderButton, styles } from '../../../../src/components/ui';
import { HISTORY_DAYS, HistoryEntry, touchesBinder, touchesDeck } from '../../../../src/store/history';
import { useStore } from '../../../../src/store/useStore';
import { plural } from '../../../../src/textFormat';
import { colors } from '../../../../src/theme';
import { byDay, timeLabel } from '../../../../src/time';
import type { Card } from '../../../../src/types';
import { showMenu } from '../../../../src/components/AppMenu';

/**
 * Change history, newest first, grouped by day (same layout as Scan History). Everything, or
 * only one binder's (?binderId=) or one deck's (?deckId=) changes. Tap a change to see it and undo it.
 */
export default function HistoryScreen() {
  const { binderId, deckId } = useLocalSearchParams<{ binderId?: string; deckId?: string }>();
  const history = useStore((s) => s.changeHistory);
  const cardCache = useStore((s) => s.cardCache);
  const binders = useStore((s) => s.binders);
  const decks = useStore((s) => s.decks);
  const clearChangeHistory = useStore((s) => s.clearChangeHistory);

  const shown = useMemo(
    () => history.filter((e) => (binderId ? touchesBinder(e, binderId) : deckId ? touchesDeck(e, deckId) : true)),
    [history, binderId, deckId]
  );
  const sections = useMemo(() => byDay(shown), [shown]);
  const scopeName = binderId ? binders.find((b) => b.id === binderId)?.name : deckId ? decks.find((d) => d.id === deckId)?.name : undefined;
  const filtered = !!(binderId || deckId);

  function confirmClear() {
    showMenu('Clear change history?', "This only removes the history list. Your cards and decks stay as they are, but these changes can't be undone anymore.", [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear', style: 'destructive', onPress: clearChangeHistory },
    ]);
  }

  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          title: filtered && scopeName ? `${scopeName} History` : 'History',
          headerRight: () =>
            !filtered && history.length ? (
              <HeaderButton title="Clear" danger onPress={confirmClear} />
            ) : null,
        }}
      />
      <SectionList
        sections={sections}
        keyExtractor={(e) => e.id}
        stickySectionHeadersEnabled
        ListHeaderComponent={
          <Text style={[styles.muted, { paddingHorizontal: 16, paddingTop: 12, lineHeight: 19 }]}>
            {filtered ? `Changes to ${scopeName ?? (binderId ? 'this binder' : 'this deck')}` : 'Changes to your collection and decks'} from the last {HISTORY_DAYS} days. Tap a change to see it or undo it.
          </Text>
        }
        renderSectionHeader={({ section }) => <DayHeader title={section.title} count={plural(section.count, 'change')} />}
        renderItem={({ item }) => <HistoryRow entry={item} card={firstCard(item, cardCache)} />}
        ListEmptyComponent={
          <Text style={styles.empty}>
            No changes yet. Adding, removing and moving cards, and changes to {filtered ? (binderId ? 'this binder' : 'this deck') : 'binders and decks'}, show up here so you can undo them.
          </Text>
        }
      />
    </View>
  );
}

/** The card shown on a row: the first card the change touched. */
function firstCard(e: HistoryEntry, cardCache: Record<string, Card>) {
  const id = e.cards[0]?.cardId ?? e.deckCards[0]?.cardId;
  return id ? cardCache[id] : undefined;
}

/** One change: its first card (or an icon), what happened and when. */
function HistoryRow({ entry, card }: { entry: HistoryEntry; card?: Card }) {
  const glyph = entry.decks.length || entry.deckCards.length ? 'layers-outline' : 'folder-open-outline';
  return (
    <Pressable onPress={() => nav.push(`/history/${entry.id}`)} style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surface2 }]}>
      {card ? (
        <CardImage card={card} width={56} />
      ) : (
        <View style={{ width: 56, alignItems: 'center' }}>
          <Ionicons name={glyph} size={28} color={colors.muted} />
        </View>
      )}
      <View style={{ flex: 1, marginLeft: 12 }}>
        <Text style={styles.name}>{entry.title}</Text>
        {entry.undoneBy ? <Text style={[styles.muted, { color: colors.warn }]}>↶ Undone</Text> : null}
      </View>
      <View style={{ alignItems: 'flex-end', marginLeft: 8 }}>
        <Text style={styles.text}>{timeLabel(entry.at)}</Text>
      </View>
    </Pressable>
  );
}
