/**
 * A trade in progress (see src/trade/room.ts): what each person gives, with TCGplayer Market
 * Prices and the difference, and both people's cards open for trades to pick from. Either person
 * can change either side; any change means both accept again. When both accept the same offer
 * the trade is done, and each phone puts it into its own collection (one History entry).
 */
import { router, Stack } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { openCard } from '../../../../src/cardSequence';
import { showMenu } from '../../../../src/components/AppMenu';
import { Modal } from '../../../../src/components/Modal';
import { TradeSetup } from '../../../../src/components/TradeSetup';
import { ListControls, useFilteredRows } from '../../../../src/components/ListFilter';
import { BarList, Button, CardRow, CardRowGroup, cardRows, HeaderButton, Input, Segmented, Stepper, styles, useCardColumns } from '../../../../src/components/ui';
import type { RowAccess } from '../../../../src/filters';
import { inScreenOrder } from '../../../../src/store/arrange';
import { DEFAULT_BINDER_ID, useStore } from '../../../../src/store/useStore';
import { hasWords, plural, searchWords } from '../../../../src/textFormat';
import { colors, copiesValue, formatPrice } from '../../../../src/theme';
import { Counts, offerCount, RoomState, Seat } from '../../../../src/trade/protocol';
import { leaveTrade, other, send, useTradeRoom } from '../../../../src/trade/room';
import type { Card } from '../../../../src/types';

/** A card in one of the lists: how many are offered (shared) or given (offer). */
type Row = { card: Card; n: number };
const ACCESS: RowAccess<Row> = { card: (r) => r.card };

/** Counts as rows of cards this phone knows (a card missing from its card data is left out). */
const toRows = (counts: Counts | undefined, cardCache: Record<string, Card>): Row[] =>
  Object.entries(counts ?? {})
    .filter(([id]) => cardCache[id])
    .map(([id, n]) => ({ card: cardCache[id], n }));

/**
 * What copies of these cards are worth, and how many have no TCGplayer price. Those aren't counted
 * as $0: cards without a price are often the rarest, so totals say they're missing instead.
 */
function worth(rows: Row[]) {
  let value = 0;
  let unpriced = 0;
  for (const r of rows) {
    if (r.card.marketPrice == null) unpriced += r.n;
    else value += copiesValue(r.card, r.n);
  }
  return { value, unpriced };
}

/** "$12.40", or "$12.40 + 2 cards with no price". */
const worthText = (w: { value: number; unpriced: number }) => (w.unpriced ? `${formatPrice(w.value)} + ${plural(w.unpriced, 'card')} with no price` : formatPrice(w.value));

type View_ = 'offer' | 'theirs' | 'mine';

export default function TradeRoomScreen() {
  const { status, code, you, room } = useTradeRoom();
  const cardCache = useStore((s) => s.cardCache);
  const lists = useStore((s) => s.lists);
  const [view, setView] = useState<View_>('theirs');

  if (!room || !you || !code) {
    return (
      <View style={[styles.screen, { padding: 16, gap: 12 }]}>
        <Stack.Screen options={{ title: 'Trade' }} />
        <Text style={styles.empty}>This trade has ended.</Text>
        <Button title="Back" kind="ghost" onPress={() => router.back()} />
      </View>
    );
  }
  const them = other(you);
  const partner = room.people[them]?.nickname ?? 'them';
  return (
    <Room
      code={code}
      room={room}
      you={you}
      them={them}
      partner={partner}
      reconnecting={status === 'lost'}
      cardCache={cardCache}
      wanted={wantedCards(lists)}
      view={view}
      setView={setView}
    />
  );
}

/** Card ID -> the names of your lists it's on (a Wishlist, say), to point out their cards you want. */
function wantedCards(lists: { name: string; cards: Record<string, number> }[]) {
  const out = new Map<string, string[]>();
  for (const l of lists) for (const id of Object.keys(l.cards)) out.set(id, [...(out.get(id) ?? []), l.name]);
  return out;
}

