import {
  createNdefRecord,
  encodeNdefMessage,
  decodeNdefMessage,
  equalToRecordType
} from './ndef';
import constants from './constants';
import * as util from './util';
import * as textHelper from './ndef-text';
import * as uriHelper from './ndef-uri';
import * as wifiSimpleHelper from './ndef-wifi-simple';
import stringifier from './stringifier';
type Byte = number;
type ByteArray = Byte[];
type NdefRecord = {
  tnf: number;
  type: string | ByteArray;
  id: ByteArray;
  payload: ByteArray;
};
const PrimitiveRecord = {
  emptyRecord(): NdefRecord {
    return createNdefRecord(constants.TNF_EMPTY, [], [], []);
  },
  absoluteUriRecord(uri: string, payload: string | ByteArray = [], id: string | ByteArray = []): NdefRecord {
    return createNdefRecord(constants.TNF_ABSOLUTE_URI, uri, id, payload);
  },
  mimeMediaRecord(mimeType: string, payload: string | ByteArray, id: string | ByteArray = []): NdefRecord {
    return createNdefRecord(constants.TNF_MIME_MEDIA, mimeType, id, payload);
  },
  externalTypeRecord(externalType: string, payload: string | ByteArray, id: string | ByteArray = []): NdefRecord {
    return createNdefRecord(constants.TNF_EXTERNAL_TYPE, externalType, id, payload);
  }
};
const WellKnownRecord = {
  textRecord(text: string, languageCode?: string, id: string | ByteArray = []): NdefRecord {
    return createNdefRecord(constants.TNF_WELL_KNOWN, constants.RTD_TEXT, id, textHelper.encodePayload(text, languageCode));
  },
  uriRecord(uri: string, id: string | ByteArray = []): NdefRecord {
    return createNdefRecord(constants.TNF_WELL_KNOWN, constants.RTD_URI, id, uriHelper.encodePayload(uri));
  },
  smartPoster(ndefRecords: NdefRecord[] | ByteArray, id: string | ByteArray = []): NdefRecord {
    let payload: ByteArray = [];
    if (ndefRecords) {
      if (ndefRecords[0] instanceof Object && Object.hasOwn(ndefRecords[0], 'tnf')) {
        payload = encodeNdefMessage(ndefRecords as NdefRecord[]);
      } else {
        payload = ndefRecords as ByteArray;
      }
    } else {
      console.log('WARNING: Expecting an array of NDEF records');
    }
    return createNdefRecord(constants.TNF_WELL_KNOWN, constants.RTD_SMART_POSTER, id, payload);
  }
};
const ExtraTypeRecord = {
  androidApplicationRecord(packageName: string, id: string | ByteArray = []): NdefRecord {
    return PrimitiveRecord.externalTypeRecord('android.com:pkg', packageName, id);
  },
  wifiSimpleRecord: function (credentials: {
    ssid: string;
    networkKey: string;
    authType?: ByteArray;
  }, id: string | ByteArray = []): NdefRecord {
    const payload = wifiSimpleHelper.encodePayload(credentials);
    return PrimitiveRecord.mimeMediaRecord(constants.MIME_WFA_WSC, payload, id);
  }
};
const NDEF = {
  ...constants,
  ...PrimitiveRecord,
  ...WellKnownRecord,
  ...ExtraTypeRecord,
  record: createNdefRecord,
  encodeMessage: encodeNdefMessage,
  decodeMessage: decodeNdefMessage,
  isType: equalToRecordType,
  text: textHelper,
  uri: uriHelper,
  wifiSimple: wifiSimpleHelper,
  util,
  stringify: stringifier.stringify
};
export default NDEF;
export const { emptyRecord, absoluteUriRecord, mimeMediaRecord, externalTypeRecord, textRecord, uriRecord, smartPoster, androidApplicationRecord, wifiSimpleRecord, record, encodeMessage, decodeMessage, isType, text, uri, wifiSimple, stringify } = NDEF;
export { util, constants };
