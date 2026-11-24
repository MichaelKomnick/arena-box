import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { SectionList, Text, View } from 'react-native';
import { BinderPicker } from '../../src/components/BinderPicker';
import { askAboutBinderCards, BinderCardsChoice, binderContents } from '../../src/components/binderCards';
import { Button, CardRow, CardRowGroup, cardRows, LayoutToggle, styles, useCardLayout } from '../../src/components/ui';
import type { CardChange, DeckCardChange } from '../../src/store/history';
import { useStore } from '../../src/store/useStore';
import { openCard } from '../../src/cardSequence';
import { deckIdOf, isDeckLocation } from '../../src/deck/copies';
import { colors } from '../../src/theme';
import { dayLabel, timeLabel } from '../../src/time';
import type { Card } from '../../src/types';
import { showMenu } from '../../src/components/AppMenu';

/** A line on the screen: plain text (binder and deck changes), or a card with its changes. */
type Item =
  | { kind: 'text'; key: string; text: string }
  | { kind: 'card'; key: string; card?: Card; cardId: string; lines: string[]; delta: number };

/** One change from the history: what it changed, card by card, and a button to undo it. */
export default function HistoryEntryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const entry = useStore((s) => s.changeHistory.find((e) => e.id === id));
  const history = useStore((s) => s.changeHistory);
  const cardCache = useStore((s) => s.cardCache);
  const binders = useStore((s) => s.binders);
  const decks = useStore((s) => s.decks);
  const undoChange = useStore((s) => s.undoChange);
  const collection = useStore((s) => s.collection);
  const layout = useCardLayout();
  /** Picking the binder for the cards of a binder this undo removes. */
  const [movingOut, setMovingOut] = useState<{ id: string; name: string; what: string } | null>(null);

  const sections = useMemo(() => {
    if (!entry) return [];
    // Names as they are now, else as the change recorded them (for deleted binders and decks).
    const nameOf = (id: string, now: { id: string; name: string }[], changed: { id: string; before?: { name: string }; after?: { name: string } }[]) => {
      const change = changed.find((x) => x.id === id);
      return now.find((x) => x.id === id)?.name ?? change?.before?.name ?? change?.after?.name;
    };
    const deckName = (id: string) => nameOf(id, decks, entry.decks) ?? 'Deleted deck';
    /** A place copies can be: a binder, or a deck. */
    const placeName = (id: string) => (isDeckLocation(id) ? `"${deckName(deckIdOf(id))}" deck` : nameOf(id, binders, entry.binders) ?? 'Deleted binder');
    const out: { title: string; data: Item[] }[] = [];

    const settings: Item[] = [];
    for (const b of entry.binders) {
      const text = !b.before ? `Created binder "${b.after?.name}"` : !b.after ? `Deleted binder "${b.before.name}"` : `Renamed binder "${b.before.name}" to "${b.after.name}"`;
      settings.push({ kind: 'text', key: `b${b.id}`, text });
    }
    for (const d of entry.decks) {
      if (!d.before) settings.push({ kind: 'text', key: `d${d.id}`, text: `Created deck "${d.after?.name}"` });
      else if (!d.after) settings.push({ kind: 'text', key: `d${d.id}`, text: `Deleted deck "${d.before.name}"` });
      else {
        if (d.before.name !== d.after.name) settings.push({ kind: 'text', key: `dn${d.id}`, text: `Renamed deck "${d.before.name}" to "${d.after.name}"` });
        if (d.before.series !== d.after.series || (d.before.colors ?? []).join() !== (d.after.colors ?? []).join())
          settings.push({
            kind: 'text',
            key: `ds${d.id}`,
            text: `Set and colors: ${d.before.series ?? 'none'} ${(d.before.colors ?? []).join(', ')} → ${d.after.series ?? 'none'} ${(d.after.colors ?? []).join(', ')}`,
          });
        if ((d.before.notes ?? '') !== (d.after.notes ?? '')) settings.push({ kind: 'text', key: `dt${d.id}`, text: `Notes: "${d.before.notes ?? ''}" → "${d.after.notes ?? ''}"` });
      }
    }
    if (settings.length) out.push({ title: 'Binders And Decks', data: settings });

    const collection = groupByCard(entry.cards, (c: CardChange) => {
      const copies = (q: number, f: number) => `${q}${f ? ` + ${f} foil` : ''}`;
      return { line: `${placeName(c.binderId)}: ${copies(c.q0, c.f0)} → ${copies(c.q1, c.f1)}`, delta: c.q1 + c.f1 - (c.q0 + c.f0) };
    });
    if (collection.length) out.push({ title: 'Collection', data: collection.map((x) => ({ ...x, card: cardCache[x.cardId] })) });

    // The record of which copies fill a deck isn't listed; the copies' moves show under Collection.
    const inDecks = groupByCard(entry.deckCards.filter((c) => !c.pulled), (c: DeckCardChange) => ({
      line: `${deckName(c.deckId)}${c.ap ? ' (Action Points)' : ''}: ${c.n0} → ${c.n1}`,
      delta: c.n1 - c.n0,
    }));
    if (inDecks.length) out.push({ title: 'Decks', data: inDecks.map((x) => ({ ...x, card: cardCache[x.cardId] })) });
    return out;
  }, [entry, binders, decks, cardCache]);

  if (!entry) return <Text style={styles.empty}>This change is no longer in the history.</Text>;
  const undoneBy = entry.undoneBy ? history.find((e) => e.id === entry.undoneBy) : undefined;
  const undid = entry.undoOf ? history.find((e) => e.id === entry.undoOf) : undefined;

  /** Undo the change, and say what couldn't be put back. */
  function undo(binderCards?: BinderCardsChoice) {
    const r = undoChange(entry!.id, binderCards);
    if (!r.done) showMenu("Couldn't undo", r.problems.join('\n'));
    else if (r.problems.length) showMenu('Undone, with exceptions', r.problems.join('\n'));
  }

  function confirmUndo() {
    // Undoing "Created binder" removes the binder. If cards were added to it since, ask what
    // happens to them, exactly like deleting a binder.
    const created = entry!.binders.find((b) => !b.before && binders.some((x) => x.id === b.id));
    const held = created ? binderContents(collection, created.id) : undefined;
    if (created && held?.cardCount) {
      const name = binders.find((x) => x.id === created.id)?.name ?? created.after?.name ?? 'Binder';
      return askAboutBinderCards({
        // An undo can also remove a binder an earlier undo brought back: then it's a plain delete.
        title: entry!.action === 'undo' ? `Delete "${name}"?` : `Undo creating "${name}"?`,
        binderName: name,
        what: held.what,
        onChoose: undo,
        onPickOther: () => setMovingOut({ id: created.id, name, what: held.what }),
      });
    }
    showMenu('Undo this change?', entry!.title, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Undo', onPress: () => undo() },
    ]);
  }

  // Cards in the order listed: a card's page swipes through these.
  const cardItems = sections.flatMap((sec) => sec.data).filter((x): x is Extract<Item, { kind: 'card' }> => x.kind === 'card' && !!x.card);

  /** One item: a line of text (binder and deck changes) or a card with its changes. */
  const renderItem = (item: Item) =>
    item.kind === 'text' ? (
      <View style={[styles.row, { paddingVertical: 12 }]}>
        <Text style={styles.text}>{item.text}</Text>
      </View>
    ) : item.card ? (
      <CardRow
        card={item.card}
        onPress={() => openCard(cardItems.map((x) => x.cardId), cardItems.indexOf(item))}
        detail={item.lines.map((l) => (
          <Text key={l} style={styles.muted}>
            {l}
          </Text>
        ))}
        right={<Delta n={item.delta} />}
      />
    ) : (
      <View style={[styles.row, { paddingVertical: 12 }]}>
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>Card no longer in the catalog</Text>
          {item.lines.map((l) => (
            <Text key={l} style={styles.muted}>
              {l}
            </Text>
          ))}
        </View>
        <Delta n={item.delta} />
      </View>
    );

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: 'Change' }} />
      <SectionList
        // Card sections in the chosen layout (two per row in Grid); text sections one line each.
        sections={sections.map((sec) => ({ ...sec, data: sec.data[0]?.kind === 'card' ? cardRows(sec.data, layout) : sec.data.map((x) => [x]) }))}
        keyExtractor={(row) => row.map((x) => x.key).join('|')}
        stickySectionHeadersEnabled={false}
        ListHeaderComponent={
          <View style={{ padding: 16, gap: 8 }}>
            <Text style={styles.h2}>{entry.title}</Text>
            <Text style={styles.muted}>{when(entry.at, true)}</Text>
            {undid ? <Linkish text="This undid an earlier change. Undoing it puts that change back." onPress={() => router.push(`/history/${undid.id}`)} /> : null}
            {entry.undoneBy ? (
              <Linkish
                warn
                text={`↶ Undone${undoneBy ? ` ${when(undoneBy.at)}` : ''}. To put it back, undo the undo (tap here).`}
                onPress={undoneBy ? () => router.push(`/history/${undoneBy.id}`) : undefined}
              />
            ) : null}
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 4 }}>
              <Button title="Undo This Change" onPress={confirmUndo} disabled={!!entry.undoneBy} style={{ flex: 1 }} />
              <LayoutToggle />
            </View>
          </View>
        }
        renderSectionHeader={({ section }) => (
          <View style={{ backgroundColor: colors.bg, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6 }}>
            <Text style={styles.h2}>{section.title}</Text>
          </View>
        )}
        // Text lines one per row; cards in the chosen layout (paired in Grid).
        renderItem={({ item: row }) => (row[0]?.kind === 'text' ? <>{row.map((x) => <React.Fragment key={x.key}>{renderItem(x)}</React.Fragment>)}</> : <CardRowGroup items={row} render={renderItem} />)}
      />
      <BinderPicker
        visible={!!movingOut}
        title={movingOut ? `Move ${movingOut.what} to…` : ''}
        excludeId={movingOut?.id}
        onPick={(to) => {
          setMovingOut(null);
          undo({ moveTo: to });
        }}
        onClose={() => setMovingOut(null)}
      />
    </View>
  );
}

