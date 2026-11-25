import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { FlatList, Text, View } from 'react-native';
import { openCard } from '../../src/cardSequence';
import { ListControls, useFilteredRows } from '../../src/components/ListFilter';
import { NamePrompt } from '../../src/components/NamePrompt';
import { CardRow, CardRowGroup, cardRows, SettingsButton, Stepper, styles, useCardColumns } from '../../src/components/ui';
import type { RowAccess } from '../../src/filters';
import { joinNames, missingCards, missingPrintings } from '../../src/lists/missing';
import { useStore } from '../../src/store/useStore';
import { plural } from '../../src/textFormat';
import { colors } from '../../src/theme';
import type { Card } from '../../src/types';
import { showMenu } from '../../src/components/AppMenu';

/** A card on the list: how many (your lists), or how many you have and need (the automatic ones). */
type Row = { card: Card; have?: number; needed?: number; decks?: string[]; n?: number };
/** How the filters read a row. */
const ACCESS: RowAccess<Row> = { card: (r) => r.card };

/** The automatic lists, by id. */
const AUTO: Record<string, { title: string; about: string }> = {
  'missing-cards': {
    title: 'Missing Cards',
    about: "Cards your decks need that you don't have enough of in any printing. Copies in your binders and in those decks count; copies in other decks are in use. Updates as your collection and decks change.",
  },
  'missing-printings': {
    title: 'Missing Alternate Printings',
    about: "Printings your decks ask for (like an SR★★) that you don't have enough of; other printings standing in don't count here. Updates as your collection and decks change.",
  },
};

/** A list: one of the two automatic lists of what your decks are missing, or a list you made. */
export default function ListScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { decks, cardCache, collection, lists, addToList, renameList, deleteList } = useStore();
  const columns = useCardColumns();
  const [renaming, setRenaming] = useState(false);
  const auto = AUTO[id];
  const own = lists.find((l) => l.id === id);

  const all: Row[] = useMemo(() => {
    if (id === 'missing-cards') return missingCards(decks, cardCache, collection);
    if (id === 'missing-printings') return missingPrintings(decks, cardCache, collection);
    return Object.entries(own?.cards ?? {})
      .filter(([cid]) => cardCache[cid])
      .map(([cid, n]) => ({ card: cardCache[cid], n }));
  }, [id, decks, cardCache, collection, own]);
  // Same filters and sort as other card lists (kept per kind of list while the app is open).
  const filterKey = auto ? id : 'myList';
  const rows = useFilteredRows(filterKey, all, ACCESS);
  const ids = useMemo(() => rows.map((r) => r.card.id), [rows]);

  if (!auto && !own) return <Text style={styles.empty}>List not found.</Text>;
  const title = auto?.title ?? own!.name;

  /** Your own list's settings (the header's gear). */
  function openSettings() {
    showMenu('', undefined, [ // no title: the list's name is in the header behind
      { text: 'Change Name', onPress: () => setRenaming(true) },
      {
        text: 'Delete List',
        style: 'destructive',
        onPress: () =>
          showMenu(`Delete "${own!.name}"?`, "Only the list goes; your collection and decks don't change.", [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Delete List', style: 'destructive', onPress: () => (deleteList(own!.id), router.back()) },
          ]),
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title, headerRight: own ? () => <SettingsButton onPress={openSettings} label="List settings" /> : undefined }} />
      {own ? (
        <NamePrompt
          visible={renaming}
          title="List Name"
          placeholder="List name"
          confirmLabel="Save"
          initial={own.name}
          onSubmit={(name) => (renameList(own.id, name), setRenaming(false))}
          onClose={() => setRenaming(false)}
        />
      ) : null}
      <FlatList
        data={cardRows(rows, columns)}
        keyExtractor={(row) => row.map((r) => r.card.id).join('|')}
        ListHeaderComponent={
          <View style={{ padding: 12, gap: 10 }}>
            <View style={{ backgroundColor: colors.surface, borderRadius: 12, padding: 12, borderLeftWidth: 4, borderLeftColor: colors.warn }}>
              <Text style={[styles.text, { fontWeight: '700' }]}>This list doesn't count toward your collection.</Text>
              <Text style={styles.muted}>{auto ? auto.about : "Add cards from a card's page with Add To List."}</Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Text style={[styles.muted, { flex: 1 }]}>
                {rows.length === all.length ? plural(all.length, 'card') : `${rows.length} of ${plural(all.length, 'card')}`}
              </Text>
              <ListControls list={filterKey} rows={all} access={ACCESS} hide={['recent']} />
            </View>
          </View>
        }
        renderItem={({ item: row }) => (
          <CardRowGroup columns={columns}
            items={row}
            render={(item) => (
              <CardRow
                card={item.card}
                onPress={() => openCard(ids, ids.indexOf(item.card.id))}
                detail={
                  item.needed != null ? (
                    <View style={{ marginTop: 2 }}>
                      <Text style={[styles.text, { fontWeight: '800', color: colors.bad }]}>
                        {item.have}/{item.needed}
                      </Text>
                      <Text style={styles.muted}>Needed in {joinNames(item.decks ?? [])}</Text>
                    </View>
                  ) : null
                }
                right={own ? <Stepper value={item.n ?? 0} onChange={(v) => addToList(own.id, item.card.id, v - (item.n ?? 0))} /> : undefined}
              />
            )}
          />
        )}
        ListEmptyComponent={
          <Text style={styles.empty}>
            {all.length ? 'No cards match the filters.' : auto ? 'Nothing missing: your decks have every card they need.' : "This list is empty. Open a card and tap Add To List."}
          </Text>
        }
      />
    </View>
  );
}
