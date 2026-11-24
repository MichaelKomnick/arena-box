import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import {FlatList, Pressable, StyleSheet, Text, View} from 'react-native';
import { BinderPicker } from './BinderPicker';
import { DEFAULT_BINDER_ID, useStore } from '../store/useStore';
import { deckIdOf, isDeckLocation } from '../deck/copies';
import { openCard } from '../cardSequence';
import { colors, copiesValue, formatPrice, marketValueText, themed } from '../theme';
import type { Card } from '../types';
import { PriceStatus } from './PriceStatus';
import { Button, CardRow, CardRowGroup, cardRows, Input, styles, useCardLayout } from './ui';
import { ListControls, useFilteredRows } from './ListFilter';
import type { RowAccess } from '../filters';
import { showMenu } from './AppMenu';


interface Row {
  card: Card;
  qty: number;
  foilQty: number;
  addedAt: number;
}

/** How the filters read a row; Value sorts by what the copies are worth, Recently Added by date added. */
const ACCESS: RowAccess<Row> = {
  card: (r) => r.card,
  value: (r) => copiesValue(r.card, r.qty, r.foilQty),
  addedAt: (r) => r.addedAt,
};

/** Cards in one binder, or the whole collection when binderId is omitted. */
export function useCollectionRows(binderId?: string): Row[] {
  const collection = useStore((s) => s.collection);
  const cardCache = useStore((s) => s.cardCache);
  return useMemo(() => {
    const out: Row[] = [];
    for (const e of Object.values(collection)) {
      const card = cardCache[e.cardId];
      if (!card) continue;
      const src = binderId ? e.binders[binderId] : e;
      if (!src || src.qty + src.foilQty <= 0) continue;
      out.push({ card, qty: src.qty, foilQty: src.foilQty, addedAt: src.addedAt });
    }
    return out;
  }, [collection, cardCache, binderId]);
}

export function totalsOf(rows: Row[]) {
  let count = 0;
  let value = 0;
  for (const r of rows) {
    const n = r.qty + r.foilQty;
    count += n;
    value += copiesValue(r.card, r.qty, r.foilQty);
  }
  return { count, unique: rows.length, value };
}

