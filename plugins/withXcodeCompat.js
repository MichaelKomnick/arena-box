// Raises every CocoaPods target (including resource bundles) to at least the
// app's deployment target. Newer Xcode versions refuse to build pod targets
// that still declare iOS 9-13 (e.g. GoogleToolboxForMac, ML Kit resources).
const { withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const MARKER = '# arenabox: xcode compat';

module.exports = function withXcodeCompat(config, { minTarget = '15.5' } = {}) {
  return withDangerousMod(config, [
    'ios',
    (cfg) => {
      const podfile = path.join(cfg.modRequest.platformProjectRoot, 'Podfile');
      let src = fs.readFileSync(podfile, 'utf8');
      if (!src.includes(MARKER)) {
        const snippet = `
    ${MARKER}
    installer.pods_project.targets.each do |t|
      t.build_configurations.each do |c|
        cur = c.build_settings['IPHONEOS_DEPLOYMENT_TARGET']
        if cur.nil? || Gem::Version.new(cur) < Gem::Version.new('${minTarget}')
          c.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '${minTarget}'
        end
        # fmt 11.0.2 (bundled with RN 0.76) fails under newer Apple clang with
        # "call to consteval function ... is not a constant expression".
        # Compiling it as C++17 disables its consteval path.
        if t.name == 'fmt'
          c.build_settings['CLANG_CXX_LANGUAGE_STANDARD'] = 'c++17'
        end
      end
    end
`;
        // Append at the END of post_install: react_native_post_install forces
        // C++20 on every pod, so these overrides must run after it.
        const start = src.indexOf('post_install do |installer|');
        const close = start >= 0 ? src.indexOf('\n  end\n', start) : -1;
        if (close < 0) throw new Error('withXcodeCompat: could not find post_install block in Podfile');
        src = src.slice(0, close) + '\n' + snippet + src.slice(close);
        fs.writeFileSync(podfile, src);
      }
      return cfg;
    },
  ]);
};
