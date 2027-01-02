const fs = require('fs');
const path = require('path');
const packageName = '@symbiote-native/picker';
let root = process.cwd();
while (!fs.existsSync(path.join(root, 'node_modules', ...packageName.split('/')))) {
  const parent = path.dirname(root);
  if (parent === root) { root = null; break; }
  root = parent;
}
const proxyRoot = root ? path.join(root, 'node_modules', ...packageName.split('/')) : __dirname;
const nativeRoot = path.dirname(require.resolve('@react-native-picker/picker/package.json', { paths: [__dirname] }));
module.exports = { dependency: { platforms: { android: {
  sourceDir: path.relative(proxyRoot, path.join(nativeRoot, 'android')),
  libraryName: 'rnpicker',
  componentDescriptors: ['RNCAndroidDialogPickerComponentDescriptor', 'RNCAndroidDropdownPickerComponentDescriptor'],
  cmakeListsPath: 'src/main/jni/CMakeLists.txt',
}, ios: {} } } };
