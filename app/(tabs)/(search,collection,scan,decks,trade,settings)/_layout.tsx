import { Stack } from 'expo-router';
import { colors } from '../../../src/theme';
import { StackHeader } from '../../../src/components/BackHeader';

/** Each tab's first screen (its file in app/(tabs)/(tab)/) and title. */
const ROOTS: Record<string, { name: string; title: string }> = {
  '(search)': { name: 'index', title: 'Search' },
  '(collection)': { name: 'collection', title: 'Collection' },
  '(scan)': { name: 'scan', title: 'Scan' },
  '(decks)': { name: 'decks', title: 'Decks' },
  '(trade)': { name: 'trade', title: 'Trade' },
  '(settings)': { name: 'settings', title: 'Settings' },
};

/**
 * One tab's screens: the tab's own screen, then whatever is opened from it (a card, binder, deck,
 * History…), stacked under the tab bar so the tabs stay in reach. Every tab has its own copy of
 * these screens (this folder's name lists the tabs), so each keeps its own back history. Open them
 * with nav.push (src/nav.ts), which keeps them in the tab in front.
 */
export default function TabStack({ segment }: { segment: string }) {
  const root = ROOTS[segment] ?? ROOTS['(search)'];
  return (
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
      {/* The camera fills the Scan tab, with no header. */}
      <Stack.Screen name={root.name} options={{ title: root.title, headerShown: root.name !== 'scan' }} />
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
  );
}
