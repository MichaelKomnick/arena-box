import { CameraView, useCameraPermissions } from 'expo-camera';
import React, { useState } from 'react';
import { Modal, Text, View } from 'react-native';
import { colors } from '../theme';
import { joinTrade, readCode } from '../trade/room';
import { CODE_LENGTH } from '../trade/protocol';
import { SheetKeyboardView } from './SheetKeyboardView';
import { Button, Input, SheetHeader, styles } from './ui';

/**
 * Join A Trade: scan the other phone's QR code with the camera, or type the 6-digit code (for a
 * trade over a call). Joining closes this; the Trade tab opens the trade once both are in.
 */
export function TradeJoin({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const [permission, requestPermission] = useCameraPermissions();
  const [typed, setTyped] = useState('');
  const code = readCode(typed);

  function join(c: string) {
    setTyped('');
    onClose();
    joinTrade(c);
  }

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SheetKeyboardView style={[styles.screen, { padding: 16 }]} contentStyle={{ flex: 1, gap: 12 }}>
        <SheetHeader title="Join A Trade" onClose={onClose} />
        <Text style={styles.muted}>Scan the QR code on the other phone's Trade tab.</Text>
        <View style={{ flex: 1, minHeight: 220, borderRadius: 16, overflow: 'hidden', backgroundColor: colors.surface, justifyContent: 'center' }}>
          {permission?.granted ? (
            visible ? (
              <CameraView
                style={{ flex: 1 }}
                facing="back"
                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onBarcodeScanned={({ data }) => {
                  const c = readCode(data);
                  if (c) join(c);
                }}
              />
            ) : null
          ) : (
            <View style={{ padding: 16, gap: 10, alignItems: 'center' }}>
              <Text style={[styles.muted, { textAlign: 'center' }]}>ArenaBox needs the camera to scan the code.</Text>
              <Button title="Allow The Camera" onPress={() => void requestPermission()} />
            </View>
          )}
        </View>
        <Text style={styles.muted}>Or type the code they tell you:</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Input
            value={typed}
            onChangeText={setTyped}
            placeholder={'0'.repeat(CODE_LENGTH)}
            keyboardType="number-pad"
            maxLength={CODE_LENGTH + 2}
            returnKeyType="go"
            onSubmitEditing={() => code && join(code)}
            style={{ flex: 1, fontSize: 22, textAlign: 'center' }}
          />
          <Button title="Join" onPress={() => code && join(code)} disabled={!code} />
        </View>
      </SheetKeyboardView>
    </Modal>
  );
}
