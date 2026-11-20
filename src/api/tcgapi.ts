/**
 * Client for the tcgapi.dev REST API (Union Arena catalog + prices).
 * Docs: https://tcgapi-site.pages.dev/games/union-arena
 * Auth: X-API-Key header. Free tier = 100 requests/day, so results are
 * cached locally by the store and the scanner checks the cache first.
 */
import type { Card, CardSet } from '../types';
import { seriesFromNumber } from '../scan/parse';

const BASE = 'https://api.tcgapi.dev/v1';
const GAME = 'union-arena';

export class ApiError extends Error {
  constructor(message: string, public code?: string, public status?: number) {
    super(message);
  }
}

export interface Page<T> {
  items: T[];
  hasMore: boolean;
  total?: number;
  dailyRemaining?: number;
}

async function request(path: string, apiKey: string | undefined, params: Record<string, string | number | undefined> = {}) {
  const qs = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
  const url = `${BASE}${path}${qs ? `?${qs}` : ''}`;
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (apiKey) headers['X-API-Key'] = apiKey;

  const res = await fetch(url, { headers });
  let body: any = null;
  try {
    body = await res.json();
  } catch {
    /* non-JSON */
  }
  if (!res.ok) {
    const msg = body?.error?.message ?? `Request failed (${res.status})`;
    throw new ApiError(msg, body?.error?.code, res.status);
  }
  return body;
}

function toCard(raw: any): Card {
  const number = String(raw.number ?? '');
  return {
    id: String(raw.id),
    name: raw.name ?? raw.clean_name ?? 'Unknown',
    number,
    rarity: raw.rarity ?? undefined,
    imageUrl: raw.image_url ?? undefined,
    setId: raw.set_id != null ? String(raw.set_id) : undefined,
    setName: raw.set_name ?? undefined,
    series: seriesFromNumber(number),
    marketPrice: typeof raw.market_price === 'number' ? raw.market_price : undefined,
    printing: raw.printing ?? undefined,
    tcgplayerUrl: raw.tcgplayer_url ?? undefined,
    attributes: raw.custom_attributes ?? undefined,
  };
}

function isSingle(raw: any) {
  return !raw.product_type || String(raw.product_type).toLowerCase().startsWith('card');
}

export async function searchCards(apiKey: string | undefined, q: string, page = 1, opts: { rarity?: string; sort?: string } = {}): Promise<Page<Card>> {
  const body = await request('/search', apiKey, {
    q,
    game: GAME,
    type: 'Cards',
    page,
    per_page: 50,
    rarity: opts.rarity,
    sort: opts.sort,
  });
  return {
    items: (body?.data ?? []).filter(isSingle).map(toCard),
    hasMore: !!body?.meta?.has_more,
    total: body?.meta?.total,
    dailyRemaining: body?.rate_limit?.daily_remaining,
  };
}

export async function getCard(apiKey: string | undefined, id: string): Promise<Card> {
  const body = await request(`/cards/${encodeURIComponent(id)}`, apiKey);
  return toCard(body?.data ?? body);
}

export async function getCardPrice(apiKey: string | undefined, id: string): Promise<number | undefined> {
  const body = await request(`/cards/${encodeURIComponent(id)}/prices`, apiKey);
  const rows: any[] = body?.data ?? [];
  const normal = rows.find((r) => String(r.printing).toLowerCase() === 'normal') ?? rows[0];
  return typeof normal?.market_price === 'number' ? normal.market_price : undefined;
}

/** All sets for the game (needs a key; unauthenticated calls get HTTP 402). */
export async function listSets(apiKey: string | undefined, page = 1): Promise<Page<CardSet>> {
  const body = await request('/sets', apiKey, { game: GAME, page, per_page: 100 });
  const rows: any[] = body?.data ?? (Array.isArray(body) ? body : []);
  return {
    items: rows.map((s) => ({
      id: String(s.id),
      name: s.name,
      abbreviation: s.abbreviation ?? undefined,
      releaseDate: s.release_date ?? undefined,
      cardCount: s.card_count ?? undefined,
    })),
    hasMore: !!body?.meta?.has_more,
    dailyRemaining: body?.rate_limit?.daily_remaining,
  };
}

/** True when the error means today's request limit is used up. */
export function isQuotaError(e: unknown) {
  return e instanceof ApiError && (e.status === 429 || /limit|quota/i.test(`${e.code ?? ''} ${e.message}`));
}

export async function listSetCards(apiKey: string | undefined, setId: string, page = 1): Promise<Page<Card>> {
  const body = await request(`/sets/${encodeURIComponent(setId)}/cards`, apiKey, { page, per_page: 100, type: 'Cards' });
  return {
    items: (body?.data ?? []).filter(isSingle).map(toCard),
    hasMore: !!body?.meta?.has_more,
    dailyRemaining: body?.rate_limit?.daily_remaining,
  };
}

export type KeyCheck = { ok: true; dailyRemaining?: number } | { ok: false; reason: 'invalid' | 'network' | 'other'; message: string };

/** Check a key with one small search request (uses 1 of the day's requests). */
export async function verifyApiKey(apiKey: string): Promise<KeyCheck> {
  try {
    // The search endpoint requires q to be at least 2 characters.
    const res = await searchCards(apiKey, 'gojo', 1);
    return { ok: true, dailyRemaining: res.dailyRemaining };
  } catch (e) {
    // Out of requests for today means the key itself was accepted.
    if (isQuotaError(e)) return { ok: true, dailyRemaining: 0 };
    if (e instanceof ApiError) {
      if (e.status === 401) return { ok: false, reason: 'invalid', message: e.message };
      return { ok: false, reason: 'other', message: e.message };
    }
    return { ok: false, reason: 'network', message: 'Could not reach tcgapi.dev. Check your internet connection.' };
  }
}
