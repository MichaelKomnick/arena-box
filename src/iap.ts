/**
 * In-app purchases (react-native-iap): two one-time unlocks, set up in App Store Connect as
 * non-consumable products with the IDs below. TestFlight and dev builds use Apple's sandbox, so
 * nobody is charged there.
 *
 * The flow:
 * 1. connect() (when the app opens) connects to the store, listens for purchases, loads prices, and
 *    checks what's bought (checkPurchases). recheck() checks again when the app comes back to the
 *    front.
 * 2. offerUnlock() shows what an unlock does and its price; buy() starts Apple's purchase sheet.
 * 3. A purchase, a refund, or a code redeemed in the App Store all arrive as "purchase updated".
 *    Whichever it was, the app finishes it and checks again what's bought.
 * 4. restorePurchases() has Apple refresh this Apple ID's purchases first (new phone, reinstall).
 *
 * checkPurchases is the only place unlocks turn on or off: bought -> on, refunded -> off, no answer
 * (offline, signed out of the App Store) -> left as it is, so nobody loses what they paid for to a
 * bad connection.
 *
 * There's no server checking receipts; StoreKit 2 verifies Apple's signature on the phone. A person
 * determined to edit the app's saved data could still turn an unlock on, until the next check.
 */
import { Platform } from 'react-native';
import * as RNIap from 'react-native-iap';
import { create } from 'zustand';
import { showMenu } from './components/AppMenu';
import { log, logWarn } from './log';
import { FREE_LIMIT, Unlock, useUnlocks } from './purchases';
import { DEFAULT_BINDER_ID, useStore } from './store/useStore';
import { useTheme } from './themes';

/** Each unlock's product ID in App Store Connect (they can't be changed there once made). */
const PRODUCT_IDS: Record<Unlock, string> = {
  unlimited: 'com.arenabox.app.unlimited',
  themes: 'com.arenabox.app.themes',
};
/** Which unlock a product ID is for. */
const unlockFor = (productId: string) => (Object.keys(PRODUCT_IDS) as Unlock[]).find((u) => PRODUCT_IDS[u] === productId);

/** What each unlock is called, and what its offer says. */
export const UNLOCK_NAMES: Record<Unlock, string> = {
  unlimited: 'Unlimited Binders, Decks And Lists',
  themes: 'Themes',
};

const UNLOCK_INFO: Record<Unlock, string> = {
  unlimited: `Free, you can make up to ${FREE_LIMIT} binders, decks and lists in total (Unsorted and the Missing lists don't count). Unlock as many as you like with a one-time purchase.`,
  themes: 'Unlock the Black, Ocean, Forest and Sakura themes and every accent color with a one-time purchase. Dark and Light stay free.',
};

/** What happens when an unlock is refunded. */
const REFUND_INFO: Record<Unlock, string> = {
  unlimited: `Unlimited was refunded, so the free limit of ${FREE_LIMIT} is back. Everything you made stays.`,
  themes: 'Themes was refunded, so only Dark and Light are available.',
};

/** Store prices, as Apple shows them for the buyer's country ("$1.99"); missing until loaded. */
export const useProducts = create<{ prices: Partial<Record<Unlock, string>> }>(() => ({ prices: {} }));
/** An unlock's price, if the store has been reached. */
const priceOf = (unlock: Unlock) => useProducts.getState().prices[unlock];

// StoreKit 2 (iOS 15+): the only one that says whether a purchase was refunded. Android ignores this.
if (Platform.OS === 'ios') RNIap.setup({ storekitMode: 'STOREKIT2_MODE' });

/** Purchases and failures are listened for once, however often we connect. */
let listening = false;

/** A purchase is under way (Apple's sheet is up, or about to be). */
let buying = false;

