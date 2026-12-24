/**
 * Deck Odds, under the charts on the Deck Stats sheet: the chance of having each card (and each
 * group of cards) in hand, what your life cards hold, what taking damage turns over, and how
 * it's all worked out. The math is in src/deck/odds.ts.
 */
import React, { useMemo, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import {
  DECK_SIZE,
  HAND_TRIGGERS,
  LIFE_SIZE,
  cardsFromDamage,
  chanceInHand,
  triggerCounts,
  triggerOdds,
} from '../deck/odds';
import { attr, cardType, num } from '../filters';
import { shortNumber } from '../scan/parse';
import { joinWords, plural } from '../textFormat';
import { colors } from '../theme';
import type { Card } from '../types';
import { Stepper, styles } from './ui';

/** A titled box with an optional note under the title (the Deck Stats sheet's sections). */
export function StatSection({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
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

/** "46.4%"; very small and very large chances say so rather than round to 0% or 100%. */
export function pct(p: number): string {
  const v = p * 100;
  if (v > 0 && v < 0.05) return '<0.1%';
  if (v < 100 && v > 99.95) return '>99.9%';
  return `${v.toFixed(1)}%`;
}

/** A table: a name column that wraps, then right-aligned number columns. */
function Table({ head, rows }: { head: string[]; rows: { key: string; name: string; sub?: string; values: string[] }[] }) {
  const cell = { minWidth: 64, textAlign: 'right' as const };
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Text style={[styles.muted, { flex: 1 }]}>{head[0]}</Text>
        {head.slice(1).map((h) => (
          <Text key={h} style={[styles.muted, cell]}>
            {h}
          </Text>
        ))}
      </View>
      {rows.map((r) => (
        <View
          key={r.key}
          style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}
          accessible
          accessibilityLabel={`${r.name}${r.sub ? `, ${r.sub}` : ''}: ${head.slice(1).map((h, i) => `${h} ${r.values[i]}`).join(', ')}`}
        >
          <View style={{ flex: 1, gap: 1 }}>
            <Text style={styles.text}>{r.name}</Text>
            {r.sub ? <Text style={styles.muted}>{r.sub}</Text> : null}
          </View>
          {r.values.map((v, i) => (
            <Text key={i} style={[styles.text, cell, { fontWeight: i === 0 ? '700' : '400' }]}>
              {v}
            </Text>
          ))}
        </View>
      ))}
    </View>
  );
}

// ---- Formulas, drawn like typeset math: stacked fractions and "choose" brackets. ----

const MATH_FONT = Platform.select({ ios: 'Times New Roman', default: 'serif' });
const mathText = () => [styles.text, { fontFamily: MATH_FONT, fontSize: 17 }];

/** Math text (letters in italics, like typeset math). */
const M = ({ children, plain }: { children: React.ReactNode; plain?: boolean }) => (
  <Text style={[...mathText(), plain ? null : { fontStyle: 'italic' }]}>{children}</Text>
);

/** A small lowered number after a letter, like the 1 in p₁. */
const Sub = ({ children }: { children: string }) => <Text style={[...mathText(), { fontSize: 12, alignSelf: 'flex-end', marginBottom: 2 }]}>{children}</Text>;

/** a over b with a line between. */
function Frac({ top, bottom }: { top: React.ReactNode; bottom: React.ReactNode }) {
  return (
    <View style={{ alignItems: 'center', marginHorizontal: 3 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 2 }}>{top}</View>
      <View style={{ alignSelf: 'stretch', height: 1, backgroundColor: colors.text, marginVertical: 2 }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 2 }}>{bottom}</View>
    </View>
  );
}

/** "a choose b": the number of ways to pick b cards out of a, as a stacked pair in tall brackets. */
function Choose({ a, b }: { a: string; b: string }) {
  const paren = [...mathText(), { fontSize: 38, fontWeight: '200' as const, lineHeight: 44 }];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <Text style={paren}>(</Text>
      <View style={{ alignItems: 'center' }}>
        <M>{a}</M>
        <M>{b}</M>
      </View>
      <Text style={paren}>)</Text>
    </View>
  );
}

