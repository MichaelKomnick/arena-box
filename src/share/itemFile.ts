/**
 * Sharing one binder, deck or list as a file, and reading one back (no files or screens here: see
 * share/transfer.tsx).
 *
 * - .arenabox: for people who use ArenaBox. Exact (every printing), with the cards' details so it
 *   reads right on a phone whose card data hasn't finished downloading.
 * - .csv: for spreadsheets and other services. One row per printing, with the TCGplayer Market
 *   Price and when that price was fetched. Importing a CSV finds cards by ArenaBox Card ID,
 *   TCGplayer Product ID, or card number (and name or printing, to tell printings apart).
 */
import { isActionPoint, seriesCode, cardColors } from '../deck/catalog';
import { normalizeNumber, shortNumber } from '../scan/parse';
import { printingLabel } from '../scan/printings';
import type { Card, FolderKind } from '../types';

/** The file extension and what's inside an .arenabox file. */
export const ITEM_EXTENSION = 'arenabox';
const FORMAT = 'arenabox-item';
const VERSION = 1;

/** A binder, deck or list, ready to save as a file or to add to the collection. */
export interface SharedItem {
  kind: FolderKind;
  name: string;
  /** cardId -> copies. For a deck, the cards without its Action Points. */
  cards: Record<string, number>;
  /** A deck's Action Points (cardId -> copies). */
  actionPoints?: Record<string, number>;
  /** A deck's set and colors, and its notes. */
  series?: string;
  colors?: string[];
  notes?: string;
}

/** Every card in an item, Action Points included. */
export function allCards(item: Pick<SharedItem, 'cards' | 'actionPoints'>): Record<string, number> {
  const out = { ...item.cards };
  for (const [id, n] of Object.entries(item.actionPoints ?? {})) out[id] = (out[id] ?? 0) + n;
  return out;
}

// ---------- .arenabox ----------

/** The .arenabox file's text. */
export function itemToFile(item: SharedItem, cardCache: Record<string, Card>, now = Date.now()): string {
  const cardData: Record<string, Card> = {};
  for (const id of Object.keys(allCards(item))) if (cardCache[id]) cardData[id] = cardCache[id];
  return JSON.stringify({ format: FORMAT, version: VERSION, exportedAt: new Date(now).toISOString(), ...item, cardData });
}

/** What an .arenabox file holds, or an error that says what's wrong with it. */
export function readItemFile(text: string): SharedItem & { cardData: Record<string, Card> } {
  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("This isn't an ArenaBox file.");
  }
  if (data?.format !== FORMAT) throw new Error(data?.collection ? 'This is a full backup. Import it from Settings, under Backup.' : "This isn't an ArenaBox file.");
  if (data.version > VERSION) throw new Error('This file is from a newer version of ArenaBox. Update the app to open it.');
  const counts = (x: unknown): Record<string, number> => {
    const out: Record<string, number> = {};
    if (x && typeof x === 'object')
      for (const [id, n] of Object.entries(x)) {
        const k = Math.floor(Number(n));
        if (id && k > 0) out[id] = Math.min(k, 9999);
      }
    return out;
  };
  const kind: FolderKind = data.kind === 'deck' || data.kind === 'list' ? data.kind : 'binder';
  const cardData: Record<string, Card> = {};
  for (const [id, c] of Object.entries((data.cardData ?? {}) as Record<string, any>))
    if (c && typeof c.name === 'string' && typeof c.number === 'string') cardData[id] = { ...c, id };
  return {
    kind,
    name: typeof data.name === 'string' && data.name.trim() ? data.name.trim().slice(0, 80) : 'Imported',
    cards: counts(data.cards),
    actionPoints: kind === 'deck' ? counts(data.actionPoints) : undefined,
    series: typeof data.series === 'string' ? data.series : undefined,
    colors: Array.isArray(data.colors) ? data.colors.filter((c: unknown) => typeof c === 'string') : undefined,
    notes: typeof data.notes === 'string' ? data.notes : undefined,
    cardData,
  };
}

// ---------- CSV ----------

