import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { router, Stack, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useRef } from 'react';
import { AppState, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { syncCatalog } from '../src/catalog/sync';
import { useStore } from '../src/store/useStore';
import { colors } from '../src/theme';
import { StackHeader } from '../src/components/BackHeader';
import { AppMenuHost } from '../src/components/AppMenu';
import { Tutorial } from '../src/components/Tutorial';
import { installLog, log } from '../src/log';
import { startCloud } from '../src/cloud/sync';
import { connect, recheck } from '../src/iap';
import { useUnlocks } from '../src/purchases';
import { themeById, useTheme } from '../src/themes';

// The app's log (sent with bug reports) starts before anything else runs.
installLog();

/** Sync the card catalog when the app opens or comes back to the foreground. */
function useCatalogSync() {
  useEffect(() => {
    const run = () => void syncCatalog();
    if (useStore.persist.hasHydrated()) run();
    const unhydrate = useStore.persist.onFinishHydration(run);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && useStore.persist.hasHydrated() && run());
    return () => {
      unhydrate();
      sub.remove();
    };
  }, []);
}

/**
 * The app's root: starts the log, the card data sync, iCloud Backup and the store connection, loads the theme, and
 * holds the screens (expo-router makes one from each file in app/), the tutorial and the menus.
 */
export default function RootLayout() {
  useCatalogSync();
  // Screens visited, for the log.
  const path = usePathname();
  useEffect(() => log('screen', path), [path]);

  // The saved theme is read before the first screen is drawn, so the app opens in its colors.
  const { loaded, version, themeId } = useTheme();
  useEffect(() => void useTheme.getState().load(), []);
  // Pro's price and whether it's bought, again when the app comes back to the front (a
  // refund, or a code redeemed in the App Store).
  useEffect(() => {
    void connect();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && void recheck());
    return () => sub.remove();
  }, []);
  // iCloud Backup, when it's on.
  useEffect(startCloud, []);
  // Buying, restoring or losing Pro puts the home-screen icon in line with the theme.
  useEffect(() => useUnlocks.subscribe((s, prev) => s.pro !== prev.pro && useTheme.getState().syncIcon()), []);
  // A theme change redraws everything (key below), which can land on the first tab: go back to
  // Settings, where the theme was changed.
  const firstVersion = useRef(version);
  useEffect(() => {
    if (version === firstVersion.current) return;
    log('theme', 'changed to', themeId);
    setTimeout(() => router.navigate('/settings'), 0);
  }, [version, themeId]);
  // The window behind everything, seen along an edge for a moment as an iPad is turned (white unless set).
  useEffect(() => {
    if (loaded) void SystemUI.setBackgroundColorAsync(colors.bg);
  }, [loaded, version]);
  if (!loaded) return <View style={{ flex: 1, backgroundColor: '#000' }} />;

  // The navigation's own backgrounds, seen for a moment behind the screens as an iPad is turned
  // (nearly white unless set).
  const light = themeById(themeId).light;
  const base = light ? DefaultTheme : DarkTheme;
  const navigation = { ...base, colors: { ...base.colors, background: colors.bg, card: colors.surface, text: colors.text, border: colors.border, primary: colors.accent } };

  return (
    // Dragging to reorder (OrganizedList) needs the gesture library's root view around everything.
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider key={version} value={navigation}>
        <StatusBar style={light ? 'dark' : 'light'} />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: colors.surface },
            headerTintColor: colors.text,
            contentStyle: { backgroundColor: colors.bg },
            // The app draws its own header (BackHeader): arrow-only back button, title, the screen's
            // buttons. No system glass bubbles, and it avoids an iOS 27 bug where a system back
            // button with text goes blank and unresponsive (Apple feedback FB24801640).
            header: (props) => <StackHeader {...props} />,
            headerBackButtonDisplayMode: 'minimal',
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="card/[id]" options={{ title: 'Card' }} />
          <Stack.Screen name="binder/[id]" options={{ title: 'Binder' }} />
          <Stack.Screen name="set/[code]" options={{ title: 'Set' }} />
          <Stack.Screen name="scan-history" options={{ title: 'Scan history' }} />
          <Stack.Screen name="history/index" options={{ title: 'History' }} />
          <Stack.Screen name="list/[id]" options={{ title: 'List' }} />
          <Stack.Screen name="history/[id]" options={{ title: 'Change' }} />
          <Stack.Screen name="deck/[id]" options={{ title: 'Deck' }} />
          {/* A normal screen, so it has a back arrow (a modal sheet only closed by swiping down). */}
          <Stack.Screen name="deck/add" options={{ title: 'Add Cards' }} />
          <Stack.Screen name="deck/ap" options={{ title: 'Add Action Points' }} />
          <Stack.Screen name="bug-report" options={{ title: 'Report A Bug' }} />
          <Stack.Screen name="trade/room" options={{ title: 'Trade' }} />
          <Stack.Screen name="trade/[code]" options={{ title: 'Trade' }} />
          <Stack.Screen name="import" options={{ title: 'Import' }} />
        </Stack>
        {/* The tour: opens by itself the first time, and from Settings. */}
        <Tutorial />
        {/* The app's themed menus and dialogs (showMenu) appear here. */}
        <AppMenuHost />
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}
