require 'json'
require 'fileutils'

package = JSON.parse(File.read(File.join(__dir__, 'package.json')))

native_package_json = `node --print "require.resolve('react-native-image-crop-picker/package.json', { paths: [process.argv[1]] })" "#{File.realpath(__dir__)}"`.strip
native_root = File.dirname(native_package_json)

vendored_dir = File.join(__dir__, '.rn-image-crop-picker')

FileUtils.rm_rf(vendored_dir)
FileUtils.mkdir_p(vendored_dir)
FileUtils.cp_r(File.join(native_root, 'ios'), File.join(vendored_dir, 'ios'))

Pod::Spec.new do |s|
  s.name             = 'symbiote-image-crop-picker'
  s.version          = package['version']
  s.summary          = 'SymbioteNative wrapper for react-native-image-crop-picker.'
  s.requires_arc     = true
  s.license          = 'MIT'
  s.homepage         = package['homepage'] || 'https://github.com/OneEyed1366/symbiote-native'
  s.authors          = package['author'] || 'symbiote'
  s.source           = { :git => 'https://github.com/OneEyed1366/symbiote-native.git', :tag => "v#{s.version}" }
  s.source_files     = '.rn-image-crop-picker/ios/src/*.{h,m,mm}'
  s.platform         = :ios, '12.0'
  s.dependency 'React-Core'
  s.dependency 'React-RCTImage'
  s.dependency 'TOCropViewController', '~> 2.8.0'
  s.resource_bundles = {
    'RNImageCropPickerPrivacyInfo' => ['.rn-image-crop-picker/ios/PrivacyInfo.xcprivacy'],
  }

  s.subspec 'QBImagePickerController' do |qb|
    qb.name             = 'QBImagePickerController'
    qb.source_files     = '.rn-image-crop-picker/ios/QBImagePicker/QBImagePicker/*.{h,m}'
    qb.exclude_files    = '.rn-image-crop-picker/ios/QBImagePicker/QBImagePicker/QBImagePicker.h'
    qb.resource_bundles = { 'QBImagePicker' => '.rn-image-crop-picker/ios/QBImagePicker/QBImagePicker/*.{lproj,storyboard}' }
    qb.requires_arc     = true
    qb.frameworks       = 'Photos', 'PhotosUI'
  end

  if respond_to?(:install_modules_dependencies, true)
    install_modules_dependencies(s)
  end
end
