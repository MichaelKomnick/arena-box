import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, Text, View } from 'react-native';
import { colors } from '../theme';
import { Modal } from './Modal';
import { Button, Input, styles } from './ui';

/** A small centered dialog asking for a name (works on iOS and Android). */
export function NamePrompt({
  visible,
  title,
  placeholder,
  confirmLabel = 'Create',
  initial = '',
  onSubmit,
  onClose,
}: {
  visible: boolean;
  title: string;
  placeholder?: string;
  confirmLabel?: string;
  initial?: string;
  onSubmit: (name: string) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(initial);
  useEffect(() => {
    if (visible) setName(initial);
  }, [visible, initial]);

  const submit = () => {
    const n = name.trim();
    if (n) onSubmit(n);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: 28 }}>
          {/* Inner Pressable swallows taps so tapping the card doesn't close it. */}
          <Pressable onPress={() => {}} style={{ backgroundColor: colors.surface, borderRadius: 16, padding: 18, gap: 14 }}>
            <Text style={styles.h2}>{title}</Text>
            <Input value={name} onChangeText={setName} placeholder={placeholder} autoFocus onSubmitEditing={submit} returnKeyType="done" />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button title="Cancel" kind="ghost" onPress={onClose} style={{ flex: 1 }} />
              <Button title={confirmLabel} onPress={submit} disabled={!name.trim()} style={{ flex: 1 }} />
            </View>
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}
