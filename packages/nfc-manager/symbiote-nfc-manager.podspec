require 'json'
require 'fileutils'

package = JSON.parse(File.read(File.join(__dir__, 'package.json')))
fabric_enabled = ENV['RCT_NEW_ARCH_ENABLED'] == '1'

native_package_json = `node --print "require.resolve('react-native-nfc-manager/package.json', { paths: [process.argv[1]] })" "#{File.realpath(__dir__)}"`.strip
native_root = File.dirname(native_package_json)

vendored_dir = File.join(__dir__, '.rn-nfc-manager')

FileUtils.rm_rf(vendored_dir)
FileUtils.mkdir_p(vendored_dir)
FileUtils.cp_r(File.join(native_root, 'ios'), File.join(vendored_dir, 'ios'))

Pod::Spec.new do |s|
  s.name         = 'symbiote-nfc-manager'
  s.version      = package['version']
  s.summary      = 'SymbioteNative wrapper for react-native-nfc-manager.'
  s.license      = package['license'] || 'MIT'
  s.authors      = package['author'] || 'symbiote'
  s.homepage     = package['homepage'] || 'https://github.com/OneEyed1366/symbiote-native'
  s.platforms    = { :ios => '15.1' }
  s.source       = { :git => 'https://github.com/OneEyed1366/symbiote-native.git', :tag => "v#{s.version}" }

  s.requires_arc  = true
  s.source_files  = '.rn-nfc-manager/ios/**/*.{h,m,mm,swift}'
  s.swift_version = '5.7'
  s.xcconfig      = {
    'OTHER_LDFLAGS' => '-weak_framework CoreNFC',
  }

  if fabric_enabled
    install_modules_dependencies(s)
  else
    s.dependency 'React-Core'
  end
end