/** Start listening for purchases and failures. */
function listen() {
  if (listening) return;
  listening = true;
  RNIap.purchaseUpdatedListener(async (purchase) => {
    log('iap', 'update for', purchase.productId);
    try {
      // Tells Apple it was dealt with; otherwise Apple keeps sending it.
      await RNIap.finishTransaction({ purchase, isConsumable: false });
    } catch (e) {
      logWarn('iap', 'finishTransaction failed', e);
    }
    // Not simply unlocked: a refund arrives as an update too.
    await checkPurchases();
  });
  // Only logged: the same failure also reaches buy(), which tells the person.
  RNIap.purchaseErrorListener((e) => logWarn('iap', 'purchase error', e.code, e.message));
}

/** What the store says about an unlock: undefined when it has no answer. */
async function storeSays(unlock: Unlock): Promise<'bought' | 'refunded' | undefined> {
  try {
    if (Platform.OS === 'ios') {
      const latest = await RNIap.IapIosSk2.latestTransaction(PRODUCT_IDS[unlock]);
      return latest.revocationDate ? 'refunded' : 'bought';
    }
    // Google Play lists what's owned now; a refunded purchase isn't in it any more.
    const owned = await RNIap.getAvailablePurchases();
    return owned.some((p) => p.productId === PRODUCT_IDS[unlock]) ? 'bought' : undefined;
  } catch {
    return undefined; // never bought, offline, or signed out of the store
  }
}

/** Bring the unlocks in line with the store (see the top of the file). Returns which are bought. */
async function checkPurchases(): Promise<Unlock[]> {
  // The saved unlocks must be loaded first, or loading them would overwrite what we set here.
  if (!useUnlocks.persist.hasHydrated()) await new Promise<void>((done) => useUnlocks.persist.onFinishHydration(() => done()));
  const bought: Unlock[] = [];
  const refunded: Unlock[] = [];
  for (const unlock of Object.keys(PRODUCT_IDS) as Unlock[]) {
    const answer = await storeSays(unlock);
    const on = useUnlocks.getState()[unlock];
    if (answer === 'bought') {
      bought.push(unlock);
      if (!on) log('iap', 'unlocked', unlock);
      if (!on) useUnlocks.getState().setUnlocked({ [unlock]: true });
    } else if (answer === 'refunded' && on) {
      refunded.push(unlock);
      log('iap', 'locked after a refund', unlock);
      useUnlocks.getState().setUnlocked({ [unlock]: false });
    }
  }
  // A paid theme can't stay without the Themes unlock.
  const { loaded, usesPaidTheme, setTheme } = useTheme.getState();
  if (loaded && usesPaidTheme() && !useUnlocks.getState().themes) setTheme('dark', null);
  // After a theme change has redrawn the app, which would take a menu off screen.
  if (refunded.length) setTimeout(() => showMenu('Purchase Refunded', refunded.map((u) => REFUND_INFO[u]).join('\n\n')), 800);
  return bought;
}

/**
 * Connect to the store, load prices and check what's bought. Called when the app opens, and again
 * when that didn't work (the phone was offline).
 */
export async function connect() {
  try {
    await RNIap.initConnection();
    listen();
    const products = await RNIap.getProducts({ skus: Object.values(PRODUCT_IDS) });
    const prices: Partial<Record<Unlock, string>> = {};
    for (const p of products) {
      const unlock = unlockFor(p.productId);
      if (unlock) prices[unlock] = p.localizedPrice;
    }
    useProducts.setState({ prices });
    log('iap', 'products', Object.keys(prices).join(', ') || 'none found');
    await checkPurchases();
  } catch (e) {
    logWarn('iap', 'store unavailable', e);
  }
}

/**
 * Check again what's bought, when the app comes back to the front (a refund, or a code redeemed in
 * the App Store). Not during a purchase: Apple's sheet opening and closing looks like leaving the
 * app and coming back, and the purchase reports itself.
 */
export async function recheck() {
  if (buying) return;
  if (Object.keys(useProducts.getState().prices).length) await checkPurchases();
  else await connect();
}

/** A store error in plain words. The library's messages start with the product's ID. */
function explain(e: any): string {
  const reason = String(e?.message ?? e).replace(/^.*? failed for sku:\S+\s*/i, '');
  if (/network|connection|internet|offline|timed out/i.test(reason)) return 'The connection to the App Store was lost. Check your internet connection and try again.';
  return reason || 'The App Store is not available right now. Please try again later.';
}

