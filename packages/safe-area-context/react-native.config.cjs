const fs = require('fs');
const path = require('path');
const packageName = '@symbiote-native/safe-area-context';
let root = process.cwd();
while (!fs.existsSync(path.join(root, 'node_modules', ...packageName.split('/')))) {
  const parent = path.dirname(root);
  if (parent === root) { root = __dirname; break; }
  root = parent;
}
if (root !== __dirname) root = path.join(root, 'node_modules', ...packageName.split('/'));
const nativeRoot = path.dirname(require.resolve('react-native-safe-area-context/package.json', { paths: [__dirname] }));
module.exports = { dependency: { platforms: { android: { sourceDir: path.relative(root, path.join(nativeRoot, 'android')), libraryName: 'safeareacontext', componentDescriptors: ['RNCSafeAreaProviderComponentDescriptor', 'RNCSafeAreaViewComponentDescriptor'], cmakeListsPath: 'src/main/jni/CMakeLists.txt', }, ios: {} } } };
