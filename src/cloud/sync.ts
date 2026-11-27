/**
 * iCloud Backup: keeps the collection, binders, decks and lists in the person's iCloud, and the same
 * on all their devices. Off until turned on (Settings, or the tutorial).
 *
 * How a sync goes (runOnce):
 * 1. Ask iCloud which version is saved. If it isn't the one this device last synced with (base),
 *    read it and merge in what changed there (merge.ts).
 * 2. If this device has changes iCloud doesn't, save a new version. iCloud refuses it when another
 *    device saved in between (CHANGED); then start over.
 * A device that has its own data when it first meets a backup asks what to do with both (askFirst).
 *
 * Counting a change twice is the thing to avoid. base always moves together with the data (applyCloud,
 * splitStorage). `pending` is what's being saved: if the app closes before hearing whether that
 * worked, the next sync finds its id in the saved file (as its rev, or among its ancestors) and
 * knows that those changes are in it.
 *
 * Syncs run when the app opens or comes back, a few seconds after a change, when the app is left,
 * and once a minute while it's open.
 */
import { AppState } from 'react-native';
import { create } from 'zustand';
import { showMenu } from '../components/AppMenu';
import { log, logWarn } from '../log';
import { ownedCount } from '../store/collection';
import { referencedCardIds } from '../store/references';
import { CloudState, CloudVersion, dataLoadFailed, DEFAULT_BINDER_ID, readBackup, useStore, whenSaved } from '../store/useStore';
import { plural } from '../textFormat';
import type { Card } from '../types';
import { cloudAvailable, cloudHead, cloudRead, cloudRemove, cloudWrite, deviceName, problemOf, PROBLEM_TEXT } from './icloud';
import { CloudData, combine, isEmptyData, merge, same } from './merge';

/** The backup file's format; a newer one was saved by a newer app. */
const FORMAT = 1;
/** Ids of earlier versions kept in the file (see pending). */
const MAX_ANCESTORS = 300;
/** Wait this long after a change, so a run of changes is saved once. */
const AFTER_CHANGE_MS = 4000;
/** Check for other devices' changes this often while the app is open. */
const CHECK_EVERY_MS = 60_000;

/** The backup file. */
interface CloudFile {
  format: number;
  rev: string;
  /** The versions before this one, newest first. */
  ancestors: string[];
  data: CloudData;
  /** Names and pictures of the cards it mentions, until the card data has downloaded on a new device. */
  cards: Record<string, Card>;
}

/** What Settings shows about syncing (not saved). */
export const useCloud = create<{ syncing: boolean; problem?: string; syncedAt?: number }>(() => ({ syncing: false }));

const st = () => useStore.getState();
/** What's synced, as it is on this device now. */
const localData = (): CloudData => {
  const { collection, binders, decks, lists, folders } = st();
  return { collection, binders, decks, lists, folders };
};
const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

/** Read a backup file. Throws plain words when it can't be used. */
function parseFile(text: string): CloudFile {
  const file = JSON.parse(text) as CloudFile;
  if (file.format > FORMAT) throw new Error('The backup was made by a newer ArenaBox. Update the app to sync.');
  readBackup(JSON.stringify(file.data)); // checks its shape
  return file;
}

/** The cards some data mentions, without prices, text and other details. */
function cardsIn(data: CloudData): Record<string, Card> {
  const { cardCache } = st();
  const out: Record<string, Card> = {};
  for (const id of referencedCardIds(data)) {
    const c = cardCache[id];
    if (c) out[id] = { id, name: c.name, number: c.number, rarity: c.rarity, imageUrl: c.imageUrl, setId: c.setId, setName: c.setName, series: c.series };
  }
  return out;
}

/** Keep cards this phone doesn't have yet. */
function keepCards(cards: Record<string, Card> | undefined) {
  const missing = Object.values(cards ?? {}).filter((c) => !st().cardCache[c.id]);
  if (missing.length) st().cacheCards(missing);
}

/** A file's ancestors as they'll be in the version after it. */
const lineage = (file: CloudFile) => [file.rev, ...(file.ancestors ?? [])].slice(0, MAX_ANCESTORS);

/** What the last file seen would pass on to the next version. */
let ancestors: string[] = [];

/** What was here when last compared with base and found the same, to skip comparing it again. */
let clean: CloudData | undefined;
const unchangedSince = (d: CloudData) => !!clean && clean.collection === d.collection && clean.binders === d.binders && clean.decks === d.decks && clean.lists === d.lists && clean.folders === d.folders;

