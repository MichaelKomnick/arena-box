import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../../src/theme';
import { TabHeader } from '../../src/components/BackHeader';

/**
 * Tab icons: the same icons as the tutorial uses for each part of the app (filled when selected).
 * Search, Collection (binders and lists), Scan, Decks, Trade, Settings.
 */
type IconName = keyof typeof Ionicons.glyphMap;
const icon =
  (name: string) =>
  ({ color, focused, size }: { color: string; focused: boolean; size: number }) => <Ionicons name={(focused ? name : `${name}-outline`) as IconName} size={size} color={color} />;

/** The six tabs. */
export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.surface },
        headerTintColor: colors.text,
        // Same app-drawn header as every other screen (no system glass bubbles).
        header: (props) => <TabHeader {...props} />,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.muted,
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Search', tabBarIcon: icon('search') }} />
      <Tabs.Screen name="collection" options={{ title: 'Collection', tabBarIcon: icon('folder-open') }} />
      <Tabs.Screen name="scan" options={{ title: 'Scan', tabBarIcon: icon('scan'), headerShown: false }} />
      <Tabs.Screen name="decks" options={{ title: 'Decks', tabBarIcon: icon('layers') }} />
      <Tabs.Screen name="trade" options={{ title: 'Trade', tabBarIcon: icon('swap-horizontal') }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings', tabBarIcon: icon('settings') }} />
    </Tabs>
  );
}
