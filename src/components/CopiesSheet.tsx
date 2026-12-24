/**
 * Copies: everything about one deck card's real copies in one sheet, opened by the Copies button
 * on the card's row. Your copies in the deck (and Change Owned Printing to fix their printing), which
 * printings the deck asks for (Change Printing), adding copies (Pull, Swap In, Mark As Owned), and
 * putting them back (Return Extra, Return To Collection).
 *
 * Actions that need a sheet of their own (Pull's choices, Mark As Owned, Change Printing) close
 * this one first; the deck screen opens the next (see onAction).
 */
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { deckCount, pulledEntries, slotStatus } from '../deck/copies';
import { listName, printingName } from '../scan/printings';
import { useStore } from '../store/useStore';
import { plural } from '../textFormat';
import { colors } from '../theme';
import type { Card, Deck } from '../types';
import { Modal } from './Modal';
import { Button, CardImage, SheetHeader, Stepper, styles } from './ui';

/** What the deck screen does for a button here (after this sheet closes). */
export type CopiesAction = 'pull' | 'markOwned' | 'changePrinting' | 'returnExtra' | 'returnAll';

/** A titled group of the sheet. */
function Group({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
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

/** A printing with its picture: "Box Topper ×2 · stand-in". */
function PrintingLine({ card, line, right }: { card: Card; line: string; right?: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <CardImage card={card} width={48} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.name}>{printingName(card)}</Text>
        <Text style={styles.muted}>{line}</Text>
      </View>
      {right}
    </View>
  );
}

/** Change Owned Printing: how many copies, and which printing they really are. */
function Relabel({
  from,
  max,
  choices,
  onCancel,
  onDone,
}: {
  from: Card;
  max: number;
  choices: Card[];
  onCancel: () => void;
  onDone: (n: number, to: Card) => void;
}) {
  const [n, setN] = useState(max);
  const [to, setTo] = useState<Card | null>(choices.length === 1 ? choices[0] : null);
  return (
    <View style={{ gap: 10, backgroundColor: colors.surface2, borderRadius: 12, padding: 12 }}>
      <Text style={styles.text}>Which printing are these {printingName(from)} copies?</Text>
      {max > 1 ? <Stepper label="Copies to change" value={n} onChange={(v) => setN(Math.min(max, Math.max(1, v)))} /> : null}
      {choices.map((c) => {
        const picked = to?.id === c.id;
        return (
          <Pressable
            key={c.id}
            onPress={() => setTo(c)}
            accessibilityRole="radio"
            accessibilityState={{ selected: picked }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 8, borderRadius: 10, borderWidth: 2, borderColor: picked ? colors.accent : 'transparent', backgroundColor: colors.surface }}
          >
            <CardImage card={c} width={40} />
            <Text style={[styles.text, { flex: 1 }]}>{printingName(c)}</Text>
            <Text style={{ color: picked ? colors.accent : colors.muted, fontSize: 18 }}>{picked ? '●' : '○'}</Text>
          </Pressable>
        );
      })}
      <Button title={to ? `Change ${n} To ${printingName(to)}` : 'Choose A Printing'} disabled={!to} onPress={() => to && onDone(n, to)} />
      <Button title="Cancel" kind="ghost" onPress={onCancel} />
    </View>
  );
}

