#!/bin/zsh
# Leave Google ML Kit out of the iOS build so ArenaBox builds for the iOS Simulator.
#
# WHY
# The scanner reads card numbers with Google ML Kit text recognition. ML Kit's frameworks have
# simulator code only for Intel Macs; their arm64 code is for real devices. So CocoaPods sets
# EXCLUDED_ARCHS[sdk=iphonesimulator*] = arm64, and on an Apple Silicon Mac (whose simulators run
# only arm64) Xcode treats every simulator as incompatible. Leaving ML Kit out removes that
# exclusion. Everything works in the simulator except the Scan tab, which needs a real device.
#
# HOW
# react-native.config.js tells autolinking to skip ML Kit on iOS, but only when
# ARENABOX_SIM_NO_MLKIT=1 is set while `pod install` runs. This script runs `pod install` with
# or without it. It's off by default: a plain `pod install` always includes ML Kit.
#
# USAGE
#   scripts/simulator-mlkit.sh on      leave ML Kit out (for simulator builds and screenshots)
#   scripts/simulator-mlkit.sh off     put ML Kit back (before any device, TestFlight, or App Store build)
#   scripts/simulator-mlkit.sh status  say whether ML Kit is in the current pods
#
# Always turn it off when you're done. An archive built while it's on would ship without the
# scanner. `status` (or `grep -ci mlkit ios/Podfile.lock`, which should be above 0) checks.

set -euo pipefail
cd "${0:A:h}/.."
export LANG=en_US.UTF-8 PATH=/opt/homebrew/bin:$PATH

if [[ ! -d ios ]]; then
  echo "No ios folder. Run: npx expo prebuild --platform ios" >&2
  exit 1
fi

has_mlkit() { grep -qi mlkit ios/Podfile.lock 2>/dev/null; }

case "${1:-status}" in
  on)
    (cd ios && ARENABOX_SIM_NO_MLKIT=1 pod install >/dev/null)
    if has_mlkit; then echo "ML Kit is still in the pods. Something went wrong." >&2; exit 1; fi
    echo "ON: ML Kit is left out. Simulator builds work; the Scan tab won't."
    echo "Turn it off before any real build: scripts/simulator-mlkit.sh off"
    ;;
  off)
    (cd ios && env -u ARENABOX_SIM_NO_MLKIT pod install >/dev/null)
    if ! has_mlkit; then echo "ML Kit didn't come back. Check the pod install output." >&2; exit 1; fi
    echo "OFF: ML Kit is back. Device and App Store builds include the scanner."
    ;;
  status)
    if has_mlkit; then echo "OFF: ML Kit is included (normal)."; else echo "ON: ML Kit is left out. Turn it off before any real build."; fi
    ;;
  *)
    echo "Usage: scripts/simulator-mlkit.sh on|off|status" >&2
    exit 2
    ;;
esac
