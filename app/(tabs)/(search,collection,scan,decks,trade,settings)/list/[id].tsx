import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { nav } from '../../../../src/nav';
import { openCard } from '../../../../src/cardSequence';
import { ListControls, useFilteredRows } from '../../../../src/components/ListFilter';
import { useListSettings } from '../../../../src/components/ItemSettings';
import { BarList, CardRow, CardRowGroup, cardRows, ColorDots, Segmented, SettingsButton, Stepper, styles, useCardColumns } from '../../../../src/components/ui';
import type { RowAccess } from '../../../../src/filters';
import { joinNames, missingByDeck, missingCards, missingPrintings } from '../../../../src/lists/missing';
import { inScreenOrder } from '../../../../src/store/arrange';
import { useStore } from '../../../../src/store/useStore';
import { plural } from '../../../../src/textFormat';
import { colors } from '../../../../src/theme';
import type { Card } from '../../../../src/types';

/**
 * A card on the list: how many (your lists), or how many are missing (the automatic ones: of every
 * deck that needs it, or, By Deck, of one deck).
 */
type Row = { card: Card; missing?: number; decks?: string[]; deckId?: string; n?: number };
/** What the list shows, in order: a deck's heading (By Deck), or a row of cards. */
type Item = { deckId: string } | { cards: Row[] };

