require 'json'
require 'fileutils'
package = JSON.parse(File.read(File.join(__dir__, 'package.json')))
native_package = `node --print "require.resolve('react-native-webview/package.json', { paths: [process.argv[1]] })" "#{__dir__}"`.strip
raise 'Unable to resolve react-native-webview' if native_package.empty?
native_root = File.dirname(native_package)
# CocoaPods cannot glob through pnpm symlinks, so copy sources into the pod root.
vendored_dir = File.join(__dir__, '.rn-webview')
FileUtils.rm_rf(vendored_dir)
FileUtils.mkdir_p(vendored_dir)
FileUtils.cp_r(File.join(native_root, 'apple'), File.join(vendored_dir, 'apple'))
Pod::Spec.new do |s|
  s.name = 'symbiote-webview'
  s.version = package['version']
  s.summary = package['description']
  s.license = package['license'] || 'MIT'
  s.authors = package['author'] || 'symbiote'
  s.homepage = package['homepage'] || 'https://github.com/symbiote/symbiote'
  s.source = { git: 'https://github.com/symbiote/symbiote.git', tag: "v#{s.version}" }
  s.platforms = { ios: '11.0', osx: '10.13', visionos: '1.0' }
  s.source_files = '.rn-webview/apple/**/*.{h,m,mm,swift}'
  if defined?(install_modules_dependencies)
    install_modules_dependencies(s)
  else
    s.dependency 'React-Core'
  end
end
