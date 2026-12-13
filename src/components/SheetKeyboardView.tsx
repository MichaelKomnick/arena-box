import React, { useEffect, useRef, useState } from 'react';
import { Dimensions, Keyboard, KeyboardEvent, Platform, StyleProp, View, ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

/**
 * The body of a page sheet (a Modal with presentationStyle="pageSheet") that keeps its content, and the
 * button at its bottom, above the keyboard.
 *
 * React Native's KeyboardAvoidingView measures from the top of the sheet, not the top of the screen, so
 * in a page sheet it lifts too little and the bottom of the form ends up behind the keyboard. A page sheet
 * always ends at the bottom of the screen, so its top is the screen height minus its own height; this
 * works out where the content really is on screen and pads by exactly how much the keyboard covers.
 */
export function SheetKeyboardView({
  style,
  contentStyle,
  children,
}: {
  /** The whole sheet (background, padding). */
  style?: StyleProp<ViewStyle>;
  /** The part that shrinks to stay above the keyboard. */
  contentStyle?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const sheet = useRef<View>(null);
  const box = useRef<View>(null);
  const [covered, setCovered] = useState(0);

  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    const onShow = (e: KeyboardEvent) => {
      const keyboardTop = e.endCoordinates.screenY;
      sheet.current?.measureInWindow((_sx, sheetY, _sw, sheetH) => {
        const sheetTop = Dimensions.get('screen').height - sheetH;
        box.current?.measureInWindow((_x, y, _w, h) => {
          const bottomOnScreen = sheetTop + (y - sheetY) + h;
          setCovered(Math.max(0, Math.round(bottomOnScreen - keyboardTop)));
        });
      });
    };
    const subs = [
      Keyboard.addListener('keyboardWillShow', onShow),
      Keyboard.addListener('keyboardWillChangeFrame', onShow),
      Keyboard.addListener('keyboardWillHide', () => setCovered(0)),
    ];
    return () => subs.forEach((s) => s.remove());
  }, []);

  return (
    <SafeAreaView ref={sheet} style={style} edges={['top', 'bottom']}>
      <View ref={box} style={[{ flex: 1 }, contentStyle, covered ? { paddingBottom: covered } : null]}>
        {children}
      </View>
    </SafeAreaView>
  );
}
