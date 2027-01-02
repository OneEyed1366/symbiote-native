const {
  decodeNdefMessage
} = require('./ndef');
const textHelper = require('./ndef-text');
const uriHelper = require('./ndef-uri');
const constants = require('./constants');
type Byte = number;
type ByteArray = Byte[];
type NdefRecord = {
  tnf: number;
  type: string | ByteArray;
  payload: ByteArray;
  id?: ByteArray;
};
let stringifier = {
  stringify: function (data: NdefRecord | NdefRecord[] | ByteArray, separator?: string): string {
    if (Array.isArray(data)) {
      const records: NdefRecord[] = typeof data[0] === 'number' ? decodeNdefMessage(data as ByteArray) : data as NdefRecord[];
      if (typeof data[0] === 'number') {
        data = records;
      }
      return stringifier.printRecords(records, separator);
    } else {
      return stringifier.printRecord(data, separator);
    }
  },
  printRecords: function (message: NdefRecord[], separator?: string) {
    if (!separator) {
      separator = '\n';
    }
    let result = '';
    message.forEach(function (record) {
      result += stringifier.printRecord(record, separator);
      result += separator;
    });
    return result.slice(0, -1 * separator.length);
  },
  printRecord: function (record: NdefRecord, separator?: string): string {
    let result = '';
    if (!separator) {
      separator = '\n';
    }
    switch (record.tnf) {
      case constants.TNF_EMPTY:
        result += 'Empty Record';
        result += separator;
        break;
      case constants.TNF_WELL_KNOWN:
        result += stringifier.printWellKnown(record, separator);
        break;
      case constants.TNF_MIME_MEDIA:
        result += 'MIME Media';
        result += separator;
        result += s(record.type);
        result += separator;
        result += s(record.payload);
        break;
      case constants.TNF_ABSOLUTE_URI:
        result += 'Absolute URI';
        result += separator;
        result += s(record.type);
        result += separator;
        result += s(record.payload);
        break;
      case constants.TNF_EXTERNAL_TYPE:
        result += 'External';
        result += separator;
        result += s(record.type);
        result += separator;
        result += s(record.payload);
        break;
      default:
        result += s("Can't process TNF " + record.tnf);
    }
    result += separator;
    return result;
  },
  printWellKnown: function (record: NdefRecord, separator?: string): string {
    let result = '';
    if (record.tnf !== constants.TNF_WELL_KNOWN) {
      return 'ERROR expecting TNF Well Known';
    }
    switch (record.type) {
      case constants.RTD_TEXT:
        result += 'Text Record';
        result += separator;
        result += textHelper.decodePayload(record.payload);
        break;
      case constants.RTD_URI:
        result += 'URI Record';
        result += separator;
        result += uriHelper.decodePayload(record.payload);
        break;
      case constants.RTD_SMART_POSTER:
        result += 'Smart Poster';
        result += separator;
        result += stringifier.printRecords(decodeNdefMessage(record.payload));
        break;
      default:
        result += record.type + ' Record';
        result += separator;
        result += s(record.payload);
    }
    return result;
  },
  tnfToString: function (tnf: number): string | number {
    let value: string | number = tnf;
    switch (tnf) {
      case constants.TNF_EMPTY:
        value = 'Empty';
        break;
      case constants.TNF_WELL_KNOWN:
        value = 'Well Known';
        break;
      case constants.TNF_MIME_MEDIA:
        value = 'Mime Media';
        break;
      case constants.TNF_ABSOLUTE_URI:
        value = 'Absolute URI';
        break;
      case constants.TNF_EXTERNAL_TYPE:
        value = 'External';
        break;
      case constants.TNF_UNKNOWN:
        value = 'Unknown';
        break;
      case constants.TNF_UNCHANGED:
        value = 'Unchanged';
        break;
      case constants.TNF_RESERVED:
        value = 'Reserved';
        break;
    }
    return value;
  }
};
function s(bytes: string | ByteArray): string {
  if (typeof bytes === 'string') {
    return bytes;
  }
  return bytes.reduce(function (acc, byte) {
    return acc + String.fromCharCode(byte);
  }, '');
}
module.exports = stringifier;
export {};
