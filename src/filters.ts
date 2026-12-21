/**
 * Filters and sorts shared by every card list (Search, set pages, binders, Add Cards, decks).
 * Within one group of options, a card matches any of them ("Red or Blue"); across groups it must
 * match all ("Red and Cost 3"). Each kind of list remembers its own choices (store: listFilters).
 */
import { cardColors, DECK_COLORS, isActionPoint, seriesCode } from './deck/catalog';
import { compareCards, shortNumber } from './scan/parse';
import { isFoilPrinting } from './scan/printings';
import { compareText } from './textFormat';
import type { Card } from './types';

/** Raid cards only, none of them, or either. */
type RaidFilter = 'only' | 'none' | null;

/** The sorts a list can offer (see SORTS). */
export type SortKey = 'name' | 'number' | 'value' | 'energy' | 'ap' | 'generated' | 'rarity' | 'recent' | 'missing';

/** The filter groups that offer options to pick (Raid is separate: it's one or the other). */
export const GROUPS = ['colors', 'sets', 'energy', 'generated', 'ap', 'types', 'triggers', 'rarities', 'art'] as const;
export type FilterGroup = (typeof GROUPS)[number];

/** Everything chosen in a list's filter sheet. Empty arrays and null mean "any". */
export interface CardFilter {
  colors: string[];
  /** Series codes ("CGH"). */
  sets: string[];
  /** Required energy, as text ("0", "3", "7"). */
  energy: string[];
  /** Energy produced: "1", "1+", "2", "2+", "3", "3+". */
  generated: string[];
  /** Action point cost ("1", "2"). */
  ap: string[];
  types: string[];
  /** 'only': cards with a Raid ability; 'none': cards without one; null: either. */
  raid: RaidFilter;
  triggers: string[];
  /** Base rarity ("SR" covers SR★ and SR★★; the stars are Art Type). */
  rarities: string[];
  art: string[];
  /** Browsing lists: one row per card (its regular printing) instead of every printing; hides Art Type. Off by default. */
  regularOnly: boolean;
  sort: SortKey;
  /** Flip the sort's usual direction. */
  reverse: boolean;
}

/** Nothing chosen: every card, by name. */
const EMPTY_FILTER: CardFilter = {
  colors: [],
  sets: [],
  energy: [],
  generated: [],
  ap: [],
  types: [],
  raid: null,
  triggers: [],
  rarities: [],
  art: [],
  regularOnly: false,
  sort: 'name',
  reverse: false,
};

/** Sorts, in the order shown, with their usual direction. */
export const SORTS: { key: SortKey; label: string; desc?: boolean; low: string; high: string }[] = [
  { key: 'name', label: 'Name', low: 'A To Z', high: 'Z To A' },
  { key: 'number', label: 'Number', low: 'Low To High', high: 'High To Low' },
  { key: 'value', label: 'Market Price', desc: true, low: 'Low To High', high: 'High To Low' },
  { key: 'energy', label: 'Energy Cost', low: 'Low To High', high: 'High To Low' },
  { key: 'ap', label: 'AP Cost', low: 'Low To High', high: 'High To Low' },
  { key: 'generated', label: 'Energy Produced', low: 'Low To High', high: 'High To Low' },
  { key: 'rarity', label: 'Rarity', desc: true, low: 'Common First', high: 'Rarest First' },
  { key: 'recent', label: 'Recently Added', desc: true, low: 'Oldest First', high: 'Newest First' },
  // Only lists whose rows have it (RowAccess.missing): Missing Cards and Missing Alternate Printings.
  { key: 'missing', label: 'Amount Missing', desc: true, low: 'Fewest First', high: 'Most First' },
];

/** Whether a list offers a sort: Amount Missing only where rows have an amount missing. */
export const offersSort = <T,>(key: SortKey, a: RowAccess<T>) => key !== 'missing' || !!a.missing;

/**
 * Lists that start differently from EMPTY_FILTER: a deck and its Add Cards sort by Energy Cost, low
 * to high (the curve); Add Cards also lists one row per card (Regular Only).
 */