export function CopiesSheet({ deck, slotId, onAction, onClose }: { deck: Deck; slotId: string | null; onAction: (a: CopiesAction) => void; onClose: () => void }) {
  const { cardCache, collection, relabelInDeck, swapInExact } = useStore();
  const [relabeling, setRelabeling] = useState<string | null>(null);
  useEffect(() => setRelabeling(null), [slotId]);
  const st = slotId ? slotStatus(deck, slotId, cardCache, collection) : null;
  if (!slotId || !st) return null;

  const name = listName(st.slot.name);
  const extra = Math.max(0, st.inDeck - st.needed);
  // Same count as Pull All; with Exact Printings Only, Pull offers the others as stand-ins.
  const canPull = Math.min(st.needed - st.inDeck, st.availableExact + st.availableOther);
  const printings = st.printings.map((p) => p.card);
  // Every printing (and stand-in Action Point) you own, wherever it is.
  const owned = [...st.printings, ...st.others].filter((p) => p.inBinders + p.inDecks > 0);

  // Copies in this slot, one line per printing (marked owned and pulled together).
  const inDeck = new Map<string, number>();
  for (const p of pulledEntries(deck)) if (p.slot === slotId) inDeck.set(p.cardId, (inDeck.get(p.cardId) ?? 0) + p.n);
  const asks = printings.map((c) => ({ card: c, n: deckCount(deck, c.id) })).filter((a) => a.n > 0);

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
        <View style={{ padding: 16, paddingBottom: 8 }}>
          <SheetHeader title={name} close="Done" onClose={onClose} />
        </View>
        <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 0, gap: 12, paddingBottom: 40 }}>
          <Text style={styles.muted}>
            {Math.min(st.inDeck, st.needed)} of {st.needed} in this deck{st.standIns ? ` (${plural(st.standIns, 'stand-in')})` : ''}
            {extra ? ` · ${extra} extra` : ''}.
          </Text>
          <Text style={styles.muted}>
            You own:{' '}
            {owned.length ? owned.map((p) => `${printingName(p.card)} ×${p.inBinders + p.inDecks}${p.inBinders ? ` (${p.inBinders} in binders)` : ''}`).join(' · ') : 'none'}
          </Text>

          <Group title="Your Copies In This Deck" note={inDeck.size ? 'Cards you own that are in this deck. Wrong printing? Change it here.' : "You don't have any copies in this deck yet. Add them below."}>
            {[...inDeck].map(([cardId, n]) => {
              const card = cardCache[cardId];
              if (!card) return null;
              const choices = printings.filter((c) => c.id !== cardId);
              return (
                <View key={cardId} style={{ gap: 8 }}>
                  <PrintingLine card={card} line={`×${n}${cardId !== slotId ? ' · stand-in' : ''}`} />
                  {relabeling === cardId ? (
                    <Relabel
                      from={card}
                      max={n}
                      choices={choices}
                      onCancel={() => setRelabeling(null)}
                      onDone={(k, to) => {
                        relabelInDeck(deck.id, slotId, cardId, to.id, k);
                        setRelabeling(null);
                      }}
                    />
                  ) : choices.length ? (
                    <Button title="Change Owned Printing" kind="ghost" onPress={() => setRelabeling(cardId)} />
                  ) : null}
                </View>
              );
            })}
          </Group>

          <Group title="The Deck Asks For" note="The printings this deck wants. Copies of other printings stand in until you have these.">
            {asks.map((a) => (
              <PrintingLine key={a.card.id} card={a.card} line={plural(a.n, 'copy', 'copies')} />
            ))}
            {printings.length > 1 && st.needed > 0 ? <Button title="Change Printing" kind="ghost" onPress={() => onAction('changePrinting')} /> : null}
          </Group>

          {canPull > 0 || (st.standIns && st.availableExact) || st.inDeck < st.needed ? (
            <Group title="Add Copies">
              {canPull > 0 ? <Button title={`Pull ${canPull} From Your Binders`} onPress={() => onAction('pull')} /> : null}
              {st.standIns && st.availableExact ? <Button title={`Swap In 1 ${printingName(st.slot)}`} kind="ghost" onPress={() => swapInExact(deck.id, slotId)} /> : null}
              {st.inDeck < st.needed ? <Button title="Mark As Owned" kind="ghost" onPress={() => onAction('markOwned')} /> : null}
              {st.inDeck < st.needed ? <Text style={styles.muted}>Mark As Owned adds copies you have but never added to the app, straight into this deck.</Text> : null}
            </Group>
          ) : null}

          {st.inDeck > 0 ? (
            <Group title="Put Copies Back">
              {extra > 0 ? <Button title={`Return ${extra} Extra`} kind="ghost" onPress={() => onAction('returnExtra')} /> : null}
              {st.needed > 0 ? <Button title="Return To Collection" kind="danger" onPress={() => onAction('returnAll')} /> : null}
            </Group>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
