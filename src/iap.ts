/**
 * In-app purchases (react-native-iap): two one-time unlocks, set up in App Store Connect as
 * non-consumable products with the IDs below. TestFlight and dev builds use Apple's sandbox, so
 * nobody is charged there.
 *
 * The flow:
 * 1. connect() (when the app opens) connects to the store, listens for purchases and loads prices.
 * 2. offerUnlock() shows what an unlock does and its price; buy() starts Apple's purchase sheet.
 * 3. When Apple confirms, purchaseUpdatedListener turns the unlock on (src/purchases.ts saves it)
 *    and finishes the transaction. Unfinished ones are sent again the next time the app opens.
 * 4. restorePurchases() asks Apple what this Apple ID already bought (new phone, reinstall).
 *
 * There's no server checking receipts: the unlock is a saved setting. That's enough for two small
 * one-time purchases; a person determined to edit the app's saved data could turn it on.
 */
import { Platform } from 'react-native';
import * as RNIap from 'react-native-iap';
import { create } from 'zustand';
import { showMenu } from './components/AppMenu';
import { log, logWarn } from './log';
import { FREE_LIMIT, Unlock, useUnlocks } from './purchases';
import { DEFAULT_BINDER_ID, useStore } from './store/useStore';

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

/** Store prices, as Apple shows them for the buyer's country ("$1.99"); missing until loaded. */
export const useProducts = create<{ prices: Partial<Record<Unlock, string>> }>(() => ({ prices: {} }));
/** An unlock's price, if the store has been reached. */
const priceOf = (unlock: Unlock) => useProducts.getState().prices[unlock];

/** Purchases and failures are listened for once, however often we connect. */
let listening = false;

/** Start listening for purchases and failures. */
function listen() {
  if (listening) return;
  listening = true;
  RNIap.purchaseUpdatedListener(async (purchase) => {
    const unlock = unlockFor(purchase.productId);
    if (!unlock) return;
    useUnlocks.getState().setUnlocked({ [unlock]: true });
    log('iap', 'unlocked', unlock);
    try {
      // Tells Apple it was delivered; otherwise Apple keeps sending it.
      await RNIap.finishTransaction({ purchase, isConsumable: false });
    } catch (e) {
      logWarn('iap', 'finishTransaction failed', e);
    }
  });
  // Only logged: the same failure also reaches buy(), which tells the person.
  RNIap.purchaseErrorListener((e) => logWarn('iap', 'purchase error', e.code, e.message));
}

/**
 * Connect to the store and load prices. Called when the app opens, and again before buying when
 * that didn't work (the phone was offline).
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
  } catch (e) {
    logWarn('iap', 'store unavailable', e);
  }
}

/** Start a purchase (Apple's sheet). The unlock itself happens in purchaseUpdatedListener. */
async function buy(unlock: Unlock) {
  const sku = PRODUCT_IDS[unlock];
  log('iap', 'buy', unlock);
  try {
    if (!priceOf(unlock)) await connect();
    if (!priceOf(unlock)) throw new Error('The App Store is not available right now. Please try again later.');
    await RNIap.requestPurchase(Platform.OS === 'android' ? { skus: [sku] } : { sku, andDangerouslyFinishTransactionAutomaticallyIOS: false });
  } catch (e: any) {
    if (e?.code === RNIap.ErrorCode.E_USER_CANCELLED) return;
    showMenu("Purchase Didn't Go Through", e?.message ?? String(e));
  }
}

/** Restore Purchases: ask Apple which unlocks this Apple ID has bought (new phone, reinstall). */
export async function restorePurchases() {
  log('iap', 'restore');
  try {
    await RNIap.initConnection();
    const purchases = await RNIap.getAvailablePurchases();
    const found = [...new Set(purchases.map((p) => unlockFor(p.productId)).filter((u): u is Unlock => !!u))];
    if (!found.length) return showMenu('Nothing To Restore', 'No ArenaBox purchases were found for this Apple ID.');
    useUnlocks.getState().setUnlocked(Object.fromEntries(found.map((u) => [u, true])));
    showMenu('Purchases Restored', `Unlocked: ${found.map((u) => UNLOCK_NAMES[u]).join(' and ')}.`);
  } catch (e: any) {
    showMenu("Couldn't Restore Purchases", e?.message ?? String(e));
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
