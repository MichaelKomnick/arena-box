import qrcode from 'qrcode-generator';
import React, { useMemo } from 'react';
import { View } from 'react-native';

/**
 * A QR code drawn with plain views (dark squares on white, with the quiet border scanners need),
 * so no image or SVG library is needed. size: the whole code's width in points.
 */
export function QrCode({ value, size }: { value: string; size: number }) {
  const rows = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(value);
    qr.make();
    const n = qr.getModuleCount();
    return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => qr.isDark(r, c)));
  }, [value]);
  const border = 4; // modules of white around the code
  const cell = Math.floor(size / (rows.length + border * 2));
  return (
    <View style={{ backgroundColor: '#fff', padding: cell * border, alignSelf: 'center', borderRadius: 8 }} accessibilityRole="image" accessibilityLabel="QR code for this trade">
      {rows.map((row, r) => (
        <View key={r} style={{ flexDirection: 'row' }}>
          {row.map((dark, c) => (
            <View key={c} style={{ width: cell, height: cell, backgroundColor: dark ? '#000' : '#fff' }} />
          ))}
        </View>
      ))}
    </View>
  );
}