function Room({
  code,
  room,
  you,
  them,
  partner,
  reconnecting,
  cardCache,
  wanted,
  view,
  setView,
}: {
  code: string;
  room: RoomState;
  you: Seat;
  them: Seat;
  partner: string;
  reconnecting: boolean;
  cardCache: Record<string, Card>;
  wanted: Map<string, string[]>;
  view: View_;
  setView: (v: View_) => void;
}) {
  const columns = useCardColumns();
  const [query, setQuery] = useState('');
  const [editingBinders, setEditingBinders] = useState(false);

  const give = useMemo(() => toRows(room.offer[you], cardCache), [room.offer[you], cardCache]);
  const get = useMemo(() => toRows(room.offer[them], cardCache), [room.offer[them], cardCache]);
  const theirs = useMemo(() => toRows(room.shared[them], cardCache), [room.shared[them], cardCache]);
  const mine = useMemo(() => toRows(room.shared[you], cardCache), [room.shared[you], cardCache]);
  /** Cards in the trade this phone's card data doesn't have yet. */
  const unknown = Object.keys({ ...room.shared[them], ...room.offer[them] }).filter((id) => !cardCache[id]).length;

  const browsing = view === 'theirs' ? theirs : view === 'mine' ? mine : [];
  const listKey = view === 'mine' ? 'tradeMine' : 'tradeTheirs';
  const words = searchWords(query);
  const searched = useMemo(() => (words.length ? browsing.filter((r) => hasWords(`${r.card.name} ${r.card.number}`, words)) : browsing), [browsing, query]);
  const filtered = useFilteredRows(listKey, searched, ACCESS);

  const giveWorth = worth(give);
  const getWorth = worth(get);
  const empty = !give.length && !get.length;
  const done = !!room.done;

  /** Set how many of a card one side gives (the server keeps it within what they share). */
  const setCount = (seat: Seat, cardId: string, n: number) => send({ t: 'set', seat, cardId, n });

  function confirmLeave() {
    showMenu('Leave this trade?', `The trade with ${partner} is called off. Nothing in your collection changes.`, [
      { text: 'Leave Trade', style: 'destructive', onPress: () => (leaveTrade(), router.back()) },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  /** A card row: its picture and price, which list it's on, how many are shared, and a stepper for the trade. */
  const renderRow = (seat: Seat, shared: Counts | undefined, ids: string[]) => (r: Row) => {
    const inOffer = room.offer[seat][r.card.id] ?? 0;
    const most = shared?.[r.card.id] ?? 0;
    const onLists = seat === them ? wanted.get(r.card.id) : undefined;
    return (
      <CardRow
        card={r.card}
        onPress={() => openCard(ids, ids.indexOf(r.card.id))}
        detail={
          <View style={{ marginTop: 2, gap: 2 }}>
            <Text style={styles.muted}>{seat === you ? `You have ${most} to trade` : `${partner} has ${most} to trade`}</Text>
            {onLists ? <Text style={{ color: colors.accent, fontWeight: '700' }}>On your list: {onLists.join(', ')}</Text> : null}
          </View>
        }
        right={done ? <Text style={[styles.text, { fontWeight: '700' }]}>×{inOffer}</Text> : <Stepper value={inOffer} onChange={(v) => v <= most && setCount(seat, r.card.id, Math.max(0, v))} />}
      />
    );
  };

  const offerSection = (title: string, rows: Row[], seat: Seat, emptyText: string) => {
    const ids = rows.map((r) => r.card.id);
    return (
      <View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6 }}>
          <Text style={styles.h2}>{title}</Text>
          <Text style={[styles.text, { color: colors.good, fontWeight: '700', flexShrink: 1, textAlign: 'right' }]}>{worthText(worth(rows))}</Text>
        </View>
        {rows.length ? (
          cardRows(rows, columns).map((row, i) => <CardRowGroup key={i} columns={columns} items={row} render={renderRow(seat, room.shared[seat], ids)} />)
        ) : (
          <Text style={[styles.muted, { paddingHorizontal: 16, paddingBottom: 8 }]}>{emptyText}</Text>
        )}
      </View>
    );
  };

  const ids = filtered.map((r) => r.card.id);
  const seat = view === 'mine' ? you : them;

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: `Trade With ${partner}`, headerRight: done ? undefined : () => <HeaderButton title="Leave" danger onPress={confirmLeave} /> }} />
      <View style={{ padding: 12, paddingBottom: 4, gap: 6 }}>
        <Segmented
          options={[
            { key: 'theirs', label: `${partner}'s` },
            { key: 'offer', label: `Trade (${offerCount(room.offer.A) + offerCount(room.offer.B)})` },
            { key: 'mine', label: 'Yours' },
          ]}
          value={view}
          onChange={setView}
        />
        {reconnecting ? <Text style={{ color: colors.warn, fontWeight: '600' }}>Reconnecting…</Text> : null}
        {!room.people[them]?.connected && !room.closed && !done ? <Text style={{ color: colors.warn }}>{partner} has ArenaBox closed. They can come back with code {code}.</Text> : null}
        {room.closed ? <Text style={{ color: colors.bad, fontWeight: '700' }}>{room.closed.by === you ? 'You left this trade.' : `${partner} left the trade.`} Nothing was traded.</Text> : null}
      </View>

      {view === 'offer' ? (
        <ScrollView contentContainerStyle={{ paddingBottom: 16 }}>
          <Text style={[styles.muted, { paddingHorizontal: 16 }]}>Tap a card for its details and TCGplayer link. Either of you can change the counts.</Text>
          {offerSection(`You Get From ${partner}`, get, them, `Nothing yet. Pick cards on ${partner}'s tab.`)}
          {offerSection('You Give', give, you, `Nothing yet. Pick cards on the Yours tab, or ${partner} can pick them.`)}
        </ScrollView>
      ) : (
        <BarList
          data={cardRows(filtered, columns)}
          keyExtractor={(row) => row.map((r) => r.card.id).join('|')}
          keyboardShouldPersistTaps="handled"
          bar={
            <>
              <Input clearable value={query} onChangeText={setQuery} placeholder="Search these cards" autoCorrect={false} style={{ flex: 1 }} />
              <ListControls list={listKey} rows={searched} access={ACCESS} hide={['recent']} />
            </>
          }
          header={view === 'mine' ? <Button title="Change Binders Open For Trades" kind="ghost" onPress={() => setEditingBinders(true)} style={{ marginHorizontal: 12, marginTop: 4 }} /> : undefined}
          renderItem={({ item: row }) => <CardRowGroup columns={columns} items={row} render={renderRow(seat, room.shared[seat], ids)} />}
          empty={
            <Text style={styles.empty}>
              {browsing.length
                ? 'No cards match the search or filters.'
                : view === 'mine'
                  ? "You aren't sharing any cards. Tap Change Binders above to pick binders open for trades."
                  : `${partner} isn't sharing any cards yet.`}
            </Text>
          }
          footer={unknown && view === 'theirs' ? <Text style={[styles.muted, { padding: 16 }]}>{plural(unknown, 'card')} need newer card data. Check for new cards in Settings.</Text> : undefined}
        />
      )}

      <OfferBar room={room} you={you} them={them} partner={partner} give={giveWorth} get={getWorth} giveCount={offerCount(room.offer[you])} getCount={offerCount(room.offer[them])} empty={empty} />
      <TradeSetup mode={editingBinders ? 'binders' : null} onContinue={() => setEditingBinders(false)} onClose={() => setEditingBinders(false)} />
      <DoneSheet room={room} you={you} them={them} partner={partner} code={code} />
    </View>
  );
}