const LIST_DEFAULTS: Record<string, Partial<CardFilter>> = { deck: { sort: 'energy' }, addCards: { regularOnly: true, sort: 'energy' } };
/** A list's filters with nothing chosen yet. */
export const listDefault = (list: string): CardFilter => ({ ...EMPTY_FILTER, ...LIST_DEFAULTS[list] });

/** How many filters differ from the list's defaults (the sort doesn't count). */
export function changedCount(f: CardFilter, list: string) {
  const d = listDefault(list);
  return activeCount({ ...f, regularOnly: false }) + (f.regularOnly !== d.regularOnly ? 1 : 0);
}

/** How many filters are on (the sort doesn't count). */
function activeCount(f: CardFilter) {
  return GROUPS.reduce((a, g) => a + f[g].length, 0) + (f.raid ? 1 : 0) + (f.regularOnly ? 1 : 0);
}

/** One of the card's printed details (see catalog/sync.ts), and a detail as a number. */
export const attr = (c: Card, k: string) => (c.attributes as Record<string, unknown> | undefined)?.[k];
export const num = (v: unknown) => {
  const n = Number(v);
  return v == null || v === '' || Number.isNaN(n) ? undefined : n;
};

/** "Character", "Event", "Action Point", "Site", or "Other". */
export function cardType(c: Card) {
  if (isActionPoint(c)) return 'Action Point';
  const t = String(attr(c, 'type') ?? '');
  return ['Character', 'Event', 'Site'].includes(t) ? t : 'Other';
}

/** Energy produced: "PP" -> 2, "P+" -> 1 (with +); none -> 0. key: "2", "1+" (the filter's values). */
export function generated(c: Card) {
  const g = String(attr(c, 'generatedEnergy') ?? '').trim();
  const count = g.replace('+', '').length;
  const plus = g.includes('+');
  return { count, plus, key: count ? `${count}${plus ? '+' : ''}` : '' };
}

/** Energy Produced options, in order. */
const GENERATED_VALUES = ['1', '1+', '2', '2+', '3', '3+'];

/** "[Active] Choose…" -> "Active"; "[COLOR]" -> "Color"; no trigger -> "None". */
export function triggerKind(c: Card) {
  const m = /^\s*\[([^\]]+)\]/.exec(String(attr(c, 'trigger') ?? ''));
  if (!m) return attr(c, 'trigger') ? 'Other' : 'None';
  const t = m[1].trim().toLowerCase();
  return t[0].toUpperCase() + t.slice(1);
}

/**
 * Has a Raid ability: [Raid] followed by what it raids onto, a card name in quotes
 * ('[Raid] "Yuji Itadori" Switch to active…') or an affinity in brackets ('[Raid] [Four Holy
 * Swords] Switch to active…'). A mention of Raid ("Your character cards with [Raid] can perform
 * Raid on this character") doesn't count. Most such cards have a Raid trigger too, but not all
 * (e.g. Sukuna JJK-1-047 has a Get trigger).
 */
const isRaid = (c: Card) => /\[Raid\]\s*["“[]/.test(String(attr(c, 'text') ?? ''));

/** Stars in a rarity: "SR**" -> 2. */
const starCount = (c: Card) => (c.rarity ?? '').split('*').length - 1;

/** Words in a printing's label (or set name) that mark a promo. Other labels name the art or character. */
const PROMO_WORDS = /regionals|finals|gold|serial|judge|winner|release event|participation|fest\b|expo|promo|championship|anniversary|tournament|pre-?release/i;

/**
 * Art types a printing counts as (a Release Event Winner is both). Labels that only name the
 * art ("(AP01)", "(Ichigo Kurosaki)", "(Jujutsu Kaisen)") don't make a card a promo; promo
 * words, a promo card number (UEPR/…, year-coded) or a promo set do.
 */
function artTypes(c: Card): string[] {
  const out: string[] = [];
  const name = c.name;
  // Alt arts by their stars (R★, SR★★, SR★★★).
  const stars = starCount(c);
  if (stars) out.push('★'.repeat(Math.min(stars, 3)));
  if (/box topper/i.test(name)) out.push('Box Topper');
  if (isFoilPrinting(c.id)) out.push('Foil');
  if (/release event/i.test(name) || /release event/i.test(c.setName ?? '')) out.push('Release Event');
  if (/winner/i.test(name)) out.push('Winner');
  if (/judge/i.test(name)) out.push('Judge');
  if (!out.length) {
    const labels = (name.match(/\(([^)]*)\)/g) ?? []).join(' ');
    const promo =
      PROMO_WORDS.test(labels) || /^[A-Z]{2}PR\//i.test(c.number) || /^\d{4}-/.test(shortNumber(c.number)) || /promo|pre-?release/i.test(c.setName ?? '');
    out.push(promo ? 'Other Promo' : 'Regular');
  }
  return out;
}
/** Art Type options, in order. */
const ART_TYPES = ['Regular', '★', '★★', '★★★', 'Box Topper', 'Foil', 'Release Event', 'Winner', 'Judge', 'Other Promo'];