/** One pass (see the top of the file). Returns false when it has to be done again. */
async function runOnce(): Promise<boolean> {
  const rev = await cloudHead();
  let cloud = st().cloud;
  if (!cloud) return true; // turned off meanwhile

  if (!rev) {
    // Synced before, and now it's gone: deleted from another device (or this is another Apple account).
    if (cloud.base) {
      st().applyCloud(undefined);
      log('cloud', 'nothing in iCloud any more; turned off');
      showMenu('iCloud Backup Is Off', `The backup is no longer in iCloud, so ArenaBox stopped syncing on this ${deviceName}. Everything here stays. Turn it on again in Settings to make a new backup.`);
      return true;
    }
    ancestors = [];
  } else if (rev !== cloud.base?.rev || !ancestors.length) {
    const text = await cloudRead();
    if (!text) return false; // deleted between the two calls
    const file = parseFile(text);
    cloud = st().cloud;
    if (!cloud) return true;
    const line = lineage(file);
    // The newest version this device knows that the file was built on.
    const base = [...(cloud.pending ?? []), cloud.base].find((v): v is CloudVersion => !!v && line.includes(v.rev));
    if (!base && !adopt(file)) return true; // waiting for the person's answer
    if (base && base.rev !== file.rev) {
      const mine = localData();
      const merged = merge(base.data, mine, file.data, DEFAULT_BINDER_ID);
      keepCards(file.cards);
      log('cloud', 'merged changes from iCloud');
      st().applyCloud({ base: { rev: file.rev, data: file.data } }, same(merged, mine) ? undefined : merged);
    } else if (base) st().applyCloud({ base });
    ancestors = line;
    clean = undefined;
  }

  cloud = st().cloud;
  if (!cloud) return true;
  const data = localData();
  if (cloud.base && (unchangedSince(data) || same(data, cloud.base.data))) {
    clean = data;
    return true; // nothing new here
  }
  // Remember what's being saved, on the phone, before saving it (see the top of the file).
  const version: CloudVersion = { rev: uid(), data };
  st().applyCloud({ ...cloud, pending: [version, ...(cloud.pending ?? [])].slice(0, 3) });
  await whenSaved();
  const file: CloudFile = { format: FORMAT, rev: version.rev, ancestors, data, cards: cardsIn(data) };
  try {
    await cloudWrite(version.rev, JSON.stringify(file));
  } catch (e) {
    if (problemOf(e) === 'CHANGED') return false;
    throw e;
  }
  ancestors = lineage(file);
  if (st().cloud) st().applyCloud({ base: version });
  log('cloud', 'saved to iCloud');
  return same(localData(), data); // changed while saving: once more
}

/**
 * First sync with a backup this device doesn't know. Take it when there's nothing here, keep what's
 * here when there's nothing in it (or it's the same); otherwise ask. Returns whether syncing can go on.
 */
function adopt(file: CloudFile): boolean {
  const mine = localData();
  const base: CloudState = { base: { rev: file.rev, data: file.data } };
  keepCards(file.cards);
  if (isEmptyData(mine, DEFAULT_BINDER_ID)) {
    log('cloud', 'restored from iCloud');
    st().applyCloud(base, file.data);
    return true;
  }
  if (isEmptyData(file.data, DEFAULT_BINDER_ID) || same(mine, file.data)) {
    st().applyCloud(base);
    return true;
  }
  askFirst(file);
  return false;
}

/** The question on screen, so syncing waits for its answer. */
let asking = false;

/** "229 cards, 5 binders, 9 decks and 2 lists" */
function contents(d: CloudData): string {
  const cardCount = Object.keys(d.collection).reduce((a, id) => a + ownedCount(d.collection, id), 0);
  return `${plural(cardCount, 'card')}, ${plural(d.binders.length, 'binder')}, ${plural(d.decks.length, 'deck')} and ${plural(d.lists.length, 'list')}`;
}

