import { Tabs, useSegments } from 'expo-router';
import { useEffect } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../../src/theme';
import { setCurrentTab } from '../../src/nav';

/**
 * Tab icons: the same icons as the tutorial uses for each part of the app (filled when selected).
 * Search, Collection (binders and lists), Scan, Decks, Trade, Settings.
 */
type IconName = keyof typeof Ionicons.glyphMap;
const icon =
  (name: string) =>
  ({ color, focused, size }: { color: string; focused: boolean; size: number }) => <Ionicons name={(focused ? name : `${name}-outline`) as IconName} size={size} color={color} />;

/**
 * The six tabs, always at the bottom. Each tab holds a stack of screens (the shared layout in
 * app/(tabs)/(search,collection,…)/), which draws the headers. Tapping the tab you're in goes back
 * to its first screen.
 */
export default function TabsLayout() {
  // Which tab is in front, so screens opened with nav.push stay in it.
  const tab = (useSegments() as string[])[1];
  useEffect(() => {
    if (tab) setCurrentTab(tab);
  }, [tab]);
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.muted,
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen name="(search)" options={{ title: 'Search', tabBarIcon: icon('search') }} />
      <Tabs.Screen name="(collection)" options={{ title: 'Collection', tabBarIcon: icon('folder-open') }} />
      <Tabs.Screen name="(scan)" options={{ title: 'Scan', tabBarIcon: icon('scan') }} />
      <Tabs.Screen name="(decks)" options={{ title: 'Decks', tabBarIcon: icon('layers') }} />
      <Tabs.Screen name="(trade)" options={{ title: 'Trade', tabBarIcon: icon('swap-horizontal') }} />
      <Tabs.Screen name="(settings)" options={{ title: 'Settings', tabBarIcon: icon('settings') }} />
    </Tabs>
  );
}