/** "today at 3:41 PM", "yesterday at …", "on Tue, Nov 18 at …" (capitalized for a line of its own). */
function when(at: number, capital = false) {
  const day = dayLabel(at);
  const text = day === 'Today' || day === 'Yesterday' ? `${day.toLowerCase()} at ${timeLabel(at)}` : `on ${day} at ${timeLabel(at)}`;
  return capital ? text[0].toUpperCase() + text.slice(1) : text;
}

/** One row per card: a line per binder or deck it changed in, and the overall +/− copies. */
function groupByCard<T extends { cardId: string }>(changes: T[], fmt: (c: T) => { line: string; delta: number }) {
  const by = new Map<string, { kind: 'card'; key: string; cardId: string; lines: string[]; delta: number }>();
  for (const c of changes) {
    const { line, delta } = fmt(c);
    const g = by.get(c.cardId) ?? { kind: 'card' as const, key: `c${c.cardId}${by.size}`, cardId: c.cardId, lines: [], delta: 0 };
    g.lines.push(line);
    g.delta += delta;
    by.set(c.cardId, g);
  }
  return [...by.values()];
}

/** +3, −2, or "moved" when the copies only changed place. */
function Delta({ n }: { n: number }) {
  if (!n) return <Text style={[styles.muted, { marginLeft: 8 }]}>moved</Text>;
  return <Text style={{ color: n > 0 ? colors.good : colors.bad, fontWeight: '800', fontSize: 16, marginLeft: 8 }}>{n > 0 ? `+${n}` : `−${-n}`}</Text>;
}

/** A line of text that opens another change. */
function Linkish({ text, onPress, warn }: { text: string; onPress?: () => void; warn?: boolean }) {
  return (
    <Text onPress={onPress} style={[styles.muted, { color: warn ? colors.warn : colors.accent, lineHeight: 19 }]}>
      {text}
    </Text>
  );
}
