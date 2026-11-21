import { useLocalSearchParams } from 'expo-router';
import React, { useDeferredValue, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { CardSearch } from '../../src/components/CardSearch';
import { DeckSetup } from '../../src/components/DeckSetup';
import { Button, CardRow, Input, Stepper, styles } from '../../src/components/ui';
import { cardColors, COLOR_SWATCH, deckPool, seriesList } from '../../src/deck/catalog';
import { DECK_SIZE, MAX_COPIES } from '../../src/deck/validate';
import { shortNumber } from '../../src/scan/parse';
import { useStore } from '../../src/store/useStore';
import { colors } from '../../src/theme';
import type { Card } from '../../src/types';

/**
 * Add cards to a deck. With a set and colors chosen, it lists every card of that set in those
 * colors (one row per card number), with search and type filters; otherwise it asks for a set
 * first, or lets you search all cards.
 */
export default function AddToDeck() {
  const { deckId } = useLocalSearchParams<{ deckId: string }>();
  const { decks, addToDeck, cardCache, collection, setDeckSetup } = useStore();
  const deck = decks.find((d) => d.id === deckId);
  const [q, setQ] = useState('');
  const query = useDeferredValue(q);
  const [type, setType] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [searchAll, setSearchAll] = useState(false);

  const pool = useMemo(
    () => (deck?.series && deck.colors?.length ? deckPool(cardCache, deck.series, deck.colors) : []),
    [cardCache, deck?.series, deck?.colors]
  );
  const types = useMemo(() => [...new Set(pool.map((c) => String((c.attributes as any)?.type ?? '')).filter(Boolean))].sort(), [pool]);
  const shown = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return pool.filter((c) => {
      if (type && (c.attributes as any)?.type !== type) return false;
      const hay = `${c.name} ${c.number} ${(c.attributes as any)?.text ?? ''}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [pool, query, type]);

  // Copies per card number already in the deck (alt arts count toward the same number).
  const perNumber = useMemo(() => {
    const out: Record<string, number> = {};
    for (const [id, n] of Object.entries(deck?.cards ?? {})) {
      const c = cardCache[id];
      if (c) out[shortNumber(c.number)] = (out[shortNumber(c.number)] ?? 0) + n;
    }
    return out;
  }, [deck?.cards, cardCache]);
  // Copies owned per card number, any printing.
  const ownedPerNumber = useMemo(() => {
    const out: Record<string, number> = {};
    for (const e of Object.values(collection)) {
      const c = cardCache[e.cardId];
      if (c) out[shortNumber(c.number)] = (out[shortNumber(c.number)] ?? 0) + e.qty + e.foilQty;
    }
    return out;
  }, [collection, cardCache]);

  if (!deck) return <Text style={styles.empty}>Deck not found.</Text>;
  const total = Object.values(deck.cards).reduce((a, b) => a + b, 0);
  const hasSetup = !!deck.series && !!deck.colors?.length;
  const seriesName = deck.series ? seriesList(cardCache).find((x) => x.code === deck.series)?.name ?? deck.series : undefined;
  const setup = (
    <DeckSetup
      visible={editing}
      mode="edit"
      initial={{ name: deck.name, series: deck.series, colors: deck.colors }}
      onClose={() => setEditing(false)}
      onSubmit={(v) => {
        setDeckSetup(deck.id, v.series, v.colors);
        setEditing(false);
        setSearchAll(false);
      }}
    />
  );

  const header = (
    <Text style={[styles.text, { paddingHorizontal: 12, paddingTop: 10 }]}>
      {deck.name}: <Text style={{ fontWeight: '800', color: total === DECK_SIZE ? colors.good : colors.text }}>{total}</Text>/{DECK_SIZE}
    </Text>
  );

  if (searchAll) {
    return (
      <View style={styles.screen}>
        {header}
        <CardSearch
          onPick={(c) => addToDeck(deck.id, c.id, 1)}
          renderRight={(c) => <Stepper value={deck.cards[c.id] ?? 0} onChange={(n) => addToDeck(deck.id, c.id, n - (deck.cards[c.id] ?? 0))} />}
        />
      </View>
    );
  }

  // Older decks without a set: choose one, or search everything.
  if (!hasSetup) {
    return (
      <View style={[styles.screen, { padding: 16, gap: 12 }]}>
        {header}
        <Text style={styles.text}>Choose this deck's set and colors to see every card that fits it.</Text>
        <Button title="Choose Set And Colors" onPress={() => setEditing(true)} />
        <Button title="Search All Cards Instead" kind="ghost" onPress={() => setSearchAll(true)} />
        {setup}
      </View>
    );
  }

  const Chip = ({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) => (
    <Pressable onPress={onPress} style={[s.chip, active && { backgroundColor: colors.accent }]}>
      <Text style={s.chipTxt}>{label}</Text>
    </Pressable>
  );

  const renderItem = ({ item }: { item: Card }) => {
    const key = shortNumber(item.number);
    const inDeck = deck.cards[item.id] ?? 0;
    const numberTotal = perNumber[key] ?? 0;
    const owned = ownedPerNumber[key] ?? 0;
    const a = (item.attributes ?? {}) as Record<string, unknown>;
    return (
      <CardRow
        card={item}
        left={
          <View style={s.colorBar}>
            {cardColors(item).map((c) => (
              <View key={c} style={[s.colorBarPart, { backgroundColor: COLOR_SWATCH[c] ?? colors.border }]} />
            ))}
          </View>
        }
        right={
          <View style={{ alignItems: 'flex-end', gap: 4 }}>
            <Stepper
              value={inDeck}
              onChange={(n) => {
                const delta = n - inDeck;
                if (delta > 0 && numberTotal >= MAX_COPIES) return; // 4 copies per card number
                addToDeck(deck.id, item.id, delta);
              }}
            />
            <Text style={[styles.muted, { fontSize: 12 }]}>
              {a.energy != null ? `Cost ${a.energy}` : ''}
              {a.bp != null ? ` · ${a.bp} BP` : ''}
            </Text>
            <Text style={{ fontSize: 12, color: owned >= Math.max(numberTotal, 1) ? colors.good : colors.muted }}>
              own {owned}
              {numberTotal >= MAX_COPIES ? ' · max 4' : ''}
            </Text>
          </View>
        }
      />
    );
  };

  return (
    <View style={styles.screen}>
      {header}
      <FlatList
        data={shown}
        keyExtractor={(c) => c.id}
        keyboardShouldPersistTaps="handled"
        renderItem={renderItem}
        ListHeaderComponent={
          <View style={{ padding: 12, gap: 10 }}>
            <Pressable onPress={() => setEditing(true)} style={s.setup}>
              <Text style={[styles.text, { flex: 1 }]}>
                {seriesName} · {(deck.colors ?? []).join(', ')}
              </Text>
              <Text style={{ color: colors.accent, fontWeight: '700' }}>Change</Text>
            </Pressable>
            <Input value={q} onChangeText={setQ} placeholder="Search name, number or effect text" autoCorrect={false} autoCapitalize="none" />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              <Chip label={`All (${pool.length})`} active={!type} onPress={() => setType(null)} />
              {types.map((t) => (
                <Chip key={t} label={t} active={type === t} onPress={() => setType(type === t ? null : t)} />
              ))}
            </View>
          </View>
        }
        ListEmptyComponent={
          <Text style={styles.empty}>{pool.length ? 'No cards match the search.' : 'No cards in this set and color yet. Card data may still be downloading.'}</Text>
        }
      />
      {setup}
    </View>
  );
}

const s = StyleSheet.create({
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, backgroundColor: colors.surface2 },
  chipTxt: { color: '#fff', fontWeight: '600', fontSize: 13 },
  setup: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.surface, borderRadius: 10, padding: 10 },
  colorBar: { width: 5, alignSelf: 'stretch', borderRadius: 3, overflow: 'hidden', marginRight: 8 },
  colorBarPart: { flex: 1 },
});
