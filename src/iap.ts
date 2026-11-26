/**
 * The in-app purchase (react-native-iap): ArenaBox Pro, a one-time unlock, set up in App Store
 * Connect as a non-consumable product with the ID below. TestFlight and dev builds use Apple's
 * sandbox, so nobody is charged there.
 *
 * The flow:
 * 1. connect() (when the app opens) connects to the store, listens for purchases, loads the price,
 *    and checks whether Pro is bought (checkPurchase). recheck() checks again when the app comes
 *    back to the front.
 * 2. offerPro() shows what Pro does and its price; buy() starts Apple's purchase sheet.
 * 3. A purchase, a refund, or a code redeemed in the App Store all arrive as "purchase updated".
 *    Whichever it was, the app finishes it and checks again what's bought.
 * 4. restorePurchases() has Apple refresh this Apple ID's purchases first (new phone, reinstall).
 *
 * checkPurchase is the only place Pro turns on or off: bought -> on, refunded -> off, no answer
 * (offline, signed out of the App Store) -> left as it is, so nobody loses what they paid for to a
 * bad connection.
 *
 * There's no server checking receipts; StoreKit 2 verifies Apple's signature on the phone. A person
 * determined to edit the app's saved data could still turn Pro on, until the next check.
 */
import { Platform } from 'react-native';
import * as RNIap from 'react-native-iap';
import { create } from 'zustand';
import { appIconsSupported } from './appIcon';
import { showMenu } from './components/AppMenu';
import { log, logWarn } from './log';
import { FREE_LIMIT, useUnlocks } from './purchases';
import { DEFAULT_BINDER_ID, useStore } from './store/useStore';
import { useTheme } from './themes';

/** ArenaBox Pro's product ID in App Store Connect (it can't be changed there once made). */
const PRODUCT_ID = 'com.arenabox.app.pro';

/** What Pro is called, and what its offer says. */
export const PRO_NAME = 'ArenaBox Pro';
/** The store and its account, for messages. */
const STORE = Platform.OS === 'android' ? 'Google Play' : 'the App Store';
const STORE_ACCOUNT = Platform.OS === 'android' ? 'Google account' : 'Apple ID';
const UNAVAILABLE = `${Platform.OS === 'android' ? 'Google Play' : 'The App Store'} is not available right now. Please try again later.`;
const PRO_INFO = `One-time purchase. No subscription! Pay once and it's yours.\n\nIt unlocks:\n\n• As many binders, decks and lists as you like (${FREE_LIMIT} in total are free; Unsorted and the Missing lists don't count).\n• The Black, Ocean, Forest and Sakura themes, every accent color${appIconsSupported ? ', and an app icon to match' : ''}.`;

/** What happens when Pro is refunded. */
const REFUND_INFO = `${PRO_NAME} was refunded, so the free limit of ${FREE_LIMIT} is back and only the Dark and Light themes are available. Everything you made stays.`;

/** Pro's price, as Apple shows it for the buyer's country ("$3.99"); missing until loaded. */
export const useProduct = create<{ price?: string }>(() => ({}));
const proPrice = () => useProduct.getState().price;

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
    await checkPurchase();
  });
  // Only logged: the same failure also reaches buy(), which tells the person.
  RNIap.purchaseErrorListener((e) => logWarn('iap', 'purchase error', e.code, e.message));
}

/** What the store says about Pro: undefined when it has no answer. */
async function storeSays(): Promise<'bought' | 'refunded' | undefined> {
  try {
    if (Platform.OS === 'ios') {
      const latest = await RNIap.IapIosSk2.latestTransaction(PRODUCT_ID);
      return latest.revocationDate ? 'refunded' : 'bought';
    }
    // Google Play lists what's owned now; a refunded purchase isn't in it any more.
    const owned = await RNIap.getAvailablePurchases();
    return owned.some((p) => p.productId === PRODUCT_ID) ? 'bought' : undefined;
  } catch {
    return undefined; // never bought, offline, or signed out of the store
  }
}

/** Bring Pro in line with the store (see the top of the file). Returns whether it's bought. */
async function checkPurchase(): Promise<boolean> {
  // The saved unlock must be loaded first, or loading it would overwrite what we set here.
  if (!useUnlocks.persist.hasHydrated()) await new Promise<void>((done) => useUnlocks.persist.onFinishHydration(() => done()));
  const answer = await storeSays();
  const { pro, setPro } = useUnlocks.getState();
  if (answer === 'bought' && !pro) {
    log('iap', 'unlocked Pro');
    setPro(true);
  }
  const refunded = answer === 'refunded' && pro;
  if (refunded) {
    log('iap', 'locked Pro after a refund');
    setPro(false);
  }
  // A paid theme can't stay without Pro.
  const { loaded, usesPaidTheme, setTheme } = useTheme.getState();
  if (loaded && usesPaidTheme() && !useUnlocks.getState().pro) setTheme('dark', null);
  // After a theme change has redrawn the app, which would take a menu off screen.
  if (refunded) setTimeout(() => showMenu('Purchase Refunded', REFUND_INFO), 800);
  return answer === 'bought';
}

