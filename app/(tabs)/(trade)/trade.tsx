/**
 * Trade tab: start a trade (show its QR code and code) or join one (scan the other phone's QR code, or type the code). Once both
 * people are in, the trade itself opens (app/trade/room.tsx). Starting or joining first asks for
 * a nickname and the binders open for trades (TradeSetup).
 */
import { nav } from '../../../src/nav';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Share, Text, View } from 'react-native';
import { QrCode } from '../../../src/components/QrCode';
import { TradeJoin } from '../../../src/components/TradeJoin';
import { TradeSetup } from '../../../src/components/TradeSetup';
import { Button, styles } from '../../../src/components/ui';
import { useStore } from '../../../src/store/useStore';
import { colors } from '../../../src/theme';
import { dailyResetLabel, dateTimeLabel } from '../../../src/time';
import { parseSourceTime } from '../../../src/catalog/sync';
import { leaveTrade, other, startTrade, tradeLink, useTradeRoom } from '../../../src/trade/room';

export default function TradeScreen() {
  const { status, code, you, room, problem } = useTradeRoom();
  /** The nickname and binders sheet, before starting or joining. */
  const [setup, setSetup] = useState<'start' | 'join' | null>(null);
  const [joining, setJoining] = useState(false);
  const partner = you && room?.people[other(you)];
  const sourceAt = useStore((st) => st.catalogSourceAt);
  const pricesAt = sourceAt ? parseSourceTime(sourceAt) : 0;
  const applied = useStore((st) => !!room?.done && st.appliedTrades.includes(`${code}:${room.done.at}`));
  // A trade that's still going (one that ended, or was already added to the collection, isn't).
  const inTrade = status !== 'idle' && status !== 'ended' && !room?.closed && !applied;

  // Both people are in: open the trade.
  useEffect(() => {
    if (inTrade && partner) nav.push('/trade/room');
  }, [inTrade && !!partner]);

  // Waiting for the other person after starting a trade: the QR code and the code.
  if (inTrade && code && !partner) {
    const spaced = `${code.slice(0, 3)} ${code.slice(3)}`;
    return (
      <ScrollView style={styles.screen} contentContainerStyle={{ padding: 16, gap: 14, alignItems: 'stretch' }}>
        <Text style={[styles.h2, { textAlign: 'center' }]}>{you === 'A' || status === 'starting' ? 'Waiting For Someone To Join' : 'Joining The Trade'}</Text>
        {status === 'starting' || status === 'joining' ? (
          <ActivityIndicator color={colors.accent} style={{ marginVertical: 40 }} />
        ) : (
          <>
            <Text style={[styles.muted, { textAlign: 'center' }]}>On the other phone, open ArenaBox's Trade tab, tap Join A Trade, and scan this code. Or tell them the code.</Text>
            <QrCode value={tradeLink(code)} size={240} />
            <Text style={{ color: colors.text, fontSize: 40, fontWeight: '800', textAlign: 'center', letterSpacing: 4 }} accessibilityLabel={`Code ${code.split('').join(' ')}`}>
              {spaced}
            </Text>
            <Button title="Share The Code" kind="ghost" onPress={() => Share.share({ message: `Join my ArenaBox trade with code ${spaced}, or open ${tradeLink(code)}` })} />
          </>
        )}
        {status === 'lost' ? <Text style={[styles.muted, { textAlign: 'center', color: colors.warn }]}>Reconnecting…</Text> : null}
        <Button title="Cancel" kind="ghost" onPress={() => leaveTrade()} />
      </ScrollView>
    );
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
      <View style={[styles.box, { padding: 12, gap: 4, borderLeftWidth: 4, borderLeftColor: colors.accent }]}>
        <Text style={[styles.text, { fontWeight: '700' }]}>Before You Trade</Text>
        <Text style={styles.muted}>
          Values are TCGplayer Market Prices{pricesAt ? ` as of ${dateTimeLabel(pricesAt)}` : ''}. They're TCGplayer's estimates, so they aren't always accurate.
        </Text>
        <Text style={styles.muted}>
          To keep trading free, all ArenaBox players share one daily limit. If it's reached, trading stops for everyone until it resets at {dailyResetLabel()} your time.
        </Text>
      </View>

      {inTrade && partner ? <Button title={`Back To Your Trade With ${partner.nickname}`} onPress={() => nav.push('/trade/room')} /> : null}
      {problem ? <Text style={{ color: colors.warn, fontWeight: '600' }}>{problem}</Text> : null}

      <Text style={[styles.h2, { marginTop: 4 }]}>Trade In Person Or Over A Call</Text>
      <Text style={styles.muted}>One of you starts a trade and the other joins by scanning its QR code or typing its 6-digit code. You each pick cards from the other's binders open for trades, see the TCGplayer Market Prices, and both accept.</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button title="Start A Trade" onPress={() => setSetup('start')} style={{ flex: 1 }} />
        <Button title="Join A Trade" kind="ghost" onPress={() => setSetup('join')} style={{ flex: 1 }} />
      </View>

      <TradeSetup
        mode={setup}
        onClose={() => setSetup(null)}
        onContinue={() => {
          const next = setup;
          setSetup(null);
          // One sheet at a time on iOS: the next opens once this one has closed.
          if (next === 'start') void startTrade();
          else setTimeout(() => setJoining(true), 500);
        }}
      />
      <TradeJoin visible={joining} onClose={() => setJoining(false)} />
    </ScrollView>
  );
}
