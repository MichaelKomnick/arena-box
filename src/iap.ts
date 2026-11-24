/**
 * In-app purchases (react-native-iap): two one-time unlocks, set up in App Store Connect as
 * non-consumable products with these IDs. Bought or restored purchases turn on the unlock
 * (src/purchases.ts). TestFlight and dev builds use Apple's sandbox: nobody is charged.
 */
import { Platform } from 'react-native';
import * as RNIap from 'react-native-iap';
import { create } from 'zustand';
import { showMenu } from './components/AppMenu';
import { log, logWarn } from './log';
import { FREE_LIMIT, Unlock, useUnlocks } from './purchases';
import { DEFAULT_BINDER_ID, useStore } from './store/useStore';

export const PRODUCT_IDS: Record<Unlock, string> = {
  unlimited: 'com.arenabox.app.unlimited',
  themes: 'com.arenabox.app.themes',
};
const unlockFor = (productId: string) => (Object.keys(PRODUCT_IDS) as Unlock[]).find((u) => PRODUCT_IDS[u] === productId);

/** Store prices, as Apple shows them for the buyer's country ("$1.99"). */
export const useProducts = create<{ prices: Partial<Record<Unlock, string>>; ready: boolean }>(() => ({ prices: {}, ready: false }));

let started = false;

/** Connect to the store once (when the app opens): load prices and listen for purchases. */
export async function initIap() {
  if (started) return;
  started = true;
  try {
    await RNIap.initConnection();
    RNIap.purchaseUpdatedListener(async (purchase) => {
      const unlock = unlockFor(purchase.productId);
      if (!unlock) return;
      useUnlocks.getState().setUnlocked({ [unlock]: true });
      log('iap', 'unlocked', unlock);
      try {
        await RNIap.finishTransaction({ purchase, isConsumable: false });
      } catch (e) {
        logWarn('iap', 'finishTransaction failed', e);
      }
    });
    RNIap.purchaseErrorListener((e) => {
      if (e.code === RNIap.ErrorCode.E_USER_CANCELLED) return;
      logWarn('iap', 'purchase failed', e.code, e.message);
      showMenu("Purchase Didn't Go Through", e.message || 'Please try again later.');
    });
    const products = await RNIap.getProducts({ skus: Object.values(PRODUCT_IDS) });
    const prices: Partial<Record<Unlock, string>> = {};
    for (const p of products) {
      const u = unlockFor(p.productId);
      if (u) prices[u] = p.localizedPrice;
    }
    useProducts.setState({ prices, ready: true });
    log('iap', 'products', Object.keys(prices).join(', ') || 'none found');
  } catch (e) {
    logWarn('iap', 'store unavailable', e);
  }
}

export async function buy(unlock: Unlock) {
  const sku = PRODUCT_IDS[unlock];
  log('iap', 'buy', unlock);
  try {
    if (!useProducts.getState().prices[unlock]) throw new Error('The App Store is not available right now. Please try again later.');
    // The unlock happens in purchaseUpdatedListener, when Apple confirms the purchase.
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
    const purchases = await RNIap.getAvailablePurchases();
    const found = new Set(purchases.map((p) => unlockFor(p.productId)).filter((u): u is Unlock => !!u));
    if (found.size) useUnlocks.getState().setUnlocked(Object.fromEntries([...found].map((u) => [u, true])));
    showMenu(found.size ? 'Purchases Restored' : 'Nothing To Restore', found.size ? `Unlocked: ${[...found].map((u) => UNLOCK_NAMES[u]).join(' and ')}.` : 'No ArenaBox purchases were found for this Apple ID.');
  } catch (e: any) {
    showMenu("Couldn't Restore Purchases", e?.message ?? String(e));
  }
}

export const UNLOCK_NAMES: Record<Unlock, string> = {
  unlimited: 'Unlimited Binders, Decks And Lists',
  themes: 'Themes',
};

const UNLOCK_INFO: Record<Unlock, string> = {
  unlimited: `Free, you can make up to ${FREE_LIMIT} binders, decks and lists in total (Unsorted and the Missing lists don't count). Unlock as many as you like with a one-time purchase.`,
  themes: 'Unlock the Black, Ocean, Forest and Sakura themes and every accent color with a one-time purchase. Dark and Light stay free.',
};

/** The offer for an unlock: buy it, restore it, or not now. */
export function offerUnlock(unlock: Unlock, why?: string) {
  const price = useProducts.getState().prices[unlock];
  showMenu(UNLOCK_NAMES[unlock], `${why ? `${why}\n\n` : ''}${UNLOCK_INFO[unlock]}`, [
    { text: price ? `Unlock For ${price}` : 'Unlock', onPress: () => void buy(unlock) },
    { text: 'Restore Purchases', onPress: () => void restorePurchases() },
    { text: 'Not Now', style: 'cancel' },
  ]);
}

/** Binders, decks and lists you made (Unsorted and the automatic lists aren't counted). */
export function madeCount() {
  const s = useStore.getState();
  return s.binders.filter((b) => b.id !== DEFAULT_BINDER_ID).length + s.decks.length + s.lists.length;
}

/**
 * Before making a binder, deck or list: go ahead when there's room (or Unlimited is unlocked),
 * otherwise offer the unlock. Returns whether it may be made.
 */
export function canMakeMore(): boolean {
  if (!limitReached()) return true;
  offerLimitUnlock();
  return false;
}

/** At the free limit, without Unlimited. */
export const limitReached = () => !useUnlocks.getState().unlimited && madeCount() >= FREE_LIMIT;
export const offerLimitUnlock = () => offerUnlock('unlimited', `You've made ${FREE_LIMIT} binders, decks and lists, the free limit.`);
