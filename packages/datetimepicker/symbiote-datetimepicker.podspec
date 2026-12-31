require 'json'
require 'fileutils'

package = JSON.parse(File.read(File.join(__dir__, 'package.json')))
native_package = `node --print "require.resolve('@react-native-community/datetimepicker/package.json', { paths: [process.argv[1]] })" "#{__dir__}"`.strip
raise 'Could not resolve @react-native-community/datetimepicker' if native_package.empty?

# CocoaPods does not traverse pnpm symlinks when collecting pod sources.
vendored_dir = File.join(__dir__, '.rn-datetimepicker')
FileUtils.rm_rf(vendored_dir)
FileUtils.mkdir_p(vendored_dir)
FileUtils.cp_r(File.join(File.dirname(native_package), 'ios'), File.join(vendored_dir, 'ios'))

Pod::Spec.new do |s|
  s.name = 'symbiote-datetimepicker'
  s.version = package['version']
  s.summary = package['description']
  s.description = package['description']
  s.license = package['license']
  s.author = package['author']
  s.homepage = package['homepage']
  s.platforms = { :ios => '11.0', :visionos => '1.0' }
  s.source = { :git => 'https://github.com/symbiote/symbiote.git', :tag => "v#{s.version}" }
  s.source_files = '.rn-datetimepicker/ios/**/*.{h,m,mm,cpp}'
  s.requires_arc = true
  if ENV['RCT_NEW_ARCH_ENABLED'] == '1'
    install_modules_dependencies(s)
  else
    s.exclude_files = '.rn-datetimepicker/ios/fabric/**/*'
    s.dependency 'React-Core'
  end
end
