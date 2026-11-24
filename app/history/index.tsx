import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useMemo } from 'react';
import {Pressable, SectionList, Text, View} from 'react-native';
import { CardImage, HeaderButton, styles } from '../../src/components/ui';
import { HISTORY_DAYS, HistoryEntry, touchesBinder, touchesDeck } from '../../src/store/history';
import { useStore } from '../../src/store/useStore';
import { colors } from '../../src/theme';
import { byDay, timeLabel } from '../../src/time';
import { showMenu } from '../../src/components/AppMenu';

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
        renderSectionHeader={({ section }) => (
          <View style={{ backgroundColor: colors.bg, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6, flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={styles.h2}>{section.title}</Text>
            <Text style={styles.muted}>
              {section.count} {section.count === 1 ? 'change' : 'changes'}
            </Text>
          </View>
        )}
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
function firstCard(e: HistoryEntry, cardCache: Record<string, any>) {
  const id = e.cards[0]?.cardId ?? e.deckCards[0]?.cardId;
  return id ? cardCache[id] : undefined;
}

function HistoryRow({ entry, card }: { entry: HistoryEntry; card?: any }) {
  const glyph = entry.decks.length || entry.deckCards.length ? 'layers-outline' : 'folder-open-outline';
  return (
    <Pressable onPress={() => router.push(`/history/${entry.id}`)} style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surface2 }]}>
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
