type PackagerAsset = {
  name: string;
  httpServerLocation: string;
  hash: string;
  type: string;
};
type GetAssetByID = (assetId: number) => PackagerAsset | undefined;
const resolveGetAssetByID = (): GetAssetByID | undefined => {
  try {
    const { AssetRegistry } = require('react-native') as {
      AssetRegistry?: {
        getAssetByID: GetAssetByID;
      };
    };
    if (AssetRegistry) {
      return AssetRegistry.getAssetByID;
    }
  } catch {}
  try {
    return require('@react-native/assets-registry/registry').getAssetByID;
  } catch {}
  return undefined;
};
const getAssetByIDImpl = resolveGetAssetByID();
export const getAssetByID: GetAssetByID = assetId => {
  if (!getAssetByIDImpl) {
    throw new Error(
      'No asset registry found. Upgrade to react-native 0.87 or newer, or install `@react-native/assets-registry`.',
    );
  }
  return getAssetByIDImpl(assetId);
};
