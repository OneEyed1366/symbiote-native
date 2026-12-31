const fs = require('fs');
const path = require('path');
const packageName = '@symbiote-native/vector-icons';
let root = process.cwd();
while (!fs.existsSync(path.join(root, 'node_modules', ...packageName.split('/')))) {
  const parent = path.dirname(root);
  if (parent === root) { root = __dirname; break; }
  root = parent;
}
if (root !== __dirname) root = path.join(root, 'node_modules', ...packageName.split('/'));
const nativeRoot = path.dirname(require.resolve('@react-native-vector-icons/get-image/package.json', { paths: [__dirname] }));
module.exports = { dependency: { platforms: { android: { sourceDir: path.relative(root, path.join(nativeRoot, 'android')), cmakeListsPath: 'build/generated/source/codegen/jni/CMakeLists.txt', }, ios: {} } } };
