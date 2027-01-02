require 'json'
require 'fileutils'
package = JSON.parse(File.read(File.join(__dir__, 'package.json')))
native_package = `node --print "require.resolve('@react-native-picker/picker/package.json', { paths: [process.argv[1]] })" "#{__dir__}"`.strip
raise 'Unable to resolve @react-native-picker/picker' if native_package.empty?
native_root = File.dirname(native_package)
# CocoaPods cannot glob through pnpm symlinks, so copy sources into the pod root.
vendored_dir = File.join(__dir__, '.rn-picker')
FileUtils.rm_rf(vendored_dir)
FileUtils.mkdir_p(vendored_dir)
FileUtils.cp_r(File.join(native_root, 'ios'), File.join(vendored_dir, 'ios'))
Pod::Spec.new do |s|
  s.name = 'symbiote-picker'
  s.version = package['version']
  s.summary = package['description']
  s.license = package['license'] || 'MIT'
  s.authors = package['author'] || 'symbiote'
  s.homepage = package['homepage'] || 'https://github.com/symbiote/symbiote'
  s.source = { git: 'https://github.com/symbiote/symbiote.git', tag: "v#{s.version}" }
  s.platforms = { ios: '11.0', tvos: '11.0' }
  s.source_files = '.rn-picker/ios/**/*.{h,m,mm,cpp}'
  s.requires_arc = true
  if defined?(install_modules_dependencies)
    install_modules_dependencies(s)
  end
  s.dependency 'React-Core'
end
