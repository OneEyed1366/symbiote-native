import * as util from './util';
type Byte = number;
type ByteArray = Byte[];
function decode(data: ByteArray): string | null {
  const languageCodeLength = data[0] & 0x3f;
  return util.bytesToString(data.slice(languageCodeLength + 1));
}
function encode(text: string, lang?: string, _encoding?: unknown): ByteArray {
  if (!lang) {
    lang = 'en';
  }
  const encoded = util.stringToBytes(lang + text);
  encoded.unshift(lang.length);
  return encoded;
}
export { encode as encodePayload, decode as decodePayload };