/** The automatic lists' view: By Deck (default) or All Cards, kept while the app is open. */
type View_ = 'deck' | 'all';
const lastView: Record<string, View_> = {};
/** Deck groups collapsed in By Deck, per list, kept while the app is open (all expanded at first). */
const lastCollapsed: Record<string, string[]> = {};
/** How the filters read a row. */
const ACCESS: RowAccess<Row> = { card: (r) => r.card };
/** The automatic lists also sort by Amount Missing. */
const MISSING_ACCESS: RowAccess<Row> = { ...ACCESS, missing: (r) => r.missing ?? 0 };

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
  const { decks, cardCache, collection, lists, addToList, folders } = useStore();
  const [view, setView] = useState<View_>(lastView[id] ?? 'deck');
  const byDeck = !!AUTO[id] && view === 'deck';
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set(lastCollapsed[id] ?? []));
  /** Expand or collapse a deck's group. */
  const toggle = (deckId: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(deckId)) next.delete(deckId);
      else next.add(deckId);
      lastCollapsed[id] = [...next];
      return next;
    });
  const columns = useCardColumns();
  /** Your own list's settings (the gear); deleting it leaves its screen. */
  const settings = useListSettings({ onDeleted: () => router.back() });
  const auto = AUTO[id];
  const own = lists.find((l) => l.id === id);

  const all: Row[] = useMemo(() => {
    const kind = id === 'missing-cards' ? 'cards' : 'printings';
    if (AUTO[id] && view === 'deck') {
      // Each deck's missing cards, decks in the Decks screen's order.
      return missingByDeck(kind, inScreenOrder(decks, folders, 'deck'), cardCache, collection).flatMap((d) =>
        d.rows.map((r) => ({ card: r.card, missing: r.missing, deckId: d.deck.id }))
      );
    }
    if (AUTO[id]) {
      const rows = kind === 'cards' ? missingCards(decks, cardCache, collection) : missingPrintings(decks, cardCache, collection);
      return rows.map((r) => ({ card: r.card, missing: r.needed - r.have, decks: r.decks }));
    }
    return Object.entries(own?.cards ?? {})
      .filter(([cid]) => cardCache[cid])
      .map(([cid, n]) => ({ card: cardCache[cid], n }));
  }, [id, view, decks, folders, cardCache, collection, own]);
  // Same filters and sort as other card lists (kept per kind of list while the app is open).
  const filterKey = auto ? id : 'myList';
  const rows = useFilteredRows(filterKey, all, auto ? MISSING_ACCESS : ACCESS);

  /** The list's items: By Deck, each deck's heading then its cards; otherwise just the cards. */
  const items: Item[] = useMemo(() => {
    if (!byDeck) return cardRows(rows, columns).map((cards) => ({ cards }));
    const out: Item[] = [];
    const order = [...new Set(rows.map((r) => r.deckId!))];
    for (const deckId of order) {
      out.push({ deckId });
      if (collapsed.has(deckId)) continue;
      for (const cards of cardRows(rows.filter((r) => r.deckId === deckId), columns)) out.push({ cards });
    }
    return out;
  }, [byDeck, rows, columns, collapsed]);

  // A card's page swipes through the cards shown, in order (not those in collapsed decks).
  const shown = useMemo(() => (byDeck ? rows.filter((r) => !collapsed.has(r.deckId!)) : rows), [byDeck, rows, collapsed]);
  const ids = useMemo(() => shown.map((r) => r.card.id), [shown]);

  if (!auto && !own) return <Text style={styles.empty}>List not found.</Text>;
  const title = auto?.title ?? own!.name;
  const leftOut = decks.filter((d) => d.notInMissing).map((d) => d.name);
  const missingIn = (deckId: string) => rows.filter((r) => r.deckId === deckId).reduce((a, r) => a + (r.missing ?? 0), 0);

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title, headerRight: own ? () => <SettingsButton onPress={() => settings.open(own)} label="List settings" /> : undefined }} />
      {settings.element}
      <BarList
        data={items}
        keyExtractor={(item) => ('deckId' in item ? `deck:${item.deckId}` : item.cards.map((r) => `${r.deckId ?? ''}:${r.card.id}`).join('|'))}
        header={
          <View style={{ padding: 12, paddingBottom: 2, gap: 10 }}>
            <View style={{ backgroundColor: colors.surface, borderRadius: 12, padding: 12, borderLeftWidth: 4, borderLeftColor: colors.warn }}>
              <Text style={[styles.text, { fontWeight: '700' }]}>This list doesn't count toward your collection.</Text>
              <Text style={styles.muted}>{auto ? auto.about : "Add cards from a card's page with Add To List."}</Text>
            </View>
            {auto ? (
              <Segmented
                options={[
                  { key: 'deck', label: 'By Deck' },
                  { key: 'all', label: 'All Cards' },
                ]}
                value={view}
                onChange={(v) => {
                  lastView[id] = v;
                  setView(v);
                }}
              />
            ) : null}
          </View>
        }
        bar={
          <>
            <Text style={[styles.muted, { flex: 1, marginLeft: 4 }]}>
              {rows.length === all.length ? plural(all.length, 'card') : `${rows.length} of ${plural(all.length, 'card')}`}
            </Text>
            <ListControls list={filterKey} rows={all} access={auto ? MISSING_ACCESS : ACCESS} hide={['recent']} />
          </>
        }
        renderItem={({ item }) => {
          if ('deckId' in item) {
            const deck = decks.find((d) => d.id === item.deckId);
            if (!deck) return null;
            const n = missingIn(deck.id);
            const open = !collapsed.has(deck.id);
            return (
              // A deck's heading (By Deck): tap to expand or collapse its cards; Open Deck goes to the deck.
              <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 12, paddingBottom: 6, gap: 12, borderTopWidth: 1, borderTopColor: colors.border }}>
                <Pressable
                  onPress={() => toggle(deck.id)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: open }}
                  accessibilityLabel={`${deck.name}, ${n} missing`}
                  accessibilityHint={open ? 'Hides its cards' : 'Shows its cards'}
                  hitSlop={6}
                  style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}
                >
                  <Ionicons name={open ? 'chevron-down' : 'chevron-forward'} size={18} color={colors.muted} />
                  <View style={{ flexShrink: 1, gap: 2 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <Text style={[styles.h2, { flexShrink: 1 }]}>{deck.name}</Text>
                      <ColorDots names={deck.colors ?? []} size={12} />
                    </View>
                    <Text style={[styles.muted, { color: colors.bad, fontWeight: '700' }]}>{n} missing</Text>
                  </View>
                </Pressable>
                <Pressable onPress={() => nav.push(`/deck/${deck.id}`)} accessibilityRole="button" hitSlop={8}>
                  <Text style={{ color: colors.accent, fontWeight: '600' }}>Open Deck ›</Text>
                </Pressable>
              </View>
            );
          }
          return (
          <CardRowGroup columns={columns}
            items={item.cards}
            render={(item) => (
              <CardRow
                card={item.card}
                onPress={() => openCard(ids, shown.indexOf(item))}
                detail={
                  item.missing != null ? (
                    <View style={{ marginTop: 2 }}>
                      <Text style={[styles.text, { fontWeight: '800', color: colors.bad }]}>Missing {item.missing}</Text>
                      {item.decks ? <Text style={styles.muted}>Needed in {joinNames(item.decks)}</Text> : null}
                    </View>
                  ) : null
                }
                right={own ? <Stepper value={item.n ?? 0} onChange={(v) => addToList(own.id, item.card.id, v - (item.n ?? 0))} /> : undefined}
              />
            )}
          />
          );
        }}
        footer={
          auto && leftOut.length ? (
            <Text style={[styles.muted, { padding: 16 }]}>
              Left out: {joinNames(leftOut)}. Change this in a deck's settings (⚙).
            </Text>
          ) : undefined
        }
        empty={
          <Text style={styles.empty}>
            {all.length ? 'No cards match the filters.' : auto ? 'Nothing missing: your decks have every card they need.' : "This list is empty. Open a card and tap Add To List."}
          </Text>
        }
      />
    </View>
  );
}