/** Pinned at the bottom: what each side is worth, the difference, and Accept. */
function OfferBar(p: {
  room: RoomState;
  you: Seat;
  them: Seat;
  partner: string;
  give: { value: number; unpriced: number };
  get: { value: number; unpriced: number };
  giveCount: number;
  getCount: number;
  empty: boolean;
}) {
  const { room, you, them, partner } = p;
  if (room.closed || room.done) return null;
  const mineAccepted = room.accepted[you];
  const theirsAccepted = room.accepted[them];
  const diff = p.get.value - p.give.value;
  const unpriced = p.give.unpriced + p.get.unpriced;
  // Cards without a price can't be compared: say so instead of treating them as $0.
  const balance = unpriced
    ? `Can't compare exactly: ${plural(unpriced, 'card')} ${unpriced === 1 ? 'has' : 'have'} no TCGplayer price. Cards without a price are often rare, so check them yourselves.`
    : Math.abs(diff) < 0.005
      ? 'An even trade by market price'
      : diff > 0
        ? `You get ${formatPrice(diff)} more by market price`
        : `${partner} gets ${formatPrice(-diff)} more by market price`;
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface, padding: 12, gap: 6 }}>
      <Text style={styles.text}>
        You give {plural(p.giveCount, 'card')}: <Text style={{ fontWeight: '700' }}>{worthText(p.give)}</Text>
      </Text>
      <Text style={styles.text}>
        You get {plural(p.getCount, 'card')}: <Text style={{ fontWeight: '700' }}>{worthText(p.get)}</Text>
      </Text>
      {!p.empty ? <Text style={[styles.muted, { color: unpriced ? colors.warn : diff >= 0 ? colors.good : colors.warn, fontWeight: '600' }]}>{balance}</Text> : null}
      {theirsAccepted && !mineAccepted ? <Text style={{ color: colors.good, fontWeight: '700' }}>{partner} accepted this trade.</Text> : null}
      {mineAccepted ? (
        <Button title={`Waiting For ${partner} (Tap To Undo)`} kind="ghost" onPress={() => send({ t: 'unaccept' })} />
      ) : (
        <Button title="Accept Trade" onPress={() => send({ t: 'accept', version: room.version })} disabled={p.empty} />
      )}
    </View>
  );
}

