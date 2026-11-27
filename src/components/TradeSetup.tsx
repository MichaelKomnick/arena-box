import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { inScreenOrder } from '../store/arrange';
import { copies } from '../store/collection';
import { useStore } from '../store/useStore';
import { plural } from '../textFormat';
import { colors } from '../theme';
import { NICKNAME_MAX } from '../trade/protocol';
import { Button, Input, SheetHeader, styles } from './ui';

/**
 * Before starting or joining a trade (and from a trade's Yours tab): your nickname and the binders
 * open for trades. Both are remembered for next time.
 * mode start/join: the button goes on to start or join; binders: only the binders, to change them mid-trade.
 */
export function TradeSetup({ mode, onContinue, onClose }: { mode: 'start' | 'join' | 'binders' | null; onContinue: () => void; onClose: () => void }) {
  const { binders, folders, collection, tradeNickname, tradeBinderIds, setTradeSetup } = useStore();
  const count = (binderId: string) => Object.values(collection).reduce((a, e) => a + copies(e.binders[binderId]), 0);
  const toggle = (id: string) => setTradeSetup({ binderIds: tradeBinderIds.includes(id) ? tradeBinderIds.filter((x) => x !== id) : [...tradeBinderIds, id] });
  const shared = binders.filter((b) => tradeBinderIds.includes(b.id)).reduce((a, b) => a + count(b.id), 0);
  const title = mode === 'start' ? 'Start A Trade' : mode === 'join' ? 'Join A Trade' : 'Binders Open For Trades';

  return (
    <Modal visible={!!mode} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
          <View style={{ padding: 16, paddingBottom: 8 }}>
            <SheetHeader title={title} onClose={onClose} />
          </View>
          <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 0, gap: 10 }} keyboardShouldPersistTaps="handled">
            {mode !== 'binders' ? (
              <>
                <Text style={styles.h2}>Your Nickname</Text>
                <Input value={tradeNickname} onChangeText={(nickname) => setTradeSetup({ nickname })} placeholder="Shown to the person you trade with" maxLength={NICKNAME_MAX} autoCorrect={false} />
              </>
            ) : null}
            <Text style={[styles.h2, mode !== 'binders' && { marginTop: 8 }]}>Binders Open For Trades</Text>
            <Text style={styles.muted}>
              The other person sees every card in these binders, and nothing else. {shared ? `You're sharing ${plural(shared, 'card')}.` : "Pick at least one to give cards. A binder just for trades works well."}
            </Text>
            <View style={[styles.box, { overflow: 'hidden' }]}>
              {inScreenOrder(binders, folders, 'binder').map((b) => {
                const on = tradeBinderIds.includes(b.id);
                return (
                  <Pressable key={b.id} onPress={() => toggle(b.id)} accessibilityRole="checkbox" accessibilityState={{ checked: on }} style={({ pressed }) => [styles.row, { paddingVertical: 12 }, pressed && { backgroundColor: colors.surface2 }]}>
                    <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color={on ? colors.accent : colors.muted} style={{ marginRight: 12 }} />
                    <Text style={[styles.name, { flex: 1 }]}>{b.name}</Text>
                    <Text style={styles.muted}>{plural(count(b.id), 'card')}</Text>
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>
          <View style={{ padding: 16, paddingTop: 8 }}>
            <Button title={mode === 'start' ? 'Start Trade' : mode === 'join' ? 'Next: Scan Or Type The Code' : 'Done'} onPress={onContinue} />
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}
