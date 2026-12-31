require 'json'
require 'fileutils'
package = JSON.parse(File.read(File.join(__dir__, 'package.json')))
native_json = `node --print "require.resolve('@react-native-vector-icons/get-image/package.json', { paths: [process.argv[1]] })" "#{__dir__}"`.strip
raise 'Unable to resolve @react-native-vector-icons/get-image' if native_json.empty? || !$?.success?
native_root = File.dirname(native_json)
vendored_dir = File.join(__dir__, '.rn-vector-icons')
FileUtils.rm_rf(vendored_dir)
FileUtils.mkdir_p(vendored_dir)
['ios'].each { |dir| FileUtils.cp_r(File.join(native_root, dir), File.join(vendored_dir, dir)) }
Pod::Spec.new do |s|
  s.name = 'symbiote-vector-icons'
  s.version = package['version']
  s.summary = package['description']
  s.license = package['license']
  s.authors = package['author']
  s.homepage = package['homepage']
  s.platforms = { :ios => min_ios_version_supported, :tvos => '9.0', :visionos => '1.0' }
  s.source = { :git => 'https://github.com/OneEyed1366/symbiote-native.git', :tag => "v#{s.version}" }
  s.source_files = '.rn-vector-icons/ios/**/*.{h,m,mm}'
  s.dependency 'React-Core'
  install_modules_dependencies(s)
end
