/**
 * Import a binder, deck or list: an .arenabox file (shared from ArenaBox) or a CSV. Opened from
 * the Import button on the Binders, Lists and Decks screens (as = that screen), or when a file is
 * sent to ArenaBox from AirDrop, Files or Mail (app/+native-intent.tsx). Shows what's in the file,
 * then adds it as a new binder, deck or list.
 */
import * as FileSystem from 'expo-file-system';
import { nav } from '../../../src/nav';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { Button, Input, styles } from '../../../src/components/ui';
import { canMakeMore } from '../../../src/iap';
import { allCards, asDeck, readCsv, readItemFile, SharedItem } from '../../../src/share/itemFile';
import { sumCounts } from '../../../src/store/collection';
import { useStore } from '../../../src/store/useStore';
import { plural } from '../../../src/textFormat';
import { colors } from '../../../src/theme';
import type { Card, FolderKind } from '../../../src/types';

/** What the file held. */
type Read = { item: SharedItem; cardData: Record<string, Card>; csv: boolean; notFound: string[]; guessed: number };

const CHOICES: Record<FolderKind, { title: string; about: string }> = {
  binder: { title: 'Add As A Binder', about: 'A new binder with these cards, added to your collection. For cards you have.' },
  deck: { title: 'Add As A Deck', about: "A new deck that needs these cards. Your collection doesn't change: pull the cards from your binders." },
  list: { title: 'Add As A List', about: "A new list, like a wishlist or cards to trade for. Your collection doesn't change." },
};

const ROUTE: Record<FolderKind, string> = { binder: '/binder/', deck: '/deck/', list: '/list/' };

export default function ImportScreen() {
  const { uri, name: fileName, as } = useLocalSearchParams<{ uri: string; name?: string; as?: FolderKind }>();
  const [read, setRead] = useState<Read | null>(null);
  const [problem, setProblem] = useState('');
  const [name, setName] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const text = await FileSystem.readAsStringAsync(uri);
        const file = decodeURIComponent(fileName || uri.split('/').pop() || '');
        const csv = /\.csv$/i.test(file) || !text.trimStart().startsWith('{');
        let r: Read;
        if (csv) {
          const found = readCsv(text, useStore.getState().cardCache);
          const item: SharedItem = { kind: as ?? 'list', name: file.replace(/\.[^.]+$/, '') || 'Imported', cards: found.cards, actionPoints: found.actionPoints };
          r = { item, cardData: {}, csv, notFound: found.notFound, guessed: found.guessed };
        } else {
          const { cardData, ...item } = readItemFile(text);
          r = { item, cardData, csv, notFound: [], guessed: 0 };
        }
        if (!sumCounts(allCards(r.item))) throw new Error(r.notFound.length ? 'None of the cards in this file were found.' : 'There are no cards in this file.');
        setRead(r);
        setName(r.item.name);
      } catch (e) {
        setProblem(e instanceof Error ? e.message : String(e));
      }
    })();
  }, [uri]);

  /** The choices, the screen it came from (or the file's own kind) first. */
  const order = useMemo<FolderKind[]>(() => {
    const first = as ?? (read && !read.csv ? read.item.kind : 'list');
    return [first, ...(['binder', 'deck', 'list'] as const).filter((k) => k !== first)];
  }, [as, read]);

  function add(kind: FolderKind) {
    if (!read || !canMakeMore()) return;
    const { cardCache, importItem } = useStore.getState();
    const all = { ...read.cardData, ...cardCache };
    const base: SharedItem = { ...read.item, name: name.trim() || read.item.name };
    const item: SharedItem = kind === 'deck' ? asDeck(base, all) : { kind, name: base.name, cards: allCards(base) };
    const id = importItem(item, read.cardData);
    nav.replace(`${ROUTE[kind]}${id}`);
  }

  const aps = sumCounts(read?.item.actionPoints);
  const counts = read && `${read.csv ? 'A CSV' : `A ${read.item.kind} shared from ArenaBox`} with ${plural(sumCounts(read.item.cards), 'card')}${aps ? ` and ${plural(aps, 'Action Point')}` : ''}.`;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: 'Import' }} />
      {problem ? (
        <>
          <Text style={styles.h2}>Couldn't Import This File</Text>
          <Text style={styles.muted}>{problem}</Text>
          <Button title="Close" kind="ghost" onPress={() => router.back()} />
        </>
      ) : !read ? (
        <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />
      ) : (
        <>
          <Text style={styles.muted}>{counts}</Text>
          {read.notFound.length ? (
            <View style={[styles.box, { padding: 12, gap: 4, borderLeftWidth: 4, borderLeftColor: colors.warn }]}>
              <Text style={[styles.text, { fontWeight: '700' }]}>{plural(read.notFound.length, 'row')} didn't match a card and will be left out</Text>
              <Text style={styles.muted}>{read.notFound.join('\n')}</Text>
            </View>
          ) : null}
          {read.guessed ? (
            <Text style={styles.muted}>
              {plural(read.guessed, 'row')} had a card number with several printings and nothing to tell which one, so the regular printing was used. Check those after importing.
            </Text>
          ) : null}
          <Text style={[styles.h2, { marginTop: 4 }]}>Name</Text>
          <Input value={name} onChangeText={setName} placeholder={read.item.name} maxLength={80} />
          {order.map((k, i) => (
            <View key={k} style={{ gap: 4, marginTop: 4 }}>
              <Button title={CHOICES[k].title} kind={i === 0 ? 'primary' : 'ghost'} onPress={() => add(k)} />
              <Text style={styles.muted}>{CHOICES[k].about}</Text>
            </View>
          ))}
          <Button title="Cancel" kind="ghost" onPress={() => router.back()} style={{ marginTop: 8 }} />
        </>
      )}
    </ScrollView>
  );
}
