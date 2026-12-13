import React from 'react';
import { Modal as RNModal, ModalProps, Platform, useWindowDimensions, View } from 'react-native';

const ALL_ORIENTATIONS: ModalProps['supportedOrientations'] = ['portrait', 'portrait-upside-down', 'landscape', 'landscape-left', 'landscape-right'];

/**
 * React Native's Modal, allowed in every orientation and sized to the window. Use this instead of
 * the one from 'react-native'.
 *
 * Fixes three things React Native (0.76) gets wrong on an iPad:
 * - A Modal supports only portrait unless told otherwise, so on an iPad held sideways it was laid
 *   out as if the iPad were upright.
 * - A Modal's content starts at the screen size React Native saved the first time it asked (its
 *   own code calls this out as a FIXME), which goes stale once the iPad is turned, and the later
 *   correction doesn't take. Opened upright and turned sideways, only part of the screen dimmed
 *   and the sheet sat off to one side. So content that fills the window is sized here, from the
 *   window's current size.
 * - iOS shows a page sheet as a card narrower than the screen, but its content was laid out at
 *   the full screen's width, cutting off the right side. On an iPad a page sheet is drawn here
 *   instead: a card centered over the dimmed screen, sized from the window.
 * Phones (portrait only) keep iOS's own sheets, which size correctly there.
 */
export function Modal(props: ModalProps) {
  const sheet = props.presentationStyle === 'pageSheet' || props.presentationStyle === 'formSheet';
  const pad = Platform.OS === 'ios' && Platform.isPad;
  if (pad && sheet) return <PadSheet {...props} />;
  if (sheet) return <RNModal supportedOrientations={ALL_ORIENTATIONS} {...props} />;
  const { children, ...rest } = props;
  return (
    <RNModal supportedOrientations={ALL_ORIENTATIONS} {...rest}>
      <FullWindow>{children}</FullWindow>
    </RNModal>
  );
}

/** Exactly the window's current size, from its top left corner. */
function FullWindow({ children }: { children?: React.ReactNode }) {
  const { width, height } = useWindowDimensions();
  return <View style={{ position: 'absolute', left: 0, top: 0, width, height }}>{children}</View>;
}

/** A page sheet on an iPad: a centered card, its size a share of the window. */
function PadSheet({ children, presentationStyle: _presentationStyle, ...props }: ModalProps) {
  const { width, height } = useWindowDimensions();
  return (
    <RNModal supportedOrientations={ALL_ORIENTATIONS} {...props} transparent>
      <FullWindow>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center' }}>
          {/* About the size of iOS's own sheet, upright or sideways. */}
          <View style={{ width: width * 0.8, height: height * 0.9, borderRadius: 16, overflow: 'hidden' }}>{children}</View>
        </View>
      </FullWindow>
    </RNModal>
  );
}