/** One formula on a line of its own (it wraps if the screen is narrow). */
const Formula = ({ children, label }: { children: React.ReactNode; label: string }) => (
  <View
    style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', paddingVertical: 4, gap: 2 }}
    accessible
    accessibilityLabel={label}
  >
    {children}
  </View>
);

/** A paragraph of the explanation. */
const P = ({ children }: { children: React.ReactNode }) => <Text style={[styles.text, { lineHeight: 21 }]}>{children}</Text>;

/** How the numbers are worked out, in plain words, with the formulas, and what they leave out. */
function HowItWorks() {
  return (
    <StatSection title="How These Are Worked Out">
      <P>
        Every number here is worked out exactly from the deck list, with no simulation, so it's the same every time. It's the
        same idea as drawing names from a hat: count the ways to get a hand without the card, and compare that with every hand
        you could get.
      </P>
      <Text style={styles.h2}>Not getting a card</Text>
      <P>
        You see <M>n</M> cards from a deck of <M>N</M>, and <M>k</M> of them are the card you want (say, 4 copies). The chance
        that none of the <M>n</M> is a copy:
      </P>
      <Formula label="P of none equals N minus k choose n, divided by N choose n">
        <M>P</M>
        <M plain>(none) = </M>
        <Frac top={<Choose a="N − k" b="n" />} bottom={<Choose a="N" b="n" />} />
      </Formula>
      <P>
        The bracket is "choose": the number of different groups of <M>n</M> cards you could pick. On top are the hands with no
        copy; underneath, every possible hand. Having at least one copy is everything else:
      </P>
      <Formula label="P of at least one equals 1 minus P of none">
        <M>P</M>
        <M plain>(at least one) = 1 − </M>
        <M>P</M>
        <M plain>(none)</M>
      </Formula>
      <P>
        For your opening hand, <M>N</M> = 50 and <M>n</M> = 7. After that, every card that comes to your hand adds 1 to{' '}
        <M>n</M>: a draw, the extra draw, a Draw trigger, a card effect, or a life card added to your hand (you've never seen
        your life cards, so one is as random as the top of the deck).
      </P>

      <Text style={styles.h2}>With a mulligan</Text>
      <P>
        This column assumes you mulligan when your first seven has no copy. Those seven go to the bottom, so your new seven
        come from the other 43 cards, which still hold every copy. Then the deck is reshuffled, still 43 cards with every copy
        in it, and your next <M>x</M> cards come from there:
      </P>
      <Formula label="P equals p1 plus, 1 minus p1, times 1 minus q">
        <M>P</M>
        <M plain> = </M>
        <M>p</M>
        <Sub>1</Sub>
        <M plain> + (1 − </M>
        <M>p</M>
        <Sub>1</Sub>
        <M plain>)(1 − </M>
        <M>q</M>
        <M plain>)</M>
      </Formula>
      <Formula label="q equals 43 minus k choose 7 over 43 choose 7, times 43 minus k choose x over 43 choose x">
        <M>q</M>
        <M plain> = </M>
        <Frac top={<Choose a="43 − k" b="7" />} bottom={<Choose a="43" b="7" />} />
        <M plain>×</M>
        <Frac top={<Choose a="43 − k" b="x" />} bottom={<Choose a="43" b="x" />} />
      </Formula>
      <P>
        Here <M>p</M>₁ is the chance your first seven had a copy, and <M>q</M> is the chance of missing again: in the new seven
        and in the <M>x</M> cards after.
      </P>

      <Text style={styles.h2}>Life cards and damage</Text>
      <P>
        Your seven life cards come off the deck right after your hand, face down, so they're seven random cards. If <M>k</M>{' '}
        cards in the deck have a trigger, you can expect this many in your life:
      </P>
      <Formula label="expected equals 7 k over 50">
        <M plain>expected = </M>
        <Frac top={<M plain>7 × <M>k</M></M>} bottom={<M plain>50</M>} />
      </Formula>
      <P>The chance of exactly <M>j</M> of them in your life:</P>
      <Formula label="P of exactly j equals k choose j times 50 minus k choose 7 minus j, over 50 choose 7">
        <M>P</M>
        <M plain>(exactly </M>
        <M>j</M>
        <M plain>) = </M>
        <Frac
          top={
            <>
              <Choose a="k" b="j" />
              <Choose a="50 − k" b="7 − j" />
            </>
          }
          bottom={<Choose a="50" b="7" />}
        />
      </Formula>
      <P>
        Your opponent picks which life card to take, but it's face down, so each point of damage turns over a random one.
        After <M>d</M> damage, the chance of at least one trigger of a kind is the first formula with <M>n</M> = <M>d</M>, and
        the cards you can expect to get from Draw, Get, and Raid triggers is <M>d</M> × <M>k</M> ÷ 50.
      </P>

      <Text style={styles.h2}>What it doesn't know</Text>
      <P>• It assumes a well-shuffled deck. It knows the deck list, not your game.</P>
      <P>
        • Effects that search your deck, look at its top cards or shuffle it change the odds, and aren't counted. Count only
        the cards that actually came to your hand.
      </P>
      <P>
        • The mulligan column assumes you mulligan only to find that card. If you'd mulligan for other reasons, or keep a hand
        without it, your odds are between the two columns.
      </P>
      <P>
        • Life odds don't count your mulligan. Keeping a hand because it has a card leaves slightly fewer of that card for your
        life; the difference is a fraction of a percent.
      </P>
      <P>
        • A Raid trigger gives you the card only when you don't Raid instead, so cards from damage are "up to". A Final
        trigger's new life card isn't counted.
      </P>
      <P>• Percentages are rounded to one decimal place.</P>
    </StatSection>
  );
}