export function CollectionList({ binderId, header, emptyText }: { binderId?: string; header?: React.ReactNode; emptyText: string }) {
  const rows = useCollectionRows(binderId);
  const [filter, setFilter] = useState('');
  const layout = useCardLayout();
  // Cards the text box matches, then the remembered filters and sort (name order by default).
  const typed = useMemo(() => {
    const t = filter.trim().toLowerCase();
    return t ? rows.filter((r) => r.card.name.toLowerCase().includes(t) || r.card.number.toLowerCase().includes(t)) : rows;
  }, [rows, filter]);
  const shown = useFilteredRows('binders', typed, ACCESS);

  const binders = useStore((s) => s.binders);
  const collection = useStore((s) => s.collection);
  const adjustCopies = useStore((s) => s.adjustCopies);
  const moveCards = useStore((s) => s.moveCards);
  const removeCards = useStore((s) => s.removeCards);
  const binderName = (id: string) => binders.find((b) => b.id === id)?.name ?? 'Binder';

  /** Selected card ids while selecting (long-press a card to start); null when not selecting. */
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const [moving, setMoving] = useState(false);
  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev ?? []);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const selectedRows = selected ? rows.filter((r) => selected.has(r.card.id)) : [];
  const selectedCopies = selectedRows.reduce((a, r) => a + r.qty + r.foilQty, 0);
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

  function confirmDelete() {
    if (!selected?.size) return;
    const what = `${plural(selected.size, 'card')} (${plural(selectedCopies, 'copy').replace('copys', 'copies')})`;
    showMenu(
      binderId ? `Remove from ${binderName(binderId)}?` : 'Delete from your collection?',
      binderId
        ? `${what} will be removed from this binder and your collection. You can undo this from History.`
        : `${what} will be removed from every binder. You can undo this from History.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            removeCards([...selected], binderId);
            setSelected(null);
          },
        },
      ]
    );
  }

  function moveTo(toId: string) {
    if (selected?.size) moveCards([...selected], toId, binderId);
    setMoving(false);
    setSelected(null);
  }

  /** − / + on a row. In All cards, a card in several binders asks which binder. */
  function change(row: Row, delta: 1 | -1) {
    const apply = (bid: string) => {
      const left = (collection[row.card.id]?.binders[bid]?.qty ?? 0) + (collection[row.card.id]?.binders[bid]?.foilQty ?? 0);
      if (delta < 0 && left <= 1) {
        showMenu(`Remove ${row.card.name}?`, `That was the last copy in ${binderName(bid)}.`, [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Remove', style: 'destructive', onPress: () => adjustCopies(row.card.id, bid, -1) },
        ]);
      } else adjustCopies(row.card.id, bid, delta);
    };
    if (binderId) return apply(binderId);
    // Binders only: copies in decks are changed from the deck.
    const holding = Object.keys(collection[row.card.id]?.binders ?? {}).filter((b) => !isDeckLocation(b));
    if (!holding.length) {
      if (delta > 0) return apply(DEFAULT_BINDER_ID);
      return showMenu('In a deck', `Every ${row.card.name} you own is in a deck. Return it from the deck to change it here.`);
    }
    if (holding.length === 1) return apply(holding[0]);
    showMenu(delta > 0 ? 'Add a copy to which binder?' : 'Remove a copy from which binder?', row.card.name, [
      ...holding.map((bid) => ({ text: `${binderName(bid)} (${(collection[row.card.id]?.binders[bid]?.qty ?? 0) + (collection[row.card.id]?.binders[bid]?.foilQty ?? 0)})`, onPress: () => apply(bid) })),
      { text: 'Cancel', style: 'cancel' as const },
    ]);
  }

  const totals = useMemo(() => totalsOf(rows), [rows]);
  const cardIds = useMemo(() => rows.map((r) => r.card.id), [rows]);


  // Cards in the order shown: a card's page swipes through these.
  const shownIds = shown.map((r) => r.card.id);

  return (
    <View style={styles.screen}>
      {selected ? (
        <View style={cs.selectBar}>
          <Text style={[styles.text, { flex: 1, fontWeight: '700' }]}>{selected.size} selected</Text>
          <Pressable
            onPress={() => setSelected(selected.size === shown.length ? new Set() : new Set(shown.map((r) => r.card.id)))}
            hitSlop={8}
          >
            <Text style={cs.barLink}>{selected.size === shown.length ? 'Select None' : 'Select All'}</Text>
          </Pressable>
          <Pressable onPress={() => setSelected(null)} hitSlop={8}>
            <Text style={[cs.barLink, { color: colors.muted }]}>Cancel</Text>
          </Pressable>
        </View>
      ) : null}
      <FlatList
        style={{ flex: 1 }}
        data={cardRows(shown, layout)}
        keyExtractor={(row) => row.map((r) => r.card.id).join('|')}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View style={{ padding: 12, gap: 10 }}>
            {header}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={styles.text}>
                <Text style={{ fontWeight: '800' }}>{totals.count}</Text> cards · {totals.unique} unique
              </Text>
              <Text style={[styles.text, { color: colors.good, fontWeight: '700' }]}>{marketValueText(totals.value)}</Text>
            </View>
            <PriceStatus cardIds={cardIds} />
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <Input clearable value={filter} onChangeText={setFilter} placeholder="Search these cards" autoCorrect={false} style={{ flex: 1 }} />
              <ListControls list="binders" rows={typed} access={ACCESS} />
            </View>
          </View>
        }
        renderItem={({ item: row }) => (
          <CardRowGroup
            items={row}
            render={(item) => {
          const isSel = !!selected?.has(item.card.id);
          const n = item.qty + item.foilQty;
          return (
            <CardRow
              card={item.card}
              selected={isSel}
              detail={binderId ? null : <InDecks cardId={item.card.id} />}
              onPress={() => (selected ? toggle(item.card.id) : openCard(shownIds, shownIds.indexOf(item.card.id)))}
              onLongPress={() => (selected ? toggle(item.card.id) : setSelected(new Set([item.card.id])))}
              left={
                selected ? (
                  <View style={[cs.bubble, isSel && cs.bubbleOn]} accessibilityRole="checkbox" accessibilityState={{ checked: isSel }}>
                    {isSel ? <Text style={cs.bubbleTick}>✓</Text> : null}
                  </View>
                ) : null
              }
              right={
                selected ? (
                  <Text style={[styles.text, { fontWeight: '700', marginLeft: 8 }]}>×{n}</Text>
                ) : (
                  <View style={cs.stepper}>
                    <Pressable onPress={() => change(item, -1)} hitSlop={8} accessibilityLabel={`Remove a copy of ${item.card.name}`}>
                      <Text style={[cs.step, { color: colors.bad }]}>−</Text>
                    </Pressable>
                    <Text style={cs.count}>{n}</Text>
                    <Pressable onPress={() => change(item, 1)} hitSlop={8} accessibilityLabel={`Add a copy of ${item.card.name}`}>
                      <Text style={[cs.step, { color: colors.good }]}>+</Text>
                    </Pressable>
                  </View>
                )
              }
            />
          );
            }}
          />
        )}
        ListEmptyComponent={<Text style={styles.empty}>{emptyText}</Text>}
      />
      {selected ? (
        <View style={cs.actionBar}>
          <Button title="Move To Binder" kind="ghost" disabled={!selected.size} onPress={() => setMoving(true)} style={{ flex: 1 }} />
          <Button title="Delete Selected Cards" kind="danger" disabled={!selected.size} onPress={confirmDelete} style={{ flex: 1 }} />
        </View>
      ) : null}
      <BinderPicker
        visible={moving}
        title={`Move ${plural(selected?.size ?? 0, 'card')} to…`}
        excludeId={binderId}
        onPick={moveTo}
        onClose={() => setMoving(false)}
      />
    </View>
  );
}

const cs = themed(() => StyleSheet.create({
  selectBar: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  barLink: { color: colors.accent, fontWeight: '700' },
  actionBar: { flexDirection: 'row', gap: 10, padding: 12, paddingBottom: 28, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
  bubble: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: colors.muted, marginRight: 10, alignItems: 'center', justifyContent: 'center' },
  bubbleOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  bubbleTick: { color: colors.onAccent, fontWeight: '900', fontSize: 13 },
  stepper: { flexDirection: 'row', alignItems: 'center', marginLeft: 6 },
  step: { fontWeight: '800', fontSize: 22, paddingHorizontal: 8 },
  count: { color: colors.text, fontWeight: '700', fontSize: 16, minWidth: 22, textAlign: 'center' },
}));

/** All Cards: where a card's copies in decks are ("2 in "Purple FMA" deck"). */
function InDecks({ cardId }: { cardId: string }) {
  const entry = useStore((s) => s.collection[cardId]);
  const decks = useStore((s) => s.decks);
  const parts = Object.entries(entry?.binders ?? {})
    .filter(([loc]) => isDeckLocation(loc))
    .map(([loc, q]) => `${q.qty + q.foilQty} in "${decks.find((d) => d.id === deckIdOf(loc))?.name ?? 'Deleted'}" deck`);
  return parts.length ? <Text style={[styles.muted, { color: colors.accent }]}>🃏 {parts.join(' · ')}</Text> : null;
}
