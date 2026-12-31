import { requireImageAsset as _requireImageAsset } from '@symbiote-native/engine';
function parsePossibleSources(source: unknown):
  | {
      sourceURL?: string;
      sourceJson?: string;
      sourceName?: string;
      sourceDotLottieURI?: string;
    }
  | undefined {
  const uri = source !== null && typeof source === 'object' && 'uri' in source && typeof source.uri === 'string' ? source.uri : undefined;
  if (typeof source === 'string') {
    return {
      sourceName: source,
    };
  }
  if (source !== null && typeof source === 'object' && !uri) {
    return {
      sourceJson: JSON.stringify(source),
    };
  }
  if (typeof source === 'object' && uri) {
    if (uri.includes('.lottie')) {
      return {
        sourceDotLottieURI: uri,
      };
    }
    return {
      sourceURL: uri,
    };
  }
  if (typeof source === 'number') {
    return {
      sourceDotLottieURI: _requireImageAsset(source, 'uri').uri,
    };
  }
  return undefined;
}
export { parsePossibleSources };
