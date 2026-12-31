require 'json'
require 'fileutils'

package = JSON.parse(File.read(File.join(__dir__, 'package.json')))
native_package = `node --print "require.resolve('react-native-svg/package.json', { paths: [process.argv[1]] })" "#{__dir__}"`.strip
raise 'react-native-svg is not installed' if native_package.empty?
native_root = File.dirname(native_package)
require File.join(native_root, 'scripts', 'rnsvg_utils')
svg_config = rnsvg_find_config()
fabric_enabled = ENV['RCT_NEW_ARCH_ENABLED'] == '1'
vendored_dir = File.join(__dir__, '.rn-svg')
FileUtils.rm_rf(vendored_dir)
FileUtils.mkdir_p(vendored_dir)
%w[apple common].each { |dir| FileUtils.cp_r(File.join(native_root, dir), File.join(vendored_dir, dir)) }

Pod::Spec.new do |s|
  s.name = 'symbiote-svg'
  s.version = package['version']
  s.summary = package['description']
  s.license = package['license']
  s.homepage = package['homepage']
  s.authors = package['author']
  s.source = { :git => 'https://github.com/OneEyed1366/symbiote-native.git', :tag => "v#{s.version}" }
  s.source_files = '.rn-svg/apple/**/*.{h,m,mm}'
  s.ios.exclude_files = '**/*.macos.{h,m,mm}'
  s.tvos.exclude_files = '**/*.macos.{h,m,mm}'
  s.visionos.exclude_files = '**/*.macos.{h,m,mm}' if s.respond_to?(:visionos)
  s.osx.exclude_files = '**/*.ios.{h,m,mm}'
  s.requires_arc = true
  s.platforms = { :osx => '14.0', :ios => '15.1', :tvos => '15.1', :visionos => '1.0' }
  s.osx.resource_bundles = { 'RNSVGFilters' => ['.rn-svg/apple/**/*.macosx.metallib'] }
  s.ios.resource_bundles = { 'RNSVGFilters' => ['.rn-svg/apple/**/*.iphoneos.metallib'] }
  s.tvos.resource_bundles = { 'RNSVGFilters' => ['.rn-svg/apple/**/*.appletvos.metallib'] }
  s.visionos.resource_bundles = { 'RNSVGFilters' => ['.rn-svg/apple/**/*.xros.metallib'] }
  s.xcconfig = { 'OTHER_CFLAGS' => "$(inherited) -DREACT_NATIVE_MINOR_VERSION=#{svg_config[:react_native_minor_version]}" }
  if fabric_enabled
    install_modules_dependencies(s)
    s.subspec 'common' do |ss|
      ss.source_files = '.rn-svg/common/cpp/**/*.{cpp,h}'
      ss.header_dir = 'rnsvg'
      ss.pod_target_xcconfig = { 'HEADER_SEARCH_PATHS' => '"$(PODS_TARGET_SRCROOT)/.rn-svg/common/cpp"' }
    end
  else
    s.exclude_files = '.rn-svg/apple/Utils/RNSVGFabricConversions.h'
    s.dependency 'React-Core'
  end
end
