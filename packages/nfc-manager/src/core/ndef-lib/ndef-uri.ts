import * as util from './util';
import constants from './constants';
const protocols = constants.RTD_URI_PROTOCOLS;
type Byte = number;
type ByteArray = Byte[];
function decode(data: ByteArray): string {
  let prefix = protocols[data[0]];
  if (!prefix) {
    prefix = '';
  }
  return prefix + util.bytesToString(data.slice(1));
}
function encode(uri: string): ByteArray {
  let prefix: string | undefined;
  protocols.slice(1).forEach((protocol: string) => {
    if ((!prefix || prefix === 'urn:') && uri.indexOf(protocol) === 0) {
      prefix = protocol;
    }
  });
  if (!prefix) {
    prefix = '';
  }
  const encoded = util.stringToBytes(uri.slice(prefix.length));
  const protocolCode = protocols.indexOf(prefix);
  encoded.unshift(protocolCode);
  return encoded;
}
export { encode as encodePayload, decode as decodePayload };
