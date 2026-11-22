import { Tabs } from 'expo-router';
import { Text } from 'react-native';
import { colors } from '../../src/theme';

const icon = (glyph: string) => ({ color }: { color: string }) => <Text style={{ color, fontSize: 20 }}>{glyph}</Text>;

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.surface },
        headerTintColor: colors.text,
        headerRightContainerStyle: { paddingRight: 16 }, // header buttons (e.g. History) line up like other screens'
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.muted,
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Search', tabBarIcon: icon('⌕') }} />
      <Tabs.Screen name="collection" options={{ title: 'Collection', tabBarIcon: icon('▤') }} />
      <Tabs.Screen name="scan" options={{ title: 'Scan', tabBarIcon: icon('◉'), headerShown: false }} />
      <Tabs.Screen name="decks" options={{ title: 'Decks', tabBarIcon: icon('▦') }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings', tabBarIcon: icon('⚙') }} />
    </Tabs>
  );
}
