const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');
const {
  withSymbioteAngularMetroConfig,
} = require('@symbiote-native/angular/metro-config');
const { bundleModeMetroConfig } = require('react-native-worklets/bundleMode');

const projectRoot = __dirname;

const defaultConfig = getDefaultConfig(projectRoot);
const angularResolver = withSymbioteAngularMetroConfig(
  defaultConfig,
  projectRoot,
).resolver;

/**
 * Angular needs ngc before Metro, then the Babel linker in babel.config.js finishes the job
 * @symbiote-native/angular and slider build themselves in `prepare`, `exports` points at that
 * @symbiote-native/* resolve from this app's own node_modules, outside the pnpm workspace
 *
 * @type {import('@react-native/metro-config').MetroConfig}
 */
const config = {
  // `ngc` leaves CSS imports for Metro
  transformer: {
    babelTransformerPath:
      require.resolve('@symbiote-native/angular/metro-css-parser'),
  },
  resolver: {
    ...angularResolver,
    // Bundle Mode maps worklets files and the RN shim first, anything else goes to the Angular one
    resolveRequest: (context, moduleName, platform) =>
      bundleModeMetroConfig.resolver.resolveRequest(
        {
          ...context,
          resolveRequest: (_bundleContext, name, target) =>
            angularResolver.resolveRequest(context, name, target),
        },
        moduleName,
        platform,
      ),
  },
};

module.exports = mergeConfig(defaultConfig, bundleModeMetroConfig, config);
