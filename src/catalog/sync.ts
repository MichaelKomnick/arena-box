/**
 * On-device catalog, downloaded from the ArenaBox data service (arena-box-data repo),
 * a set of static files on Cloudflare rebuilt daily from tcgcsv.com (TCGplayer data).
 *
 * Each sync reads the small manifest, then downloads only the sets whose fingerprint
 * changed and, if it changed, the prices file. There's no key and no request limit.
 * Scanning and search work entirely from the saved catalog.
 */
import { log, logWarn } from '../log';
import { seriesFromNumber } from '../scan/parse';
import { useStore } from '../store/useStore';
import type { Card, SetSync } from '../types';
import { buildIdMap } from './migrate';

export const CATALOG_BASE = 'https://arena-box-data.pages.dev/v1';
/** Manifest format this app understands. */
const FORMAT = 1;
/** Don't re-check more often than this (quick relaunches, coming back to the app). */
const CHECK_EVERY_MS = 10 * 60 * 1000;
/** Save downloaded cards in batches: the catalog is large, and each save rewrites it. */
const SAVE_EVERY_SETS = 20;

interface FeedSet {
  id: string;
  name: string;
  abbreviation: string | null;
  releaseDate: string | null;
  cardCount: number;
  file: string;
  hash: string;
}
interface Manifest {
  format: number;
  sourceUpdatedAt: string;
  cardCount: number;
  sets: FeedSet[];
  prices: { file: string; hash: string; count: number };
}
interface FeedCard {
  id: string;
  name: string;
  number: string;
  rarity: string | null;
  image: string | null;
  url: string | null;
  [attr: string]: unknown;
}

