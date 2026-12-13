/**
 * Deck Stats: how a deck's 50 cards spread over energy cost (the curve), energy made, BP, AP cost,
 * trigger and type, as bar charts: upright bars for the curves (cost, energy made), bars across for
 * the rest, whose names need room. Opened by the Stats button on a deck's page.
 */
import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Bar, deckStats } from '../deck/stats';
import { useStore } from '../store/useStore';
import { plural } from '../textFormat';
import { colors } from '../theme';
import type { Deck } from '../types';
import { Modal } from './Modal';
import { SheetHeader, styles } from './ui';

/** Tallest bar's height. */
const CHART_HEIGHT = 120;

/** Vertical bars with each count above its bar and the label under it. */
function BarChart({ bars }: { bars: Bar[] }) {
  const most = Math.max(1, ...bars.map((b) => b.count));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6 }} accessible accessibilityLabel={bars.map((b) => `${b.label}: ${b.count}`).join(', ')}>
      {bars.map((b) => (
        <View key={b.label} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
          <Text style={[styles.text, { fontWeight: '700' }]}>{b.count}</Text>
          <View
            style={{
              width: '100%',
              height: Math.max(b.count ? 4 : 2, (b.count / most) * CHART_HEIGHT),
              borderRadius: 4,
              backgroundColor: b.count ? colors.accent : colors.surface2,
            }}
          />
          <Text style={[styles.muted, { textAlign: 'center' }]}>{b.label}</Text>
        </View>
      ))}
    </View>
  );
}

/**
 * Bars that run across, one row per value: the name on the left (with a whole line to itself, so
 * long names and large text fit), then the bar and its count. For named groups like triggers.
 */
function RowChart({ bars }: { bars: Bar[] }) {
  const most = Math.max(1, ...bars.map((b) => b.count));
  return (
    <View style={{ gap: 8 }} accessible accessibilityLabel={bars.map((b) => `${b.label}: ${b.count}`).join(', ')}>
      {bars.map((b) => (
        <View key={b.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Text style={[styles.text, { width: '30%' }]}>{b.label}</Text>
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ flex: b.count / most, height: 18, borderRadius: 4, backgroundColor: colors.accent }} />
            <View style={{ flex: 1 - b.count / most }} />
          </View>
          <Text style={[styles.text, { fontWeight: '700', minWidth: 24, textAlign: 'right' }]}>{b.count}</Text>
        </View>
      ))}
    </View>
  );
}

/** A titled chart with a line under the title. */
function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <View style={[styles.box, { padding: 14, gap: 10 }]}>
      <View style={{ gap: 2 }}>
        <Text style={styles.h2}>{title}</Text>
        {note ? <Text style={styles.muted}>{note}</Text> : null}
      </View>
      {children}
    </View>
  );
}

export function DeckStats({ deck, onClose }: { deck: Deck | null; onClose: () => void }) {
  const cardCache = useStore((s) => s.cardCache);
  const st = deck ? deckStats(deck.cards, cardCache) : null;
  return (
    <Modal visible={!!deck} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
        <View style={{ padding: 16, paddingBottom: 8 }}>
          <SheetHeader title="Deck Stats" close="Done" onClose={onClose} />
        </View>
        {st ? (
          <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 0, gap: 12, paddingBottom: 40 }}>
            <Text style={styles.muted}>
              {deck?.name}: {plural(st.total, 'card')}, not counting Action Points.
            </Text>
            <Section title="Energy Cost">
              <BarChart bars={st.cost} />
            </Section>
            <Section title="Energy Made">
              <BarChart bars={st.generated} />
            </Section>
            {st.bp.length ? (
              <Section title="BP" note="Characters only. A 4000+ or 4000- card counts as 4000.">
                <RowChart bars={st.bp} />
              </Section>
            ) : null}
            <Section title="Triggers">
              <RowChart bars={st.triggers} />
            </Section>
            <Section title="AP Cost">
              <RowChart bars={st.ap} />
            </Section>
            <Section title="Card Types">
              <RowChart bars={st.types} />
            </Section>
          </ScrollView>
        ) : null}
      </SafeAreaView>
    </Modal>
  );
}
