/**
 * On-device catalog sync. Each app open costs about 2–3 requests:
 *   1. one sets-list request to spot new sets or cards added to a set,
 *   2. download of any new/changed sets (and, at first, the whole catalog,
 *      spread over several opens so scanning always has requests left),
 *   3. a price refresh for the owned set whose prices are oldest.
 * Scanning and search then work from the saved catalog with no requests.
 */
import { ApiError, isQuotaError, listSetCards, listSets } from '../api/tcgapi';
import { quotaMessage } from '../api/quota';
import { requestsLeft, useStore } from '../store/useStore';
import type { Card, SetSync } from '../types';

/** Requests always left free for scanning, search and card pages. */
const RESERVE = 25;
/** Most requests one app open spends on downloading the catalog. */
const MAX_PER_OPEN = 40;
/** Don't re-check the sets list more often than this (e.g. quick relaunches). */
const CHECK_EVERY_MS = 10 * 60 * 1000;
/** Refresh an owned set's prices on open when they're older than this. */
const PRICE_MAX_AGE_MS = 12 * 60 * 60 * 1000;

let running: Promise<void> | null = null;

const st = () => useStore.getState();

class OutOfBudget extends Error {}

/** Spend one request if the day's budget allows. */
function budget(used: { n: number }, limit: number, reserve = RESERVE) {
  const left = requestsLeft();
  if (used.n >= limit || (left != null && left <= reserve)) throw new OutOfBudget();
  used.n += 1;
}

/** Download every card in a set (one request per 100 cards) and save it. */
async function downloadSet(apiKey: string, set: SetSync, used: { n: number }, limit: number, reserve?: number) {
  const cards: Card[] = [];
  for (let page = 1; page < 30; page++) {
    budget(used, limit, reserve);
    const res = await listSetCards(apiKey, set.id, page);
    st().setDailyRemaining(res.dailyRemaining);
    cards.push(...res.items.map((c) => ({ ...c, setId: c.setId ?? set.id, setName: c.setName ?? set.name })));
    if (!res.hasMore) break;
  }
  // One save per set, not per page: the catalog is large.
  st().cacheCards(cards);
  const now = Date.now();
  st().updateSetSync(set.id, { knownCount: set.cardCount, syncedAt: now, pricesAt: now });
  return cards.length;
}

/** Sets that hold cards in the collection. */
function ownedSetIds(): Set<string> {
  const { collection, cardCache } = st();
  const ids = new Set<string>();
  for (const id of Object.keys(collection)) {
    const setId = cardCache[id]?.setId;
    if (setId) ids.add(setId);
  }
  return ids;
}

/** A set needs downloading if it never was, or the sets list now shows more cards. */
const needsDownload = (x: SetSync) => !x.syncedAt || (x.cardCount != null && x.cardCount !== x.knownCount);

export function catalogProgress() {
  const sets = Object.values(st().catalogSets);
  const done = sets.filter((x) => !needsDownload(x)).length;
  return { total: sets.length, done, complete: sets.length > 0 && done === sets.length };
}

/** Whether search and scanning can rely on the saved catalog alone. */
export const catalogComplete = () => catalogProgress().complete;

