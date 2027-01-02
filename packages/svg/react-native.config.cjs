const fs = require('fs');
const path = require('path');

function findDependencyRoot() {
  let current = process.cwd();
  while (true) {
    const candidate = path.join(current, 'node_modules/@symbiote-native/svg');
    if (fs.existsSync(candidate)) return candidate;
    const parent = path.dirname(current);
    if (parent === current) return __dirname;
    current = parent;
  }
}

const nativeRoot = path.dirname(require.resolve('react-native-svg/package.json', { paths: [__dirname, process.cwd()] }));
const upstream = require(path.join(nativeRoot, 'react-native.config.js'));
module.exports = {
  dependency: {
    platforms: {
      android: {
        ...upstream.dependency.platforms.android,
        sourceDir: path.relative(findDependencyRoot(), path.join(nativeRoot, 'android')),
        cmakeListsPath: 'src/main/jni/CMakeLists.txt',
      },
      ios: {},
    },
  },
};