/** This device and iCloud both have data that never synced: which to keep? */
function askFirst(file: CloudFile) {
  asking = true;
  clean = undefined;
  /** Carry on from the file, with what was chosen here; what differs from the file is saved next. */
  const choose = (data?: CloudData) => {
    asking = false;
    clean = undefined;
    st().applyCloud({ base: { rev: file.rev, data: file.data } }, data);
    void syncNow();
  };
  const pick = () =>
    showMenu(
      'There Is Already A Backup',
      `iCloud has ${contents(file.data)}.\nThis ${deviceName} has ${contents(localData())}.\n\nCombine keeps everything from both. Where both have the same card in the same binder, the larger count is kept.`,
      [
        { text: 'Combine Both', onPress: () => choose(combine(localData(), file.data, DEFAULT_BINDER_ID)) },
        { text: 'Use The iCloud Backup', onPress: () => confirm(`Replace what's on this ${deviceName}?`, `It has ${contents(localData())}.`, () => choose(file.data)) },
        { text: `Use This ${deviceName}`, onPress: () => confirm('Replace the iCloud backup?', `It has ${contents(file.data)}. Your other devices will change to match this ${deviceName}.`, () => choose()) },
        { text: 'Cancel', style: 'cancel', onPress: turnOffCloud },
      ]
    );
  const confirm = (title: string, message: string, go: () => void) =>
    showMenu(title, message, [
      { text: 'Replace', style: 'destructive', onPress: go },
      { text: 'Back', style: 'cancel', onPress: pick },
    ]);
  pick();
}

/** The sync under way, and whether something came up for another one after it. */
let running: Promise<void> | null = null;
let again = false;

/** Sync now, or right after the sync under way. */
export function syncNow(): Promise<void> {
  if (!cloudAvailable || !st().cloud || asking || dataLoadFailed()) return Promise.resolve();
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    useCloud.setState({ syncing: true });
    try {
      // A few tries: each one starts over because something changed on either side.
      let done = false;
      for (let i = 0; i < 5 && !done; i++) done = await runOnce();
      useCloud.setState({ problem: undefined, syncedAt: asking ? undefined : Date.now() });
    } catch (e: any) {
      const problem = problemOf(e);
      logWarn('cloud', 'sync failed', problem, e?.message ?? e);
      useCloud.setState({ problem: e instanceof Error && e.message.startsWith('The backup was made') ? e.message : PROBLEM_TEXT[problem] });
    } finally {
      useCloud.setState({ syncing: false });
      running = null;
    }
    if (again) {
      again = false;
      void syncNow();
    }
  })();
  return running;
}

/** Turn iCloud Backup on: the first sync follows at once. */
export function turnOnCloud() {
  log('cloud', 'turned on');
  clean = undefined;
  ancestors = [];
  st().applyCloud({});
  void syncNow();
}

/** Turn it off on this device. What's in iCloud, and other devices, stay as they are. */
export function turnOffCloud() {
  log('cloud', 'turned off');
  asking = false;
  st().applyCloud(undefined);
  useCloud.setState({ problem: undefined, syncedAt: undefined });
}

/** Delete the backup from iCloud, and turn it off here (other devices turn it off when they notice). */
export async function deleteCloudBackup() {
  turnOffCloud();
  await running?.catch(() => {});
  try {
    await cloudRemove();
    log('cloud', 'backup deleted');
    showMenu('Backup Deleted', `The backup is no longer in iCloud. Everything on this ${deviceName} stays.`);
  } catch (e) {
    showMenu("Couldn't Delete The Backup", PROBLEM_TEXT[problemOf(e)]);
  }
}

/** Start syncing by itself (once, when the app opens). Returns how to stop. */
export function startCloud(): () => void {
  if (!cloudAvailable) return () => {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  const now = () => {
    clearTimeout(timer);
    if (useStore.persist.hasHydrated()) void syncNow();
  };
  const unhydrate = useStore.persist.onFinishHydration(now);
  now();
  // A change to anything synced, unless it's what a sync just brought.
  const unwatch = useStore.subscribe((s, prev) => {
    if (!s.cloud || s.cloud !== prev.cloud) return;
    if (s.collection === prev.collection && s.binders === prev.binders && s.decks === prev.decks && s.lists === prev.lists && s.folders === prev.folders) return;
    clearTimeout(timer);
    timer = setTimeout(now, AFTER_CHANGE_MS);
  });
  const app = AppState.addEventListener('change', (s) => s !== 'inactive' && now());
  const every = setInterval(() => AppState.currentState === 'active' && now(), CHECK_EVERY_MS);
  return () => {
    unhydrate();
    unwatch();
    app.remove();
    clearInterval(every);
    clearTimeout(timer);
  };
}
