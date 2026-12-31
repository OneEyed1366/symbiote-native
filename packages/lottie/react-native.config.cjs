const path = require('path');
const nativeRoot = path.dirname(require.resolve('lottie-react-native/package.json'));
module.exports = {
  dependency: {
    platforms: {
      android: {
        sourceDir: path.relative(__dirname, path.join(nativeRoot, 'android')),
        libraryName: 'lottiereactnative',
        componentDescriptors: ['LottieAnimationViewComponentDescriptor'],
      },
      ios: {},
      macos: null,
      windows: null,
    },
  },
};