/** One card number in the deck: all its printings count as the same card. */
interface OddsCard {
  key: string;
  name: string;
  number: string;
  copies: number;
  cost: number;
  type: string;
}

function oddsCards(cards: Record<string, number>, cardCache: Record<string, Card>): OddsCard[] {
  const byNumber = new Map<string, OddsCard & { most: number }>();
  for (const [id, n] of Object.entries(cards)) {
    const c = cardCache[id];
    if (!c || !n) continue;
    const number = shortNumber(c.number) || id;
    const row = byNumber.get(number);
    if (row) {
      row.copies += n;
      // Name it after the printing with the most copies.
      if (n > row.most) Object.assign(row, { name: c.name, most: n });
    } else {
      byNumber.set(number, { key: number, name: c.name, number, copies: n, most: n, cost: num(attr(c, 'energy')) ?? 0, type: cardType(c) });
    }
  }
  return [...byNumber.values()].sort((a, b) => b.copies - a.copies || a.name.localeCompare(b.name));
}

const MAX_MORE = 30;

export function DeckOdds({ cards, cardCache, total }: { cards: Record<string, number>; cardCache: Record<string, Card>; total: number }) {
  const [more, setMore] = useState(0);
  const [damage, setDamage] = useState(1);
  const list = useMemo(() => oddsCards(cards, cardCache), [cards, cardCache]);
  const triggers = useMemo(() => triggerCounts(cards, cardCache), [cards, cardCache]);

  if (total !== DECK_SIZE) {
    return (
      <StatSection title="Odds">
        <Text style={styles.muted}>Odds show once the deck has exactly 50 cards. It has {plural(total, 'card')} now.</Text>
      </StatSection>
    );
  }

  const seen = 7 + more;
  const head = [more ? `After ${plural(more, 'more card')}` : 'Opening hand', 'Chance', 'Mulligan'];
  const cardRows = list.map((c) => {
    const o = chanceInHand(c.copies, more);
    return { key: c.key, name: c.name, sub: `${c.number} · ${plural(c.copies, 'copy', 'copies')}`, values: [pct(o.plain), pct(o.mulligan)] };
  });

  // Groups: each energy cost, then each card type.
  const groups = new Map<string, { name: string; copies: number; order: number }>();
  const addGroup = (key: string, name: string, n: number, order: number) => {
    const g = groups.get(key) ?? { name, copies: 0, order };
    g.copies += n;
    groups.set(key, g);
  };
  for (const c of list) {
    addGroup(`cost${c.cost}`, `Energy cost ${c.cost}`, c.copies, c.cost);
    addGroup(`type${c.type}`, `${c.type}s`, c.copies, 100);
  }
  const groupRows = [...groups.entries()]
    .sort((a, b) => a[1].order - b[1].order || a[1].name.localeCompare(b[1].name))
    .map(([key, g]) => {
      const o = chanceInHand(g.copies, more);
      return { key, name: g.name, sub: plural(g.copies, 'card'), values: [pct(o.plain), pct(o.mulligan)] };
    });

  const kinds = [...triggers.entries()].sort((a, b) => b[1] - a[1]);
  const lifeRows = kinds.map(([kind, count]) => {
    const t = triggerOdds(kind, count, damage);
    const spread = [0, 1, 2].map((j) => `${j}: ${pct(t.spread[j])}`).concat(`3+: ${pct(t.spread.slice(3).reduce((a, b) => a + b, 0))}`);
    return { key: kind, name: kind === 'None' ? 'No trigger' : kind, sub: `${plural(count, 'card')} · ${spread.join(' · ')}`, values: [t.expected.toFixed(2), pct(t.atLeastOne)] };
  });
  const gain = cardsFromDamage(triggers, damage);
  // Each trigger kind, then the cards they add to your hand, all in one table.
  const damageRows = [
    ...kinds.map(([kind, count]) => ({
      key: kind,
      name: kind === 'None' ? 'No trigger' : kind,
      sub: plural(count, 'card'),
      values: [((damage * count) / DECK_SIZE).toFixed(2), pct(triggerOdds(kind, count, damage).byDamage)],
    })),
    {
      key: 'hand',
      name: 'Cards to your hand',
      sub: `${joinWords([...HAND_TRIGGERS])} triggers · ${plural(gain.count, 'card')}`,
      values: [gain.expected.toFixed(2), pct(gain.atLeastOne)],
    },
  ];

  return (
    <>
      <StatSection
        title="Odds Of Having A Card"
        note="The chance of at least one copy in your hand. Mulligan: if your first seven has no copy, you mulligan once."
      >
        <View style={{ gap: 4 }}>
          <Stepper label="Cards after your opening hand" value={more} onChange={(n) => setMore(Math.min(MAX_MORE, n))} />
          <Text style={styles.muted}>
            Count every card that came to your hand: draws, the extra draw, Draw triggers, card effects, and life cards added to
            your hand. That's {plural(seen, 'card')} seen.
          </Text>
        </View>
        <Table head={head} rows={cardRows} />
      </StatSection>

      <StatSection title="Odds By Group" note={`The chance of at least one card of each group ${more ? `in your hand after ${plural(more, 'more card')}` : 'in your opening hand'}.`}>
        <Table head={['Group', 'Chance', 'Mulligan']} rows={groupRows} />
      </StatSection>

      <StatSection title="Life Cards" note={`What your ${LIFE_SIZE} life cards hold. Under each: the chance of 0, 1, 2, or 3 or more.`}>
        <Table head={['Trigger', 'Expected', 'At least 1']} rows={lifeRows} />
      </StatSection>

      <StatSection
        title="Taking Damage"
        note={`What the life cards you lose show: how many of each trigger to expect, and the chance of at least one.${gain.raid ? ' Raid adds the card to your hand only when you don\'t Raid instead, so cards to your hand are "up to".' : ''}`}
      >
        <Stepper label="Damage taken" value={damage} onChange={(n) => setDamage(Math.min(LIFE_SIZE, Math.max(1, n)))} />
        <Table head={['Trigger', 'Expected', 'At least 1']} rows={damageRows} />
      </StatSection>

      <HowItWorks />
    </>
  );
}