/** "SR★★" -> "SR", "PcR" -> "R": the rarity without stars or the parallel mark. */
const baseRarity = (c: Card) => (c.rarity ?? '').replace(/^Pc/, '').replace(/\*/g, '');
/** Base rarities, lowest first. */
const RARITIES = ['AP', 'C', 'U', 'R', 'SR', 'UR', 'SP'];

/** Rarity rank for sorting: base rarity, then stars (AP < C < U < R < SR < UR < SP). */
function rarityRank(c: Card) {
  const base = Math.max(0, RARITIES.indexOf(baseRarity(c)));
  return base * 10 + starCount(c);
}

/** How a list gives the filters its rows: the card, and optionally its other printings, value and date added. */
export interface RowAccess<T> {
  card: (row: T) => Card;
  /** Every printing the row stands for (Add Cards: a card and its alt arts). Art type matches any. */
  printings?: (row: T) => Card[];
  /** When it was added (binders), for Recently Added. */
  addedAt?: (row: T) => number;
  /** Copies missing (Missing Cards lists), for Amount Missing. */
  missing?: (row: T) => number;
}

/** Whether a row passes every filter that's on. */
function matches<T>(row: T, f: CardFilter, a: RowAccess<T>): boolean {
  const c = a.card(row);
  if (f.colors.length) {
    const cols = cardColors(c);
    if (!f.colors.some((x) => (x === 'Unknown' ? !cols.length && !isActionPoint(c) : cols.includes(x)))) return false;
  }
  if (f.sets.length && !f.sets.includes(seriesCode(c) ?? '')) return false;
  if (f.energy.length && !f.energy.includes(String(num(attr(c, 'energy')) ?? ''))) return false;
  if (f.generated.length && !f.generated.includes(generated(c).key)) return false;
  if (f.ap.length && !f.ap.includes(String(num(attr(c, 'ap')) ?? ''))) return false;
  if (f.types.length && !f.types.includes(cardType(c))) return false;
  if (f.raid && isRaid(c) !== (f.raid === 'only')) return false;
  if (f.triggers.length && !f.triggers.includes(triggerKind(c))) return false;
  if (f.rarities.length && !f.rarities.includes(baseRarity(c))) return false;
  if (f.art.length) {
    const prints = a.printings?.(row) ?? [c];
    if (!prints.some((p) => artTypes(p).some((t) => f.art.includes(t)))) return false;
  }
  return true;
}

/** Filter and sort a list's rows. Ties (and the Name sort) fall back to name, then number. */
export function applyFilter<T>(rows: T[], f: CardFilter, a: RowAccess<T>): T[] {
  const out = activeCount(f) ? rows.filter((r) => matches(r, f, a)) : [...rows];
  const sort = SORTS.find((s) => s.key === f.sort) ?? SORTS[0];
  const dir = (sort.desc ? -1 : 1) * (f.reverse ? -1 : 1);
  // Cards without the value (e.g. Events have no AP cost) go last either way.
  const by = (v: (r: T) => number | undefined) => (x: T, y: T) => {
    const p = v(x);
    const q = v(y);
    if (p === undefined || q === undefined) return p === q ? 0 : p === undefined ? 1 : -1;
    return (p - q) * dir;
  };
  const name = (x: T, y: T) => compareCards(a.card(x), a.card(y));
  const cmp: Record<SortKey, (x: T, y: T) => number> = {
    name: (x, y) => name(x, y) * (f.reverse ? -1 : 1),
    number: (x, y) => compareText(shortNumber(a.card(x).number), shortNumber(a.card(y).number)) * dir,
    value: by((r) => a.card(r).marketPrice),
    // No energy cost in the data almost always means 0 (Puhat), so those sort with the 0s.
    energy: by((r) => num(attr(a.card(r), 'energy')) ?? 0),
    ap: by((r) => num(attr(a.card(r), 'ap'))),
    generated: by((r) => {
      const g = generated(a.card(r)); // "1+" sorts between 1 and 2
      return g.count ? g.count + (g.plus ? 0.5 : 0) : undefined;
    }),
    rarity: by((r) => rarityRank(a.card(r))),
    recent: by((r) => a.addedAt?.(r)),
    missing: by((r) => a.missing?.(r)),
  };
  return out.sort((x, y) => cmp[f.sort](x, y) || name(x, y));
}