/** The trade is done: pick where the cards you got go, and put it into your collection. */
function DoneSheet({ room, you, them, partner, code }: { room: RoomState; you: Seat; them: Seat; partner: string; code: string }) {
  const { height: windowHeight } = useWindowDimensions();
  const { binders, folders, appliedTrades, completeTrade } = useStore();
  const [binderId, setBinderId] = useState(DEFAULT_BINDER_ID);
  const key = room.done ? `${code}:${room.done.at}` : '';
  const open = !!room.done && !appliedTrades.includes(key);
  const getCount = offerCount(room.offer[them]);

  function finish() {
    const { missing } = completeTrade({ key, partner, give: room.offer[you], get: room.offer[them], toBinderId: binderId });
    leaveTrade(false);
    router.back();
    showMenu(
      'Trade Added To Your Collection',
      `${missing ? `${plural(missing, 'card')} you gave weren't in your binders open for trades anymore, so they weren't taken out. ` : ''}You can undo it from History.`
    );
  }

  return (
    <Modal visible={open} animationType="slide" transparent>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' }}>
        <SafeAreaView edges={['bottom']} style={{ backgroundColor: colors.surface, borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 16, gap: 12 }}>
          <Text style={[styles.h2, { color: colors.accent }]}>Trade Done</Text>
          <Text style={styles.text}>
            You give {partner} {plural(offerCount(room.offer[you]), 'card')} and get {plural(getCount, 'card')}. The cards you give come out of your binders open for trades.
          </Text>
          {getCount ? (
            <>
              <Text style={[styles.text, { fontWeight: '700' }]}>Put the {plural(getCount, 'card')} you get in:</Text>
              {/* The binders right here (not another sheet on top), with the chosen one checked. */}
              <ScrollView style={[styles.box, { maxHeight: windowHeight * 0.3 }]}>
                {inScreenOrder(binders, folders, 'binder').map((b) => (
                  <Pressable
                    key={b.id}
                    onPress={() => setBinderId(b.id)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: b.id === binderId }}
                    style={({ pressed }) => [styles.row, { paddingVertical: 12 }, pressed && { backgroundColor: colors.surface2 }]}
                  >
                    <Text style={[styles.name, { flex: 1 }]}>{b.name}</Text>
                    <Text style={{ color: colors.accent, fontWeight: '800', width: 24, textAlign: 'right' }}>{b.id === binderId ? '✓' : ''}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            </>
          ) : null}
          <Button title="Add To My Collection" onPress={finish} />
        </SafeAreaView>
      </View>
    </Modal>
  );
}