/** "UTC-06:00": the phone's time zone, for the Price As Of column's heading. */
function utcOffset(at = Date.now()): string {
  const m = -new Date(at).getTimezoneOffset();
  const h = Math.floor(Math.abs(m) / 60);
  return `UTC${m < 0 ? '-' : '+'}${String(h).padStart(2, '0')}:${String(Math.abs(m) % 60).padStart(2, '0')}`;
}

/** "2026-11-27 03:04" in the phone's time (a spreadsheet reads it as a date and time). */
function localTime(at: number): string {
  const d = new Date(at);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

const cell = (v: unknown) => {
  const s = v == null ? '' : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** The TCGplayer product a card is ("715632-foil" is the foil of 715632). */
const productId = (id: string) => id.replace(/-foil$/, '');

/**
 * The CSV's text: one row per printing, sorted by card number. Prices are TCGplayer Market Prices
 * in US dollars, with when each was fetched (blank when a card has no price: never $0).
 */
export function itemToCsv(item: SharedItem, cardCache: Record<string, Card>, now = Date.now()): string {
  const deck = item.kind === 'deck';
  const head = [
    ...(deck ? ['Section'] : []),
    'Quantity',
    'Name',
    'Printing',
    'Card Number',
    'Rarity',
    'Set',
    'TCGplayer Market Price (USD)',
    `Price As Of (${utcOffset(now)})`,
    'TCGplayer Product ID',
    'ArenaBox Card ID',
    'TCGplayer URL',
  ];
  const rows = (counts: Record<string, number> | undefined, section: string) =>
    Object.entries(counts ?? {})
      .map(([id, n]) => ({ id, n, c: cardCache[id] }))
      .sort((a, b) => (a.c?.number ?? a.id).localeCompare(b.c?.number ?? b.id) || (a.c?.name ?? '').localeCompare(b.c?.name ?? ''))
      .map(({ id, n, c }) => [
        ...(deck ? [section] : []),
        n,
        c?.name ?? '',
        c ? printingLabel(c) : '',
        c?.number ?? '',
        c?.rarity ?? '',
        c?.setName ?? '',
        c?.marketPrice != null ? c.marketPrice.toFixed(2) : '',
        c?.marketPrice != null && c.priceAt ? localTime(c.priceAt) : '',
        productId(id),
        id,
        c?.tcgplayerUrl ?? '',
      ]);
  const body = deck ? [...rows(item.cards, 'Deck'), ...rows(item.actionPoints, 'Action Points')] : rows(item.cards, '');
  return [head, ...body].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

/** A CSV's rows of cells (quotes, commas and line breaks inside quotes, \r\n or \n). */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = '';
  let quoted = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') (cur += '"'), i++;
      else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') row.push(cur), (cur = '');
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(cur);
      rows.push(row);
      (row = []), (cur = '');
    } else cur += ch;
  }
  if (cur || row.length) row.push(cur), rows.push(row);
  return rows.filter((r) => r.some((c) => c.trim()));
}

/** Column headings a CSV may use, squashed ("Card Number" -> "cardnumber"). */
const COLUMNS = {
  id: ['arenaboxcardid'],
  product: ['tcgplayerproductid', 'productid', 'tcgplayerid', 'tcgproductid'],
  number: ['cardnumber', 'number', 'cardno', 'collectornumber'],
  name: ['name', 'cardname', 'productname'],
  printing: ['printing'],
  qty: ['quantity', 'qty', 'count', 'copies', 'totalquantity', 'amount'],
  section: ['section'],
} as const;
const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** What reading a CSV found: the cards, and the rows it couldn't place. */
export interface CsvResult {
  cards: Record<string, number>;
  /** Rows in an "Action Points" section (a deck's CSV). */
  actionPoints: Record<string, number>;
  /** Rows that matched no card, as "Name (number)" or the row's text. */
  notFound: string[];
  /** Rows whose number fits several printings and had nothing to tell them apart: the regular one was used. */
  guessed: number;
}

