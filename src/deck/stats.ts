/**
 * A deck's numbers for the Deck Stats sheet: how its 50 cards spread over energy cost, energy
 * made, BP, AP cost, trigger and type. Counts are copies (4 of a card count 4). Action Points
 * aren't part of the 50, so they're left out.
 */
import { attr, cardType, generated, num, triggerKind } from '../filters';
import type { Card } from '../types';

/** One bar: its label and how many cards. */
export interface Bar {
  label: string;
  count: number;
}

export interface DeckStats {
  /** Cards counted (those whose details the app has). */
  total: number;
  /** Energy cost 0 to 7, then 8+. No cost in the data counts as 0, like the sort. */
  cost: Bar[];
  /** Energy made: none, 1, 1+, 2, 2+, 3 or more. */
  generated: Bar[];
  /** Characters' BP, by value (+ and - count with their number). */
  bp: Bar[];
  ap: Bar[];
  triggers: Bar[];
  types: Bar[];
}

const TRIGGER_ORDER = ['Active', 'Color', 'Special', 'Final', 'Draw', 'Get', 'Raid', 'Other', 'None'];
const TYPE_ORDER = ['Character', 'Event', 'Site', 'Other'];

/** Counts as bars in a given order (labels with no cards are left out unless keep says so). */
function bars(counts: Map<string, number>, order: string[], keep = false): Bar[] {
  const labels = [...order, ...[...counts.keys()].filter((k) => !order.includes(k))];
  return labels.map((label) => ({ label, count: counts.get(label) ?? 0 })).filter((b) => keep || b.count);
}

export function deckStats(cards: Record<string, number>, cardCache: Record<string, Card>): DeckStats {
  const cost = new Map<string, number>();
  const made = new Map<string, number>();
  const bp = new Map<number, number>();
  const ap = new Map<string, number>();
  const triggers = new Map<string, number>();
  const types = new Map<string, number>();
  const add = <K,>(m: Map<K, number>, k: K, n: number) => m.set(k, (m.get(k) ?? 0) + n);
  let total = 0;

  for (const [id, n] of Object.entries(cards)) {
    const c = cardCache[id];
    if (!c) continue;
    total += n;
    const e = num(attr(c, 'energy')) ?? 0;
    add(cost, e >= 8 ? '8+' : String(e), n);
    const g = generated(c);
    add(made, g.count >= 3 ? '3+' : g.count ? g.key : 'None', n);
    const b = num(String(attr(c, 'bp') ?? '').replace(/[+\-±]$/, ''));
    if (cardType(c) === 'Character' && b !== undefined) add(bp, b, n);
    const a = num(attr(c, 'ap'));
    if (a !== undefined) add(ap, String(a), n);
    add(triggers, triggerKind(c), n);
    add(types, cardType(c), n);
  }
  return {
    total,
    cost: bars(cost, ['0', '1', '2', '3', '4', '5', '6', '7', '8+'], true),
    generated: bars(made, ['None', '1', '1+', '2', '2+', '3+'], true),
    bp: [...bp].sort((x, y) => x[0] - y[0]).map(([v, count]) => ({ label: String(v), count })),
    ap: bars(ap, ['1', '2']),
    triggers: bars(triggers, TRIGGER_ORDER),
    types: bars(types, TYPE_ORDER),
  };
}
