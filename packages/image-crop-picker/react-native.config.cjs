const path = require('path');

const nativeRoot = path.dirname(
  require.resolve('react-native-image-crop-picker/package.json'),
);

module.exports = {
  dependency: {
    platforms: {
      android: {
        sourceDir: path.relative(__dirname, path.join(nativeRoot, 'android')),
      },
      ios: {},
    },
  },
};