/** The cards a CSV lists, matched against the catalog. */
export function readCsv(text: string, cardCache: Record<string, Card>): CsvResult {
  const rows = parseCsv(text);
  const head = (rows[0] ?? []).map(squash);
  const col = (k: keyof typeof COLUMNS) => head.findIndex((h) => (COLUMNS[k] as readonly string[]).includes(h));
  const at = { id: col('id'), product: col('product'), number: col('number'), name: col('name'), printing: col('printing'), qty: col('qty'), section: col('section') };
  if (at.id < 0 && at.product < 0 && at.number < 0 && at.name < 0)
    throw new Error("This CSV's first row needs column names, with at least one of: Card Number, Name, TCGplayer Product ID.");

  const all = Object.values(cardCache);
  const byFull = new Map<string, Card[]>();
  const byShort = new Map<string, Card[]>();
  const byName = new Map<string, Card[]>();
  const push = (m: Map<string, Card[]>, k: string, c: Card) => (m.get(k) ?? m.set(k, []).get(k)!).push(c);
  for (const c of all) {
    push(byFull, normalizeNumber(c.number), c);
    push(byShort, shortNumber(c.number), c);
    push(byName, c.name.trim().toLowerCase(), c);
  }

  const out: CsvResult = { cards: {}, actionPoints: {}, notFound: [], guessed: 0 };
  for (const r of rows.slice(1)) {
    const get = (i: number) => (i >= 0 ? (r[i] ?? '').trim() : '');
    const raw = get(at.qty);
    const qty = raw ? Math.floor(Number(raw.replace(/[^0-9.]/g, ''))) : 1;
    if (!(qty > 0)) continue;
    const name = get(at.name);
    const number = get(at.number);
    const printing = get(at.printing).toLowerCase();

    let card: Card | undefined = cardCache[get(at.id)];
    const product = get(at.product);
    if (!card && product) card = (/foil/.test(printing) && cardCache[`${product}-foil`]) || cardCache[product];
    if (!card) {
      let options = number ? (byFull.get(normalizeNumber(number)) ?? byShort.get(shortNumber(number)) ?? []) : byName.get(name.toLowerCase()) ?? [];
      if (options.length > 1 && printing) {
        const p = options.filter((c) => printingLabel(c).toLowerCase() === printing);
        if (p.length) options = p;
      }
      if (options.length > 1 && name && number) {
        const n = options.filter((c) => c.name.trim().toLowerCase() === name.toLowerCase());
        if (n.length) options = n;
      }
      if (options.length > 1) {
        out.guessed++;
        options = [options.find((c) => printingLabel(c) === 'Regular') ?? options[0]];
      }
      card = options[0];
    }
    if (!card) {
      out.notFound.push(name || number ? `${name}${name && number ? ' ' : ''}${number ? `(${number})` : ''}` : r.join(', '));
      continue;
    }
    const into = /action ?point/i.test(get(at.section)) ? out.actionPoints : out.cards;
    into[card.id] = (into[card.id] ?? 0) + qty;
  }
  return out;
}

// ---------- Making it a deck ----------

/**
 * Cards from a binder, a list or a CSV, as a deck: Action Points set aside, and the set and colors
 * the most cards are from (the deck's checks then say what doesn't fit).
 */
export function asDeck(item: SharedItem, cardCache: Record<string, Card>): SharedItem {
  if (item.kind === 'deck') return item;
  const cards: Record<string, number> = {};
  const actionPoints: Record<string, number> = {};
  const series = new Map<string, number>();
  const colors = new Map<string, number>();
  for (const [id, n] of Object.entries(allCards(item))) {
    const c = cardCache[id];
    if (c && isActionPoint(c)) {
      actionPoints[id] = (actionPoints[id] ?? 0) + n;
      continue;
    }
    cards[id] = n;
    const s = c && seriesCode(c);
    if (s) series.set(s, (series.get(s) ?? 0) + n);
    for (const col of c ? cardColors(c) : []) colors.set(col, (colors.get(col) ?? 0) + n);
  }
  const most = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1]).map(([k]) => k);
  return { kind: 'deck', name: item.name, cards, actionPoints, series: most(series)[0], colors: most(colors).slice(0, 1) };
}
