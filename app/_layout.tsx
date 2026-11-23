import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { syncCatalog } from '../src/catalog/sync';
import { CardViewer } from '../src/components/CardViewer';
import { useStore } from '../src/store/useStore';
import { colors } from '../src/theme';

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

export default function RootLayout() {
  useCatalogSync();
  return (
    <>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.surface },
          headerTintColor: colors.text,
          contentStyle: { backgroundColor: colors.bg },
          // Back buttons show only the arrow. On iOS 27 a back button with text ("‹ Search") goes
          // blank and stops responding after iOS shrinks and re-grows that text a few times, which
          // card pages (titled with card names of every length) cause. Apple feedback FB24801640.
          headerBackButtonDisplayMode: 'minimal',
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="card/[id]" options={{ title: 'Card' }} />
        <Stack.Screen name="binder/[id]" options={{ title: 'Binder' }} />
        <Stack.Screen name="set/[code]" options={{ title: 'Set' }} />
        <Stack.Screen name="scan-history" options={{ title: 'Scan history' }} />
        <Stack.Screen name="history/index" options={{ title: 'History' }} />
        <Stack.Screen name="history/[id]" options={{ title: 'Change' }} />
        <Stack.Screen name="deck/[id]" options={{ title: 'Deck' }} />
        {/* A normal screen, so it has a back arrow (a modal sheet only closed by swiping down). */}
        <Stack.Screen name="deck/add" options={{ title: 'Add Cards' }} />
        <Stack.Screen name="deck/ap" options={{ title: 'Add Action Points' }} />
      </Stack>
      <CardViewer />
    </>
  );
}
