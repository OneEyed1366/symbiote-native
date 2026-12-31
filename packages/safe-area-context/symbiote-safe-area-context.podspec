require 'json'
require 'fileutils'
package = JSON.parse(File.read(File.join(__dir__, 'package.json')))
native_json = `node --print "require.resolve('react-native-safe-area-context/package.json', { paths: [process.argv[1]] })" "#{__dir__}"`.strip
raise 'Unable to resolve react-native-safe-area-context' if native_json.empty? || !$?.success?
native_root = File.dirname(native_json)
vendored_dir = File.join(__dir__, '.rn-safe-area-context')
FileUtils.rm_rf(vendored_dir)
FileUtils.mkdir_p(vendored_dir)
['ios', 'common'].each { |dir| FileUtils.cp_r(File.join(native_root, dir), File.join(vendored_dir, dir)) }
Pod::Spec.new do |s|
  s.name = 'symbiote-safe-area-context'
  s.version = package['version']
  s.summary = package['description']
  s.license = package['license']
  s.authors = package['author']
  s.homepage = package['homepage']
  s.platforms = { :ios => '12.4', :osx => '10.15', :tvos => '12.4', :visionos => '1.0' }
  s.source = { :git => 'https://github.com/OneEyed1366/symbiote-native.git', :tag => "v#{s.version}" }
  s.source_files = '.rn-safe-area-context/ios/**/*.{h,m,mm}'
  s.dependency 'React-Core'
  s.exclude_files = '.rn-safe-area-context/ios/Fabric'
  if ENV['RCT_NEW_ARCH_ENABLED'] == '1'
    install_modules_dependencies(s)
    s.subspec 'common' do |ss|
      ss.source_files = '.rn-safe-area-context/common/cpp/**/*.{cpp,h}'
      ss.header_dir = 'react/renderer/components/safeareacontext'
      ss.pod_target_xcconfig = { 'HEADER_SEARCH_PATHS' => "\"#{File.join(vendored_dir, 'common/cpp')}\"" }
    end
    s.subspec 'fabric' do |ss|
      ss.dependency 'symbiote-safe-area-context/common'
      ss.source_files = '.rn-safe-area-context/ios/Fabric/**/*.{h,m,mm}'
      ss.pod_target_xcconfig = { 'HEADER_SEARCH_PATHS' => "\"#{File.join(vendored_dir, 'common/cpp')}\"" }
    end
  end
end
