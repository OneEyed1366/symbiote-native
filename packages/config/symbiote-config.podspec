require 'json'
require 'fileutils'

package = JSON.parse(File.read(File.join(__dir__, 'package.json')))
fabric_enabled = ENV['RCT_NEW_ARCH_ENABLED'] == '1'

native_package_json = `node --print "require.resolve('react-native-config/package.json', { paths: [process.argv[1]] })" "#{File.realpath(__dir__)}"`.strip
native_root = File.dirname(native_package_json)

vendored_dir = File.join(__dir__, '.rn-config')

FileUtils.rm_rf(vendored_dir)
FileUtils.mkdir_p(vendored_dir)
FileUtils.cp_r(File.join(native_root, 'ios'), File.join(vendored_dir, 'ios'))

Pod::Spec.new do |s|
  s.name         = 'symbiote-config'
  s.version      = package['version']
  s.summary      = 'SymbioteNative wrapper for react-native-config.'
  s.license      = package['license'] || 'MIT'
  s.authors      = package['author'] || 'symbiote'
  s.homepage     = package['homepage'] || 'https://github.com/OneEyed1366/symbiote-native'
  s.platforms    = { :ios => '12.0' }
  s.source       = { :git => 'https://github.com/OneEyed1366/symbiote-native.git', :tag => "v#{s.version}" }

  s.script_phase = {
    name: 'Config codegen',
    script: %(
set -ex
HOST_PATH="$SRCROOT/../.."
"${PODS_TARGET_SRCROOT}/.rn-config/ios/ReactNativeConfig/BuildDotenvConfig.rb" "$HOST_PATH" "${PODS_TARGET_SRCROOT}/.rn-config/ios/ReactNativeConfig"
),
    execution_position: :before_compile,
    always_out_of_date: '1',
    input_files: ['$PODS_TARGET_SRCROOT/.rn-config/ios/ReactNativeConfig/BuildDotenvConfig.rb'],
    output_files: ['$BUILD_DIR/GeneratedInfoPlistDotEnv.h', '$PODS_TARGET_SRCROOT/.rn-config/ios/ReactNativeConfig/GeneratedDotEnv.m']
  }

  s.requires_arc = true
  s.source_files = '.rn-config/ios/**/*.{h,m,mm}'

  if fabric_enabled
    install_modules_dependencies(s)
  else
    s.dependency 'React-Core'
  end
end
