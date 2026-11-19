import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { ApiKeyTutorial } from '../src/components/ApiKeyTutorial';
import { useStore } from '../src/store/useStore';
import { colors } from '../src/theme';

/** Open the API key tutorial on first launch, once saved state has loaded. */
function useFirstLaunchTutorial() {
  useEffect(() => {
    const check = () => {
      const { apiKey, onboardingDone, openTutorial } = useStore.getState();
      if (!apiKey && !onboardingDone) openTutorial();
    };
    if (useStore.persist.hasHydrated()) check();
    return useStore.persist.onFinishHydration(check);
  }, []);
}

export default function RootLayout() {
  useFirstLaunchTutorial();
  return (
    <>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.surface },
          headerTintColor: colors.text,
          contentStyle: { backgroundColor: colors.bg },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="card/[id]" options={{ title: 'Card' }} />
        <Stack.Screen name="binder/[id]" options={{ title: 'Binder' }} />
        <Stack.Screen name="scan-history" options={{ title: 'Scan history' }} />
        <Stack.Screen name="deck/[id]" options={{ title: 'Deck' }} />
        <Stack.Screen name="deck/add" options={{ title: 'Add cards', presentation: 'modal' }} />
      </Stack>
      <ApiKeyTutorial />
    </>
  );
}
