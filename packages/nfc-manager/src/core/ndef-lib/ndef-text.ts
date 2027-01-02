var util = require('./util');
type Byte = number;
type ByteArray = Byte[];
function decode(data: ByteArray): string | null {
  var languageCodeLength = data[0] & 0x3f;
  return util.bytesToString(data.slice(languageCodeLength + 1));
}
function encode(text: string, lang?: string, encoding?: unknown): ByteArray {
  if (!lang) {
    lang = 'en';
  }
  var encoded = util.stringToBytes(lang + text);
  encoded.unshift(lang.length);
  return encoded;
}
module.exports = {
  encodePayload: encode,
  decodePayload: decode
};
export {};
