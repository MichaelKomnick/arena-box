// Autolinking settings.
//
// ARENABOX_SIM_NO_MLKIT=1 during `pod install` leaves Google ML Kit (the scanner's text
// recognition) out of the iOS build, because ML Kit has no Apple Silicon simulator code and
// blocks every simulator build on an Apple Silicon Mac. Off by default: without the variable,
// ML Kit is included as normal. Use scripts/simulator-mlkit.sh to turn it on and off; the
// script explains why and how. Never archive while it's on, or the app ships without the scanner.
const leaveOutMLKit = process.env.ARENABOX_SIM_NO_MLKIT === '1';

module.exports = leaveOutMLKit
  ? { dependencies: { '@react-native-ml-kit/text-recognition': { platforms: { ios: null } } } }
  : {};
