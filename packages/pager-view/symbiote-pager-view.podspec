require "json"

require 'fileutils'
package = JSON.parse(File.read(File.join(__dir__, 'package.json')))
native_package = `node --print "require.resolve('react-native-pager-view/package.json', { paths: [process.argv[1]] })" "#{__dir__}"`.strip
native_root = File.dirname(native_package)
vendored = File.join(__dir__, '.rn-pager-view')
FileUtils.rm_rf(vendored)
FileUtils.mkdir_p(vendored)
FileUtils.cp_r(File.join(native_root, 'ios'), vendored)

Pod::Spec.new do |s|
  s.name = 'symbiote-pager-view'
  s.version      = package["version"]
  s.summary      = package["description"]
  s.homepage     = package["homepage"]
  s.license      = package["license"]
  s.authors      = package["author"]

  s.platforms    = { :ios => min_ios_version_supported, :visionos => "1.0" }
  s.source       = { :git => "https://github.com/callstack/react-native-pager-view.git", :tag => "#{s.version}" }

  s.source_files = ".rn-pager-view/ios/**/*.{h,m,mm,swift}"
  s.exclude_files = ".rn-pager-view/ios/Package.swift"

  s.dependency "SwiftUIIntrospect", '~> 1.0'

  install_modules_dependencies(s)
end
