const util = require('./util');
const protocols = require('./constants').RTD_URI_PROTOCOLS;
type Byte = number;
type ByteArray = Byte[];
function decode(data: ByteArray): string {
  var prefix = protocols[data[0]];
  if (!prefix) {
    prefix = '';
  }
  return prefix + util.bytesToString(data.slice(1));
}
function encode(uri: string): ByteArray {
  var prefix: string | undefined, protocolCode, encoded;
  protocols.slice(1).forEach(function (protocol) {
    if ((!prefix || prefix === 'urn:') && uri.indexOf(protocol) === 0) {
      prefix = protocol;
    }
  });
  if (!prefix) {
    prefix = '';
  }
  encoded = util.stringToBytes(uri.slice(prefix.length));
  protocolCode = protocols.indexOf(prefix);
  encoded.unshift(protocolCode);
  return encoded;
}
module.exports = {
  encodePayload: encode,
  decodePayload: decode
};
export {};
