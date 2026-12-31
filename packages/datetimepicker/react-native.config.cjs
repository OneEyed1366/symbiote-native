const fs = require('fs');
const path = require('path');

const packageName = '@symbiote-native/datetimepicker';
let root = process.cwd();
while (!fs.existsSync(path.join(root, 'node_modules', ...packageName.split('/')))) {
  const parent = path.dirname(root);
  if (parent === root) {
    root = null;
    break;
  }
  root = parent;
}
const dependencyRoot = root ? path.join(root, 'node_modules', ...packageName.split('/')) : __dirname;
const nativeRoot = path.dirname(require.resolve('@react-native-community/datetimepicker/package.json'));

module.exports = {
  dependency: {
    platforms: {
      android: {
        sourceDir: path.relative(dependencyRoot, path.join(nativeRoot, 'android')),
        libraryName: 'RNDateTimePickerCGen',
        componentDescriptors: [],
      },
      ios: {},
    },
  },
};