async function runSync(force: boolean) {
  const { apiKey, setSyncStatus } = st();
  if (!apiKey) return;
  const used = { n: 0 };
  try {
    // 1. New sets / new cards in a set.
    const checkedAt = st().catalogCheckedAt ?? 0;
    if (force || Date.now() - checkedAt > CHECK_EVERY_MS) {
      setSyncStatus({ running: true, message: 'Checking for new cards…' });
      budget(used, MAX_PER_OPEN);
      const all = [];
      for (let page = 1; page < 10; page++) {
        const res = await listSets(apiKey, page);
        st().setDailyRemaining(res.dailyRemaining);
        all.push(...res.items);
        if (!res.hasMore) break;
        budget(used, MAX_PER_OPEN);
      }
      st().setCatalogSets(all);
    }

    // 2. Download what's missing: sets you own cards from first, then newest.
    const owned = ownedSetIds();
    const todo = Object.values(st().catalogSets)
      .filter(needsDownload)
      .sort((a, b) => Number(owned.has(b.id)) - Number(owned.has(a.id)) || (b.releaseDate ?? '').localeCompare(a.releaseDate ?? ''));
    for (const x of todo) {
      const p = catalogProgress();
      setSyncStatus({ running: true, message: `Downloading ${x.name} (${p.done + 1} of ${p.total} sets)…` });
      await downloadSet(apiKey, x, used, MAX_PER_OPEN);
    }

    // 3. Prices: refresh the owned set with the oldest prices.
    const stale = Object.values(st().catalogSets)
      .filter((x) => owned.has(x.id) && x.syncedAt && Date.now() - (x.pricesAt ?? 0) > PRICE_MAX_AGE_MS)
      .sort((a, b) => (a.pricesAt ?? 0) - (b.pricesAt ?? 0))[0];
    if (stale) {
      setSyncStatus({ running: true, message: `Updating ${stale.name} prices…` });
      await downloadSet(apiKey, stale, used, used.n + 3);
    }
    setSyncStatus({ running: false, message: syncSummary() });
  } catch (e) {
    let message: string;
    if (e instanceof OutOfBudget) message = `${syncSummary()} Paused to save requests for scanning; continues next time you open the app.`;
    else if (isQuotaError(e)) {
      st().setDailyRemaining(0);
      message = quotaMessage(`${syncSummary()} The download picks up after that.`);
    } else message = `Sync stopped: ${e instanceof ApiError ? e.message : 'network error'}.`;
    setSyncStatus({ running: false, message });
  }
}

function syncSummary() {
  const p = catalogProgress();
  return p.complete ? 'Catalog up to date.' : `${p.done} of ${p.total} sets downloaded.`;
}

/** Run the sync (no-op if one is already running). force: re-check the sets list now. */
export function syncCatalog(force = false) {
  if (!running) running = runSync(force).finally(() => (running = null));
  return running;
}

/** Sets (and request cost) needed to refresh prices for these cards. */
export function priceRefreshPlan(cardIds: string[]) {
  const { cardCache, catalogSets } = st();
  const setIds = new Set<string>();
  for (const id of cardIds) {
    const setId = cardCache[id]?.setId;
    if (setId) setIds.add(setId);
  }
  const sets = [...setIds].map((id) => catalogSets[id] ?? { id, name: cardCache[cardIds.find((c) => cardCache[c]?.setId === id)!]?.setName ?? 'Set' });
  const requests = sets.reduce((a, x) => a + Math.max(1, Math.ceil((x.cardCount ?? 100) / 100)), 0);
  return { sets, requests };
}

/**
 * Refresh prices for the given cards now (the "Update prices" button).
 * Uses a small reserve instead of the usual one, since the user asked for it.
 */
export async function refreshPrices(cardIds: string[]): Promise<string> {
  const { apiKey } = st();
  if (!apiKey) return 'Add a tcgapi.dev key in Settings to update prices.';
  const { sets } = priceRefreshPlan(cardIds);
  const used = { n: 0 };
  let done = 0;
  try {
    for (const x of sets) {
      if (!st().catalogSets[x.id]) st().setCatalogSets([{ id: x.id, name: x.name }]);
      await downloadSet(apiKey, st().catalogSets[x.id], used, 500, 2);
      done++;
    }
    return `Prices updated for ${done} set${done === 1 ? '' : 's'}.`;
  } catch (e) {
    if (e instanceof OutOfBudget || isQuotaError(e)) {
      if (isQuotaError(e)) st().setDailyRemaining(0);
      return isQuotaError(e) || requestsLeft() === 0
        ? quotaMessage(`Prices were updated for ${done} of ${sets.length} sets.`)
        : `Prices were updated for ${done} of ${sets.length} sets. The rest are held back to keep a few lookups for scanning.`;
    }
    return `Price update stopped: ${e instanceof ApiError ? e.message : 'network error'}.`;
  }
}
