import { Platform } from "@symbiote-native/react";
const Ndef = require('../ndef-lib');
import { NfcEvents, NfcTech, NdefStatus } from './NfcManager';
import { NfcAdapter, NfcManagerAndroid } from './NfcManagerAndroid';
import { Nfc15693RequestFlagIOS, Nfc15693ResponseFlagIOS, NfcManagerIOS } from './NfcManagerIOS';
import * as NfcError from './NfcError';
const nfcManager = (() => {
  if (Platform.OS === 'ios') {
    return new NfcManagerIOS();
  } else {
    return new NfcManagerAndroid();
  }
})();
const NfcErrorIOS = NfcError.NfcErrorIOS;
export default nfcManager;
export type { GetTagOptions } from './NfcManager';
export { NfcTech, NfcEvents, NfcAdapter, Nfc15693RequestFlagIOS, Nfc15693ResponseFlagIOS, Ndef, NdefStatus, NfcError, NfcErrorIOS };
