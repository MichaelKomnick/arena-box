import { router } from 'expo-router';
import { View } from 'react-native';
import { CardSearch } from '../../src/components/CardSearch';
import { styles } from '../../src/components/ui';

export default function SearchScreen() {
  return (
    <View style={styles.screen}>
      <CardSearch onPick={(c) => router.push(`/card/${c.id}`)} />
    </View>
  );
}
