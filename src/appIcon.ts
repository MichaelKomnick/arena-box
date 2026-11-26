/**
 * The home-screen icon follows the theme (with ArenaBox Pro and "Match App Icon To Theme"
 * on): the logo in the theme's background and accent. The icons are made ahead of time by
 * scripts/make-icons.mjs (iOS only switches between icons built into the app); appIconNames.json
 * says which one goes with each theme and accent (null = the default Dark + orange icon).
 * iOS shows a short "You have changed the icon" alert each time; apps can't hide it.
 * iOS only: on Android the library switches icons by turning off the app's main screen entry,
 * which breaks the home-screen shortcut and links into the app.
 */
import { getAppIconName, setAlternateAppIcon, supportsAlternateIcons } from 'expo-alternate-app-icons';
import { Platform } from 'react-native';
import names from './appIconNames.json';
import { log, logWarn } from './log';

/** Whether the icon can follow the theme here. */
export const appIconsSupported = Platform.OS === 'ios' && supportsAlternateIcons;

/** "theme|accent" -> icon name (null: the default icon). */
const table = names as Record<string, string | null>;

/** The icon for a theme and accent. */
const iconFor = (themeId: string, accent: string | null) => table[`${themeId}|${accent ?? 'own'}`] ?? null;

/** Set the icon for this theme (or the default when it shouldn't follow the theme), if it isn't already. */
export async function syncAppIcon(themeId: string, accent: string | null, follow: boolean) {
  if (!appIconsSupported) return;
  const want = follow ? iconFor(themeId, accent) : null;
  if ((getAppIconName() ?? null) === want) return;
  try {
    await setAlternateAppIcon(want);
    log('icon', 'app icon', want ?? 'default');
  } catch (e) {
    logWarn('icon', 'could not change the app icon', e);
  }
}
