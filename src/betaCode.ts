/**
 * Free ArenaBox Pro codes for beta testers (the server side is trade-server/src/betaCodes.ts).
 *
 * When the app opens, it sends Apple's signed record of how it was installed (modules/arena-store)
 * to the server. A TestFlight install is added to the testers list; nothing shows for it until the
 * codes are loaded at launch. Then the server answers with this tester's code, which is saved here
 * and shown in Settings → ArenaBox Pro until Pro is on. Nothing about the person is sent: Apple's
 * record holds the app's ID, how it was installed, and an ID Apple makes for this app's download.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';
import { presentCodeRedemptionSheetIOS } from 'react-native-iap';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { log, logWarn } from './log';
import { TRADE_SERVER } from './trade/room';

interface Native {
  appTransaction(): Promise<{ jws: string; environment: string } | { error: string } | null>;
}
const native = Platform.OS === 'ios' ? requireOptionalNativeModule<Native>('ArenaStore') : null;

/** How often to ask again while waiting for launch (the app also asks each time it opens). */
const RECHECK_MS = 6 * 60 * 60 * 1000;

interface BetaCode {
  /** This tester's code, once the server has given one. */
  code?: string;
  /** When the server was last asked. */
  checkedAt?: number;
  /** The server said this install can't get one (not from TestFlight, or the list has closed). */
  done?: boolean;
}

/** Saved under its own key, so importing a backup can't change it. */
export const useBetaCode = create<BetaCode>()(
  persist(() => ({}), {
    name: 'arenabox-beta-code',
    // 2: build 19 and 20 saved "not a tester" for TestFlight installs (the server read the wrong
    // field); forget that answer so they ask again.
    version: 2,
    migrate: (saved, version) => (version < 2 ? { code: (saved as BetaCode).code } : saved) as BetaCode,
    storage: createJSONStorage(() => AsyncStorage),
  })
);

let asking = false;

/** How long to wait for Apple, and then for the server, before giving up until next time. */
const TIMEOUT_MS = 30_000;
const timeout = <T>(p: Promise<T>, what: string) =>
  Promise.race([p, new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`${what} timed out`)), TIMEOUT_MS))]);

/** Ask the server for this tester's code (see the top of the file). Quiet when anything fails. */
export async function checkBetaCode() {
  const { code, checkedAt, done } = useBetaCode.getState();
  if (!native || code || done || asking || (checkedAt && Date.now() - checkedAt < RECHECK_MS)) return;
  // Not before the saved answer is read, or a tester with a code would ask again.
  if (!useBetaCode.persist.hasHydrated()) return void useBetaCode.persist.onFinishHydration(() => void checkBetaCode());
  asking = true;
  try {
    log('Beta code', 'asking Apple for the install record');
    const record = await timeout(native.appTransaction(), 'Apple');
    if (!record) return log('Beta code', 'no install record (before iOS 16)');
    if ('error' in record) return logWarn('Beta code', `no install record: ${record.error}`);
    log('Beta code', `installed from: ${record.environment}`);
    // Development builds are signed by Xcode, not Apple, so the server can't check them.
    if (record.environment === 'Xcode') return;
    const res = await timeout(fetch(`${TRADE_SERVER}/v1/beta-code`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jws: record.jws }) }), 'The server');
    if (!res.ok) return logWarn('Beta code', `server answered ${res.status}`);
    const reply = (await res.json()) as { status: string; code?: string };
    useBetaCode.setState({ checkedAt: Date.now(), code: reply.status === 'code' ? reply.code : undefined, done: reply.status === 'not-tester' || reply.status === 'closed' });
    log('Beta code', reply.status);
  } catch (e) {
    logWarn('Beta code', String(e));
  } finally {
    asking = false;
  }
}

/** Apple's sheet for entering an offer code; Pro turns on through the usual purchase update (src/iap.ts). */
export const redeemBetaCode = () => presentCodeRedemptionSheetIOS().catch((e) => logWarn('Beta code', `redeem sheet: ${String(e)}`));
