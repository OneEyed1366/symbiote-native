import { Platform } from '@symbiote-native/engine';
import * as Ndef from './ndef-lib';
import { NfcEvents, NfcTech, NdefStatus } from './NfcManager';
import { NfcAdapter, NfcManagerAndroid } from './NfcManagerAndroid';
import {
  Nfc15693RequestFlagIOS,
  Nfc15693ResponseFlagIOS,
  NfcManagerIOS,
} from './NfcManagerIOS';
import * as NfcError from './NfcError';

const nfcManager =
  Platform.OS === 'ios' ? new NfcManagerIOS() : new NfcManagerAndroid();

const NfcErrorIOS = NfcError.NfcErrorIOS;

export default nfcManager;
export type { IGetTagOptions } from './NfcManager';
export {
  NfcTech,
  NfcEvents,
  NfcAdapter,
  Nfc15693RequestFlagIOS,
  Nfc15693ResponseFlagIOS,
  Ndef,
  NdefStatus,
  NfcError,
  NfcErrorIOS,
};
