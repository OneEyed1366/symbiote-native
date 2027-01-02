require 'json'
require 'fileutils'

package = JSON.parse(File.read(File.join(__dir__, 'package.json')))

native_package_json = `node --print "require.resolve('react-native-restart/package.json', { paths: [process.argv[1]] })" "#{File.realpath(__dir__)}"`.strip
native_root = File.dirname(native_package_json)

vendored_dir = File.join(__dir__, '.rn-restart')

FileUtils.rm_rf(vendored_dir)
FileUtils.mkdir_p(vendored_dir)
FileUtils.cp_r(File.join(native_root, 'ios'), File.join(vendored_dir, 'ios'))

Pod::Spec.new do |s|
  s.name         = 'symbiote-restart'
  s.version      = package['version']
  s.summary      = 'SymbioteNative wrapper for the react-native-restart native module.'
  s.license      = package['license'] || 'MIT'
  s.authors      = package['author'] || 'symbiote'
  s.homepage     = package['homepage'] || 'https://github.com/OneEyed1366/symbiote-native'
  s.platforms    = { :ios => '15.1', :tvos => '15.1' }
  s.source       = { :git => 'https://github.com/OneEyed1366/symbiote-native.git', :tag => "v#{s.version}" }

  s.source_files = '.rn-restart/ios/**/*.{h,m,mm}'

  if respond_to?(:install_modules_dependencies, true)
    install_modules_dependencies(s)
  else
    s.dependency 'React-Core'
  end
end
