/**
 * Where the automatic backup is kept: the person's own iCloud (modules/arena-cloud talks to it).
 * The only file that knows about iCloud; another service needs the same four functions.
 */
import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

/** The native side (see ArenaCloudModule.swift). */
interface Native {
  head(): Promise<string | null>;
  read(): Promise<string | null>;
  write(rev: string, text: string): Promise<void>;
  remove(): Promise<void>;
}
const native = requireOptionalNativeModule<Native>('ArenaCloud');

/** Whether this phone or tablet has it (Apple devices). */
export const cloudAvailable = !!native;
/** "iPhone" or "iPad", for messages. */
export const deviceName = Platform.OS === 'ios' ? (Platform.isPad ? 'iPad' : 'iPhone') : 'device';

/** Why something didn't work. CHANGED: another device saved first, so fetch again. */
export type CloudProblem = 'CHANGED' | 'OFFLINE' | 'SIGNED_OUT' | 'FULL' | 'FAILED';

/** A failed call's problem. */
export const problemOf = (e: any): CloudProblem => (['CHANGED', 'OFFLINE', 'SIGNED_OUT', 'FULL'].includes(e?.code) ? e.code : 'FAILED');

/** Each problem in plain words. */
export const PROBLEM_TEXT: Record<CloudProblem, string> = {
  CHANGED: 'Another device is syncing. Trying again soon.',
  OFFLINE: "Can't reach iCloud right now. It tries again by itself.",
  SIGNED_OUT: `This ${deviceName} isn't signed in to iCloud. Sign in from the Settings app.`,
  FULL: 'Your iCloud storage is full, so the backup is out of date.',
  FAILED: "iCloud didn't accept the backup. It tries again by itself.",
};

/** The saved version's id (null: nothing saved), and its file. */
export const cloudHead = () => native!.head();
export const cloudRead = () => native!.read();
/** Save a version on top of the one last read or asked about. Fails with CHANGED if that's no longer the latest. */
export const cloudWrite = (rev: string, text: string) => native!.write(rev, text);
/** Delete what's saved. */
export const cloudRemove = () => native!.remove();