const st = () => useStore.getState();
let running: Promise<void> | null = null;

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${CATALOG_BASE}/${path}`, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** "2026-11-20T20:06:21+0000" -> ms (Hermes needs the "+00:00" form). */
export const parseSourceTime = (iso: string) => Date.parse(iso.replace(/([+-]\d\d)(\d\d)$/, '$1:$2'));

const DETAIL_KEYS = ['series', 'type', 'energy', 'ap', 'bp', 'generatedEnergy', 'activationEnergy', 'trigger', 'affinities', 'text', 'color'];
/** Labels for card details on the card page (activation energy and the data service's `color` are kept for color, not shown). */
export const DETAIL_LABELS: Record<string, string> = {
  series: 'Series',
  type: 'Card type',
  energy: 'Required energy',
  ap: 'AP cost',
  bp: 'BP',
  generatedEnergy: 'Energy produced',
  trigger: 'Trigger',
  affinities: 'Affinities',
  text: 'Effect',
};

const ENERGY_NAMES: Record<string, string> = { P: 'Purple', R: 'Red', U: 'Blue', B: 'Blue', G: 'Green', Y: 'Yellow' };

/** A detail's value as text: energy letters spelled out, always with the amount ("P" -> "Purple ×1", "PP" -> "Purple ×2", "P+" -> "Purple ×1 +"). */
export function detailText(key: string, value: unknown): string {
  const v = String(value);
  if (key !== 'generatedEnergy') return v;
  const m = /^([A-Z])\1*(\+?)$/.exec(v.trim());
  const name = m && ENERGY_NAMES[m[1]];
  if (!name) return v;
  const count = v.trim().replace('+', '').length;
  return `${name} ×${count}${m[2] ? ' +' : ''}`;
}

function toCard(c: FeedCard, set: FeedSet): Card {
  const attributes: Record<string, unknown> = {};
  for (const k of DETAIL_KEYS) if (c[k] != null && c[k] !== '') attributes[k] = c[k];
  return {
    id: c.id,
    name: c.name,
    number: c.number,
    rarity: c.rarity ?? undefined,
    imageUrl: c.image ?? undefined,
    setId: set.id,
    setName: set.name,
    series: seriesFromNumber(c.number),
    tcgplayerUrl: c.url ?? undefined,
    attributes,
    art: typeof c.art === 'string' ? c.art : undefined,
    source: 'feed',
  };
}

/**
 * Cards a set's new data no longer has (e.g. a printing the data service stopped publishing) leave
 * the saved catalog, unless they're in your collection, a deck, a list or Scanned Cards.
 */
function dropRemovedCards(setId: string, keep: Set<string>) {
  const { cardCache, collection, decks, lists, scanQueue, remapCardIds } = st();
  const used = new Set<string>([
    ...Object.keys(collection),
    ...decks.flatMap((d) => [...Object.keys(d.cards), ...Object.keys(d.pulled ?? {}).map((k) => k.split('|')[1])]),
    ...lists.flatMap((l) => Object.keys(l.cards)),
    ...scanQueue.map((q) => q.cardId),
  ]);
  const gone = Object.values(cardCache)
    .filter((c) => c.setId === setId && !keep.has(c.id) && !used.has(c.id))
    .map((c) => c.id);
  if (gone.length) {
    remapCardIds({}, gone);
    log('sync', `removed ${gone.length} cards no longer in set ${setId}`);
  }
}

export function catalogProgress() {
  const { catalogSets, catalogSourceAt } = st();
  const total = Object.keys(catalogSets).length;
  return { total, complete: total > 0 && !!catalogSourceAt };
}

/** Whether search and scanning can rely on the saved catalog alone. */
export const catalogComplete = () => catalogProgress().complete;

async function runSync(force: boolean) {
  const { setSyncStatus, setCatalogState } = st();
  if (!force && Date.now() - (st().catalogCheckedAt ?? 0) < CHECK_EVERY_MS && catalogComplete()) return;
  try {
    setSyncStatus({ running: true, message: 'Checking for new cards…' });
    const manifest = await getJson<Manifest>('manifest.json');
    if (manifest.format !== FORMAT) {
      setSyncStatus({ running: false, message: 'The card data has a newer format. Update ArenaBox to get new cards.' });
      return;
    }

    // Sets whose file changed since the last download (all of them the first time).
    const known = st().catalogSets;
    const changed = manifest.sets.filter((s) => known[s.id]?.hash !== s.hash);
    let pending: Card[] = [];
    const done: Record<string, SetSync> = {};
    const save = () => {
      if (pending.length) st().cacheCards(pending);
      pending = [];
      setCatalogState({ catalogSets: { ...st().catalogSets, ...done } });
    };
    for (const [i, s] of changed.entries()) {
      setSyncStatus({ running: true, message: `Downloading card data (${i + 1} of ${changed.length} sets)…` });
      const body = await getJson<{ cards: FeedCard[] }>(s.file);
      pending.push(...body.cards.map((c) => toCard(c, s)));
      dropRemovedCards(s.id, new Set(body.cards.map((c) => c.id)));
      done[s.id] = { id: s.id, name: s.name, abbreviation: s.abbreviation ?? undefined, releaseDate: s.releaseDate ?? undefined, cardCount: s.cardCount, hash: s.hash, syncedAt: Date.now() };
      if ((i + 1) % SAVE_EVERY_SETS === 0) save();
    }
    save();

    // Prices change daily; one small file covers every card.
    if (changed.length || st().pricesHash !== manifest.prices.hash) {
      setSyncStatus({ running: true, message: 'Updating prices…' });
      const body = await getJson<{ prices: Record<string, { normal?: number; foil?: number }> }>(manifest.prices.file);
      st().applyPrices(body.prices, parseSourceTime(manifest.sourceUpdatedAt));
    }
    setCatalogState({ catalogCheckedAt: Date.now(), catalogSourceAt: manifest.sourceUpdatedAt, pricesHash: manifest.prices.hash });

    if (st().needsIdMigration) migrateSavedCards();
    setSyncStatus({ running: false, message: `Card data up to date: ${manifest.cardCount.toLocaleString()} cards.` });
    log('sync', `up to date: ${changed.length} sets changed, ${manifest.cardCount} cards`);
  } catch (e) {
    logWarn('sync', 'failed', e);
    setSyncStatus({
      running: false,
      message: catalogComplete()
        ? "Couldn't check for new cards (no connection?). Cards saved on your phone still work."
        : "Couldn't download card data (no connection?). It will try again next time you open the app.",
    });
  }
}

/**
 * One-time move of cards saved from tcgapi.dev to the data service's IDs. Cards that
 * can't be matched stay as they are (still shown, just without new prices).
 */
function migrateSavedCards() {
  const { cardCache, collection, decks, scanQueue, scanHistory } = st();
  const all = Object.values(cardCache);
  const oldCards = all.filter((c) => c.source !== 'feed');
  const { map, unmatched } = buildIdMap(oldCards, all.filter((c) => c.source === 'feed'));
  // Keep unmatched old cards that something still refers to; drop the rest.
  const used = new Set<string>([
    ...Object.keys(collection),
    ...decks.flatMap((d) => Object.keys(d.cards)),
    ...scanQueue.flatMap((q) => [q.cardId, ...q.optionIds]),
    ...scanHistory.map((h) => h.cardId),
  ]);
  const keep = new Set(unmatched.filter((c) => used.has(c.id)).map((c) => c.id));
  st().remapCardIds(map, oldCards.filter((c) => !keep.has(c.id)).map((c) => c.id));
  st().setCatalogState({ needsIdMigration: false });
  if (__DEV__) console.log(`[catalog] moved ${Object.keys(map).length} saved cards to new IDs; ${keep.size} unmatched kept`);
}

/** Run the sync (no-op if one is already running). force: check now even if checked recently. */
export function syncCatalog(force = false) {
  if (!running) running = runSync(force).finally(() => (running = null));
  return running;
}
