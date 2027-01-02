import { callNative } from './NativeNfcManager';
import { NfcManagerBase } from './NfcManager';
import { MifareClassicHandlerAndroid } from './NfcTech/MifareClassicHandlerAndroid';
import { MifareUltralightHandlerAndroid } from './NfcTech/MifareUltralightHandlerAndroid';
import { NdefFormatableHandlerAndroid } from './NfcTech/NdefFormatableHandlerAndroid';
import { handleNativeException, buildNfcExceptionAndroid } from './NfcError';

type IRequestTechnologyOptions = Record<string, unknown>;
type ICancelTechnologyRequestOptions = {
  throwOnError?: boolean;
  delayMsAndroid?: number;
};

const NfcAdapter = {
  FLAG_READER_NFC_A: 0x1,
  FLAG_READER_NFC_B: 0x2,
  FLAG_READER_NFC_F: 0x4,
  FLAG_READER_NFC_V: 0x8,
  FLAG_READER_NFC_BARCODE: 0x10,
  FLAG_READER_SKIP_NDEF_CHECK: 0x80,
  FLAG_READER_NO_PLATFORM_SOUNDS: 0x100,
};

const delay = (ms: number): Promise<void> =>
  new Promise<void>(resolve => setTimeout(resolve, ms));

function errorMessageOf(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

// Split from `NfcManagerAndroid` so raw transceive stays under the class size limit
class NfcManagerAndroidTransceive extends NfcManagerBase {
  _mifareClassicHandlerAndroid: MifareClassicHandlerAndroid | null = null;
  _mifareUltralightHandlerAndroid: MifareUltralightHandlerAndroid | null =
    null;
  _ndefFormatableHandlerAndroid: NdefFormatableHandlerAndroid | null = null;

  setTimeout = (timeout: number): Promise<unknown> =>
    handleNativeException(callNative('setTimeout', [timeout]));

  getTimeout = (): Promise<unknown> =>
    handleNativeException(callNative('getTimeout'));

  connect = (techs: string[]): Promise<unknown> =>
    handleNativeException(callNative('connect', [techs]));

  close = (): Promise<unknown> => handleNativeException(callNative('close'));

  transceive = (bytes: number[]): Promise<unknown> =>
    handleNativeException(callNative('transceive', [bytes]));

  getMaxTransceiveLength = (): Promise<unknown> =>
    handleNativeException(callNative('getMaxTransceiveLength'));

  get mifareClassicHandlerAndroid(): MifareClassicHandlerAndroid {
    this._mifareClassicHandlerAndroid ||= new MifareClassicHandlerAndroid(this);
    return this._mifareClassicHandlerAndroid;
  }

  get mifareUltralightHandlerAndroid(): MifareUltralightHandlerAndroid {
    this._mifareUltralightHandlerAndroid ||=
      new MifareUltralightHandlerAndroid(this);
    return this._mifareUltralightHandlerAndroid;
  }

  get ndefFormatableHandlerAndroid(): NdefFormatableHandlerAndroid {
    this._ndefFormatableHandlerAndroid ||= new NdefFormatableHandlerAndroid();
    return this._ndefFormatableHandlerAndroid;
  }

  _hasTagEventRegistrationAndroid = (): Promise<unknown> =>
    handleNativeException(callNative('hasTagEventRegistration'));
}

class NfcManagerAndroid extends NfcManagerAndroidTransceive {
  cleanUpTagRegistration = false;

  override requestTechnology = async (
    tech: string | string[],
    options: IRequestTechnologyOptions = {},
  ): Promise<unknown> => {
    try {
      const techs = typeof tech === 'string' ? [tech] : tech;
      const sessionAvailable = await this._hasTagEventRegistrationAndroid();
      if (!sessionAvailable) {
        await this.registerTagEvent(options);
        this.cleanUpTagRegistration = true;
      }
      return await callNative('requestTechnology', [techs, options]);
    } catch (ex) {
      throw buildNfcExceptionAndroid(errorMessageOf(ex));
    }
  };

  override cancelTechnologyRequest = async (
    options: ICancelTechnologyRequestOptions = {},
  ): Promise<void> => {
    const { throwOnError = false, delayMsAndroid = 1_000 } = options;
    try {
      await callNative('cancelTechnologyRequest');
      if (this.cleanUpTagRegistration) {
        await delay(delayMsAndroid);
        await this.unregisterTagEvent();
        this.cleanUpTagRegistration = false;
      }
    } catch (ex) {
      if (throwOnError) {
        throw buildNfcExceptionAndroid(errorMessageOf(ex));
      }
    }
  };

  override getBackgroundTag = (): Promise<unknown> =>
    handleNativeException(callNative('getBackgroundTag'));

  override clearBackgroundTag = (): Promise<unknown> =>
    handleNativeException(callNative('clearBackgroundTag'));

  isEnabled = (): Promise<unknown> =>
    handleNativeException(callNative('isEnabled'));

  goToNfcSetting = (): Promise<unknown> =>
    handleNativeException(callNative('goToNfcSetting'));

  getLaunchTagEvent = (): Promise<unknown> =>
    handleNativeException(callNative('getLaunchTagEvent'));

  getNfcAntennaInfo = (): Promise<unknown> =>
    handleNativeException(callNative('getNfcAntennaInfo'));

  setNdefPushMessage = (_bytes: number[]): Promise<never> =>
    Promise.reject(new Error('this api is deprecated'));
}

export { NfcAdapter, NfcManagerAndroid };
