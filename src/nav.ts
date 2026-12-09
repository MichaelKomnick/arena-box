import { router, type Href } from 'expo-router';

/**
 * Opening a screen inside the tab you're in. Every screen (a card, binder, deck, list, History…)
 * exists once per tab (app/(tabs)/(search,collection,…)/), so it opens over that tab with the tab
 * bar still showing, and each tab keeps its own back history while you switch between them.
 */

/** The tab in front, as its route group ('(search)', '(collection)', …); set by the tabs layout. */
let current = '(search)';
export function setCurrentTab(group: string) {
  current = group;
}

/** A screen's path (like /card/123) in the tab in front. */
const inTab = (path: string) => `/(tabs)/${current}${path}` as Href;

/** Like router.push and router.replace, kept in the tab in front. */
export const nav = {
  push: (path: string) => router.push(inTab(path)),
  replace: (path: string) => router.replace(inTab(path)),
};
