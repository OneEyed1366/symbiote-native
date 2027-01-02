type Byte = number;
type ByteArray = Byte[];
function _utf8ArrayToStr(data: ByteArray): string | null {
  const extraByteMap = [1, 1, 1, 1, 2, 2, 3, 0];
  var count = data.length;
  var str = '';
  for (var index = 0; index < count;) {
    var ch = data[index++];
    if (ch & 0x80) {
      var extra = extraByteMap[ch >> 3 & 0x07];
      if (!(ch & 0x40) || !extra || index + extra > count) {
        return null;
      }
      ch = ch & 0x3f >> extra;
      for (; extra > 0; extra -= 1) {
        var chx = data[index++];
        if ((chx & 0xc0) !== 0x80) {
          return null;
        }
        ch = ch << 6 | chx & 0x3f;
      }
      if (ch > 0x10ffff) {
        return null;
      }
    }
    str += String.fromCodePoint(ch);
  }
  return str;
}
function _toUTF8Array(str: string): ByteArray {
  var out = [],
    p = 0;
  for (var i = 0; i < str.length; i++) {
    var c = str.charCodeAt(i);
    if (c < 128) {
      out[p++] = c;
    } else if (c < 2048) {
      out[p++] = c >> 6 | 192;
      out[p++] = c & 63 | 128;
    } else if ((c & 0xfc00) === 0xd800 && i + 1 < str.length && (str.charCodeAt(i + 1) & 0xfc00) === 0xdc00) {
      c = 0x10000 + ((c & 0x03ff) << 10) + (str.charCodeAt(++i) & 0x03ff);
      out[p++] = c >> 18 | 240;
      out[p++] = c >> 12 & 63 | 128;
      out[p++] = c >> 6 & 63 | 128;
      out[p++] = c & 63 | 128;
    } else {
      out[p++] = c >> 12 | 224;
      out[p++] = c >> 6 & 63 | 128;
      out[p++] = c & 63 | 128;
    }
  }
  return out;
}
function stringToBytes(string: string): ByteArray {
  return _toUTF8Array(string);
}
function bytesToString(bytes: string | ByteArray): string | null {
  if (typeof bytes === 'string') {
    return bytes;
  }
  return _utf8ArrayToStr(bytes);
}
function bytesToHexString(bytes: ByteArray): string {
  var dec,
    hexstring,
    bytesAsHexString = '';
  for (var i = 0; i < bytes.length; i++) {
    if (bytes[i] >= 0) {
      dec = bytes[i];
    } else {
      dec = 256 + bytes[i];
    }
    hexstring = dec.toString(16);
    if (hexstring.length === 1) {
      hexstring = '0' + hexstring;
    }
    bytesAsHexString += hexstring;
  }
  return bytesAsHexString;
}
function toHex(i: number): string {
  var hex;
  if (i < 0) {
    i += 256;
  }
  hex = i.toString(16);
  if (hex.length === 1) {
    hex = '0' + hex;
  }
  return hex;
}
function toPrintable(i: number): string {
  if (i >= 0x20 && i <= 0x7f) {
    return String.fromCharCode(i);
  } else {
    return '.';
  }
}
module.exports = {
  stringToBytes: stringToBytes,
  bytesToString: bytesToString,
  bytesToHexString: bytesToHexString,
  toHex: toHex,
  toPrintable: toPrintable
};
export {};
