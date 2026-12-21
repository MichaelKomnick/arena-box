/**
 * Free ArenaBox Pro codes for beta testers.
 *
 * Who counts as a tester: a person whose ArenaBox came from TestFlight. The app sends its StoreKit
 * AppTransaction, which Apple signs (see appleSigned.ts) and which says how the app was installed
 * ("Sandbox" for TestFlight) and carries an appTransactionId tied to the person's Apple Account.
 * A request without a TestFlight install can't produce one.
 *
 * 1. Before launch: every TestFlight install that opens the app is added to the testers list.
 * 2. At launch: the codes from App Store Connect are loaded (POST /v1/admin/beta-codes), and each
 *    tester gets one the next time they open the app, from a TestFlight build or, if Apple keeps the
 *    same appTransactionId, from the App Store build. Nobody new is added after the list closes.
 *
 * One Durable Object ("beta") holds it all, in SQLite. Nothing about the person is kept beyond
 * Apple's opaque ID and dates.
 */
import { DurableObject } from 'cloudflare:workers';
import { verifyAppleJws } from './appleSigned';

export interface BetaEnv {
  BETA: DurableObjectNamespace<BetaCodes>;
  /** wrangler secret put BETA_ADMIN_TOKEN: needed to load codes and read the list. */
  BETA_ADMIN_TOKEN?: string;
  /** Local testing only (wrangler dev --var): a test root certificate's SHA-256. Never set it on Cloudflare. */
  BETA_TEST_ROOT_SHA256?: string;
}

/** The parts of Apple's AppTransaction payload used here. */
interface AppTransaction {
  bundleId?: string;
  /** How it was installed: "Sandbox" (TestFlight), "Production" (App Store), "Xcode". */
  receiptType?: string;
  /** The same, in case Apple's payload uses StoreKit's name for it. */
  environment?: string;
  appTransactionId?: string;
  originalPurchaseDate?: number;
}

const BUNDLE_ID = 'com.arenabox.app';
/** What the app is told: still waiting for launch, its code, or not a tester. */
export type BetaReply = { status: 'registered' } | { status: 'code'; code: string } | { status: 'not-tester' } | { status: 'closed' };

/** A code from App Store Connect's one-time codes file. */
const CODE_RE = /^[A-Z0-9]{6,32}$/;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** The Worker's part: check Apple's signature, then hand the tester to the Durable Object. */
export async function betaCodeRequest(req: Request, env: BetaEnv): Promise<Response> {
  const body = (await req.json().catch(() => null)) as { jws?: unknown } | null;
  if (typeof body?.jws !== 'string' || body.jws.length > 20_000) return json({ error: 'bad request' }, 400);
  let t: AppTransaction;
  try {
    t = await verifyAppleJws<AppTransaction>(body.jws, env.BETA_TEST_ROOT_SHA256);
  } catch {
    return json({ error: 'not verified' }, 403);
  }
  if (t.bundleId !== BUNDLE_ID || !t.appTransactionId) return json({ error: 'not verified' }, 403);
  const installedFrom = t.receiptType ?? t.environment;
  // Visible in `wrangler tail`: what an install that isn't counted as TestFlight looked like.
  if (installedFrom !== 'Sandbox') console.log('beta-code: not TestFlight', installedFrom, Object.keys(t).join(','));
  return beta(env).fetch('https://beta/claim', { method: 'POST', body: JSON.stringify({ id: t.appTransactionId, testFlight: installedFrom === 'Sandbox' }) });
}

/** Admin: load codes (text, one per line or a CSV), close or reopen the list, or read it. */
export async function betaAdminRequest(req: Request, env: BetaEnv, action: string): Promise<Response> {
  const token = env.BETA_ADMIN_TOKEN;
  if (!token || req.headers.get('authorization') !== `Bearer ${token}`) return json({ error: 'not found' }, 404);
  return beta(env).fetch(`https://beta/${action}`, { method: req.method, body: req.method === 'POST' ? await req.text() : undefined });
}

const beta = (env: BetaEnv) => env.BETA.get(env.BETA.idFromName('beta'));

export class BetaCodes extends DurableObject<BetaEnv> {
  private sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: BetaEnv) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS testers (id TEXT PRIMARY KEY, joined INTEGER NOT NULL, last_seen INTEGER NOT NULL, code TEXT, code_at INTEGER)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS codes (code TEXT PRIMARY KEY, tester TEXT)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)`);
  }

  private setting = (key: string) => this.sql.exec<{ value: string }>('SELECT value FROM settings WHERE key = ?', key).toArray()[0]?.value;

  async fetch(req: Request): Promise<Response> {
    const action = new URL(req.url).pathname.slice(1);
    if (action === 'claim') return json(this.claim((await req.json()) as { id: string; testFlight: boolean }));
    if (action === 'codes' && req.method === 'POST') return json(this.load(await req.text()));
    if (action === 'close' || action === 'open') {
      this.sql.exec('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', 'closed', action === 'close' ? '1' : '0');
      return json({ closed: action === 'close' });
    }
    if (action === 'list') {
      const testers = this.sql.exec('SELECT id, joined, last_seen, code IS NOT NULL AS has_code, code_at FROM testers ORDER BY joined').toArray();
      const free = this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM codes WHERE tester IS NULL').one().n;
      return json({ closed: this.setting('closed') === '1', testers: testers.length, withCodes: testers.filter((t) => t.has_code).length, unusedCodes: free, list: testers });
    }
    return json({ error: 'not found' }, 404);
  }

  private claim({ id, testFlight }: { id: string; testFlight: boolean }): BetaReply {
    const now = Date.now();
    let tester = this.sql.exec<{ code: string | null }>('SELECT code FROM testers WHERE id = ?', id).toArray()[0];
    if (!tester) {
      // Only a TestFlight install joins, and only while the list is open.
      if (!testFlight) return { status: 'not-tester' };
      if (this.setting('closed') === '1') return { status: 'closed' };
      this.sql.exec('INSERT INTO testers (id, joined, last_seen) VALUES (?, ?, ?)', id, now, now);
      tester = { code: null };
    } else this.sql.exec('UPDATE testers SET last_seen = ? WHERE id = ?', now, id);
    if (tester.code) return { status: 'code', code: tester.code };
    const free = this.sql.exec<{ code: string }>('SELECT code FROM codes WHERE tester IS NULL LIMIT 1').toArray()[0];
    if (!free) return { status: 'registered' };
    this.sql.exec('UPDATE codes SET tester = ? WHERE code = ?', id, free.code);
    this.sql.exec('UPDATE testers SET code = ?, code_at = ? WHERE id = ?', free.code, now, id);
    return { status: 'code', code: free.code };
  }

  /** Codes from App Store Connect's file: anything that looks like a code, once each. */
  private load(text: string) {
    const found = [...new Set(text.toUpperCase().split(/[^A-Z0-9]+/).filter((w) => CODE_RE.test(w) && /\d/.test(w) && /[A-Z]/.test(w)))];
    const count = () => this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM codes').one().n;
    const before = count();
    for (const code of found) this.sql.exec('INSERT OR IGNORE INTO codes (code) VALUES (?)', code);
    return { found: found.length, added: count() - before };
  }
}
