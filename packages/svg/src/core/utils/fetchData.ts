import { Platform } from '@symbiote-native/engine';

const ANDROID_OS = 'android';
const DATA_UTF8_PREFIX = 'data:image/svg+xml;utf8';
const DATA_BASE64_PREFIX = 'data:image/svg+xml;base64';
const FILE_SCHEME = 'file://';

export async function fetchText(uri?: string): Promise<string | null> {
  if (!uri) {
    return null;
  }
  if (uri.startsWith(DATA_UTF8_PREFIX) && Platform.OS === ANDROID_OS) {
    return dataUriToXml(uri);
  }
  if (uri.startsWith(DATA_BASE64_PREFIX)) {
    return decodeBase64Image(uri);
  }
  return fetchUriData(uri);
}

const decodeBase64Image = (uri: string) => {
  const decoded = decodeURIComponent(uri);
  const splitContent = decoded.split(';')[1].split(',');
  const content = splitContent.slice(1).join(',');
  return atob(content);
};

function dataUriToXml(uri: string): string | null {
  try {
    return decodeURIComponent(uri).split(',').slice(1).join(',');
  } catch (error) {
    throw new Error(`Decoding ${uri} failed with error: ${error}`, {
      cause: error,
    });
  }
}

async function fetchUriData(uri: string) {
  const response = await fetch(uri);
  if (response.ok || (response.status === 0 && uri.startsWith(FILE_SCHEME))) {
    return await response.text();
  }
  throw new Error(`Fetching ${uri} failed with status ${response.status}`);
}
