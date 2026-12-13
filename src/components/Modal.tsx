import React from 'react';
import { Modal as RNModal, ModalProps, Platform, useWindowDimensions, View } from 'react-native';

const ALL_ORIENTATIONS: ModalProps['supportedOrientations'] = ['portrait', 'portrait-upside-down', 'landscape', 'landscape-left', 'landscape-right'];

/**
 * React Native's Modal, allowed in every orientation, with page sheets that fit an iPad. Use this
 * instead of the one from 'react-native'.
 *
 * - On iOS a Modal supports only portrait unless told otherwise, so on an iPad held sideways it was
 *   laid out as if the iPad were upright: only part of the screen dimmed, and the sheet (or its
 *   buttons) ended up off screen.
 * - On an iPad, iOS shows a page sheet as a card narrower than the screen, but React Native (0.76)
 *   lays its content out at the full screen's size, so the right side of every row was cut off.
 *   There, a page sheet is drawn here instead: a card centered over the dimmed screen, sized from
 *   the window, so it fits upright and sideways. Phones keep iOS's own sheet.
 */
export function Modal(props: ModalProps) {
  const sheet = props.presentationStyle === 'pageSheet' || props.presentationStyle === 'formSheet';
  if (Platform.OS === 'ios' && Platform.isPad && sheet) return <PadSheet {...props} />;
  return <RNModal supportedOrientations={ALL_ORIENTATIONS} {...props} />;
}

/** A page sheet on an iPad: a centered card, its size a share of the window. */
function PadSheet({ children, presentationStyle: _presentationStyle, ...props }: ModalProps) {
  const { width, height } = useWindowDimensions();
  // About the size of iOS's own sheet, upright or sideways.
  const cardWidth = width * 0.8;
  const cardHeight = height * 0.9;
  return (
    <RNModal supportedOrientations={ALL_ORIENTATIONS} {...props} transparent>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: cardWidth, height: cardHeight, borderRadius: 16, overflow: 'hidden' }}>{children}</View>
      </View>
    </RNModal>
  );
}