/**
 * Connect to the store, load the price and check what's bought. Called when the app opens, and again
 * when that didn't work (the phone was offline).
 */
export async function connect() {
  try {
    await RNIap.initConnection();
    listen();
    const product = (await RNIap.getProducts({ skus: [PRODUCT_ID] })).find((p) => p.productId === PRODUCT_ID);
    useProduct.setState({ price: product?.localizedPrice });
    log('iap', product ? 'Pro found' : 'Pro not found in the store');
    await checkPurchase();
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
  if (proPrice()) await checkPurchase();
  else await connect();
}

/** A store error in plain words. The library's messages start with the product's ID. */
function explain(e: any): string {
  const reason = String(e?.message ?? e).replace(/^.*? failed for sku:\S+\s*/i, '');
  if (/network|connection|internet|offline|timed out/i.test(reason)) return `The connection to ${STORE} was lost. Check your internet connection and try again.`;
  return reason || UNAVAILABLE;
}

/** Start a purchase (Apple's sheet). The unlock itself happens in checkPurchase, once it goes through. */
async function buy() {
  if (buying) return;
  buying = true;
  log('iap', 'buy');
  try {
    if (!proPrice()) await connect();
    if (useUnlocks.getState().pro) return; // connecting found it's already bought
    if (!proPrice()) throw new Error(UNAVAILABLE);
    const sku = PRODUCT_ID;
    await RNIap.requestPurchase(Platform.OS === 'android' ? { skus: [sku] } : { sku, andDangerouslyFinishTransactionAutomaticallyIOS: false });
  } catch (e: any) {
    if (e?.code === RNIap.ErrorCode.E_USER_CANCELLED) return log('iap', 'cancelled');
    // Ask To Buy: a parent has to approve; it unlocks by itself when they do.
    if (e?.code === RNIap.ErrorCode.E_DEFERRED_PAYMENT) {
      log('iap', 'waiting for approval');
      return showMenu('Waiting For Approval', 'It unlocks as soon as the purchase is approved.');
    }
    logWarn('iap', 'buy failed', e?.code, e?.message ?? e);
    // It may have gone through even though the answer was lost.
    if (await checkPurchase()) return;
    showMenu("Purchase Didn't Go Through", `${explain(e)}\n\nIf it did go through, it unlocks here by itself. Trying again won't charge you twice.`, [
      { text: 'Try Again', onPress: () => void buy() },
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
    if (await checkPurchase()) showMenu('Purchases Restored', `${PRO_NAME} is unlocked.`);
    else showMenu('Nothing To Restore', `No ArenaBox purchases were found for this ${STORE_ACCOUNT}.`);
  } catch (e: any) {
    if (e?.code === RNIap.ErrorCode.E_USER_CANCELLED) return;
    logWarn('iap', 'restore failed', e?.code, e?.message ?? e);
    showMenu("Couldn't Restore Purchases", explain(e));
  }
}

/** The offer for Pro: buy it, restore it, or not now. why: what the person just ran into. */
export function offerPro(why?: string) {
  const price = proPrice();
  showMenu(PRO_NAME, `${why ? `${why}\n\n` : ''}${PRO_INFO}`, [
    { text: price ? `Buy Once For ${price}` : 'Unlock', onPress: () => void buy() },
    { text: 'Restore Purchases', onPress: () => void restorePurchases() },
    { text: 'Not Now', style: 'cancel' },
  ]);
}

/** Binders, decks and lists you made (Unsorted and the automatic lists aren't counted). */
function madeCount() {
  const s = useStore.getState();
  return s.binders.filter((b) => b.id !== DEFAULT_BINDER_ID).length + s.decks.length + s.lists.length;
}

/** At the free limit, without Pro. */
export const limitReached = () => !useUnlocks.getState().pro && madeCount() >= FREE_LIMIT;
/** The offer shown when someone hits the limit. */
export const offerLimitUnlock = () => offerPro(`You've made ${FREE_LIMIT} binders, decks and lists, the free limit.`);

/** Before making a binder, deck or list: true when there's room, otherwise offers Pro. */
export function canMakeMore(): boolean {
  if (!limitReached()) return true;
  offerLimitUnlock();
  return false;
}
