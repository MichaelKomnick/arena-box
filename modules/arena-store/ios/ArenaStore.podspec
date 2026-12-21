Pod::Spec.new do |s|
  s.name           = 'ArenaStore'
  s.version        = '1.0.0'
  s.summary        = 'ArenaBox App Store install record'
  s.description    = 'Reads the Apple-signed record of how ArenaBox was installed (StoreKit AppTransaction)'
  s.author         = 'ArenaBox'
  s.homepage       = 'https://github.com/MichaelKomnick/arena-box'
  s.license        = 'UNLICENSED'
  s.platforms      = { :ios => '15.1' }
  s.swift_version  = '5.4'
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks = 'StoreKit'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES', 'SWIFT_COMPILATION_MODE' => 'wholemodule' }
  s.source_files = '**/*.swift'
end