/** Start a purchase (Apple's sheet). The unlock itself happens in checkPurchases, once it goes through. */
async function buy(unlock: Unlock) {
  if (buying) return;
  buying = true;
  log('iap', 'buy', unlock);
  try {
    if (!priceOf(unlock)) await connect();
    if (useUnlocks.getState()[unlock]) return; // connecting found it's already bought
    if (!priceOf(unlock)) throw new Error('The App Store is not available right now. Please try again later.');
    const sku = PRODUCT_IDS[unlock];
    await RNIap.requestPurchase(Platform.OS === 'android' ? { skus: [sku] } : { sku, andDangerouslyFinishTransactionAutomaticallyIOS: false });
  } catch (e: any) {
    if (e?.code === RNIap.ErrorCode.E_USER_CANCELLED) return log('iap', 'cancelled', unlock);
    // Ask To Buy: a parent has to approve; it unlocks by itself when they do.
    if (e?.code === RNIap.ErrorCode.E_DEFERRED_PAYMENT) {
      log('iap', 'waiting for approval', unlock);
      return showMenu('Waiting For Approval', 'It unlocks as soon as the purchase is approved.');
    }
    logWarn('iap', 'buy failed', unlock, e?.code, e?.message ?? e);
    // It may have gone through even though the answer was lost.
    if ((await checkPurchases()).includes(unlock)) return;
    showMenu("Purchase Didn't Go Through", `${explain(e)}\n\nIf it did go through, it unlocks here by itself. Trying again won't charge you twice.`, [
      { text: 'Try Again', onPress: () => void buy(unlock) },
      { text: 'Cancel', style: 'cancel' },
    ]);
  } finally {
    buying = false;
  }
}

/** Restore Purchases: have Apple refresh this Apple ID's purchases (it may ask to sign in), then check them. */
export async function restorePurchases() {
  log('iap', 'restore');
  try {
    if (Platform.OS === 'ios') await RNIap.IapIosSk2.sync();
    await connect();
    const bought = await checkPurchases();
    if (bought.length) showMenu('Purchases Restored', `Unlocked: ${bought.map((u) => UNLOCK_NAMES[u]).join(' and ')}.`);
    else showMenu('Nothing To Restore', 'No ArenaBox purchases were found for this Apple ID.');
  } catch (e: any) {
    if (e?.code === RNIap.ErrorCode.E_USER_CANCELLED) return;
    logWarn('iap', 'restore failed', e?.code, e?.message ?? e);
    showMenu("Couldn't Restore Purchases", explain(e));
  }
}

/** The offer for an unlock: buy it, restore it, or not now. why: what the person just ran into. */
export function offerUnlock(unlock: Unlock, why?: string) {
  const price = priceOf(unlock);
  showMenu(UNLOCK_NAMES[unlock], `${why ? `${why}\n\n` : ''}${UNLOCK_INFO[unlock]}`, [
    { text: price ? `Unlock For ${price}` : 'Unlock', onPress: () => void buy(unlock) },
    { text: 'Restore Purchases', onPress: () => void restorePurchases() },
    { text: 'Not Now', style: 'cancel' },
  ]);
}

/** Binders, decks and lists you made (Unsorted and the automatic lists aren't counted). */
function madeCount() {
  const s = useStore.getState();
  return s.binders.filter((b) => b.id !== DEFAULT_BINDER_ID).length + s.decks.length + s.lists.length;
}

/** At the free limit, without Unlimited. */
export const limitReached = () => !useUnlocks.getState().unlimited && madeCount() >= FREE_LIMIT;
/** The offer shown when someone hits the limit. */
export const offerLimitUnlock = () => offerUnlock('unlimited', `You've made ${FREE_LIMIT} binders, decks and lists, the free limit.`);

/** Before making a binder, deck or list: true when there's room, otherwise offers the unlock. */
export function canMakeMore(): boolean {
  if (!limitReached()) return true;
  offerLimitUnlock();
  return false;
}