/** The options worth showing for a list: only values its cards actually have. */
export function filterOptions<T>(rows: T[], a: RowAccess<T>) {
  const energy = new Set<number>();
  const ap = new Set<number>();
  const generatedSet = new Set<string>();
  const types = new Set<string>();
  const triggers = new Set<string>();
  const rarities = new Set<string>();
  const art = new Set<string>();
  const sets = new Set<string>();
  const colors = new Set<string>();
  let raid = false;
  let nonRaid = false;
  for (const r of rows) {
    const c = a.card(r);
    const e = num(attr(c, 'energy'));
    if (e !== undefined) energy.add(e);
    const p = num(attr(c, 'ap'));
    if (p !== undefined) ap.add(p);
    const g = generated(c).key;
    if (g) generatedSet.add(g);
    types.add(cardType(c));
    triggers.add(triggerKind(c));
    if (baseRarity(c)) rarities.add(baseRarity(c));
    for (const p2 of a.printings?.(r) ?? [c]) for (const t of artTypes(p2)) art.add(t);
    const s = seriesCode(c);
    if (s) sets.add(s);
    const cols = cardColors(c);
    if (cols.length) cols.forEach((x) => colors.add(x));
    else if (!isActionPoint(c)) colors.add('Unknown');
    if (isRaid(c)) raid = true;
    else nonRaid = true;
  }
  return {
    colors: [...DECK_COLORS, 'Unknown'].filter((x) => colors.has(x)),
    sets: [...sets].sort(compareText),
    energy: [...energy].sort((x, y) => x - y).map(String),
    generated: GENERATED_VALUES.filter((x) => generatedSet.has(x)),
    ap: [...ap].sort((x, y) => x - y).map(String),
    types: ['Character', 'Event', 'Action Point', 'Site', 'Other'].filter((x) => types.has(x)),
    /** The Raid group shows when the list has Raid cards; its two options say which kinds exist. */
    raid,
    nonRaid,
    triggers: ['Active', 'Raid', 'Special', 'Final', 'Color', 'Draw', 'Get', 'Other', 'None'].filter((x) => triggers.has(x)),
    rarities: [...RARITIES.filter((x) => rarities.has(x)), ...[...rarities].filter((x) => !RARITIES.includes(x)).sort()],
    art: ART_TYPES.filter((x) => art.has(x)),
  };
}


/**
 * Which options still lead to cards with the other filters as they are. Options in one group
 * add to each other ("Purple or Red"), so each group is checked against every other group's
 * choices, not its own. The sheet grays out the rest (e.g. Energy Cost 15 for Purple FMA cards).
 */
export function availableOptions<T>(rows: T[], f: CardFilter, a: RowAccess<T>) {
  const out = {} as Record<FilterGroup, Set<string>> & { raid: boolean; nonRaid: boolean };
  /** The options among the rows that pass these filters. */
  const optionsWith = (filter: CardFilter) => filterOptions(activeCount(filter) ? rows.filter((r) => matches(r, filter, a)) : rows, a);
  for (const g of GROUPS) out[g] = new Set(optionsWith({ ...f, [g]: [] })[g]);
  const rest = optionsWith({ ...f, raid: null });
  out.raid = rest.raid;
  out.nonRaid = rest.nonRaid;
  return out;
}
