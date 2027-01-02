import { Platform } from '@symbiote-native/engine';
import { NativeNfcManager, callNative } from './NativeNfcManager';
import {
  NfcTech,
  NfcManagerBase,
  DEFAULT_REGISTER_TAG_EVENT_OPTIONS,
} from './NfcManager';
import {
  Nfc15693RequestFlagIOS,
  Nfc15693ResponseFlagIOS,
  Iso15693HandlerIOS,
} from './NfcTech/Iso15693HandlerIOS';
import { handleNativeException } from './NfcError';

type IRegisterTagEventOptions = Partial<
  typeof DEFAULT_REGISTER_TAG_EVENT_OPTIONS
>;
type ICancelTechnologyRequestOptions = {
  throwOnError?: boolean;
};
type IIsoDepApdu = {
  cla: number;
  ins: number;
  p1: number;
  p2: number;
  data: number[];
  le: number;
};

type IApduCallback = (
  err: unknown,
  response: unknown,
  sw1: unknown,
  sw2: unknown,
) => void;

type IApduResult = {
  response: unknown;
  sw1: unknown;
  sw2: unknown;
};

function callApduMethod(
  methodName: 'sendCommandAPDUBytes' | 'sendCommandAPDU',
  arg: number[] | IIsoDepApdu,
): Promise<IApduResult | undefined> {
  const nativeFn = NativeNfcManager[methodName];
  if (typeof nativeFn !== 'function') {
    return Promise.reject(new Error(`no such native method: "${methodName}"`));
  }
  return handleNativeException(
    new Promise<IApduResult>((resolve, reject) => {
      const callback: IApduCallback = (err, response, sw1, sw2) => {
        if (err) {
          reject(err);
          return;
        }
        resolve({ response, sw1, sw2 });
      };
      nativeFn(arg, callback);
    }),
  );
}

// Split from `NfcManagerIOS` so iOS session commands stay under the class size limit
class NfcManagerIOSSession extends NfcManagerBase {
  _iso15693HandlerIOS: Iso15693HandlerIOS | null = null;

  restartTechnologyRequestIOS = (): Promise<unknown> =>
    handleNativeException(callNative('restartTechnologyRequest'));

  setAlertMessageIOS = (alertMessage: string): Promise<unknown> =>
    handleNativeException(callNative('setAlertMessage', [alertMessage]));

  invalidateSessionIOS = (): Promise<unknown> =>
    handleNativeException(callNative('invalidateSession'));

  invalidateSessionWithErrorIOS = (
    errorMessage = 'Error',
  ): Promise<unknown> =>
    handleNativeException(
      callNative('invalidateSessionWithError', [errorMessage]),
    );

  isSessionAvailableIOS = (): Promise<unknown> =>
    handleNativeException(callNative('isSessionAvailable'));

  isTagSessionAvailableIOS = (): Promise<unknown> =>
    handleNativeException(callNative('isTagSessionAvailable'));

  sendMifareCommandIOS = (bytes: number[]): Promise<unknown> =>
    handleNativeException(callNative('sendMifareCommand', [bytes]));

  sendFelicaCommandIOS = (bytes: number[]): Promise<unknown> =>
    handleNativeException(callNative('sendFelicaCommand', [bytes]));

  sendCommandAPDUIOS = (
    bytesOrApdu: number[] | IIsoDepApdu,
  ): Promise<IApduResult | undefined> => {
    if (Platform.OS !== 'ios') {
      return Promise.reject(new Error('not implemented'));
    }
    const methodName = Array.isArray(bytesOrApdu)
      ? 'sendCommandAPDUBytes'
      : 'sendCommandAPDU';
    return callApduMethod(methodName, bytesOrApdu);
  };

  get iso15693HandlerIOS(): Iso15693HandlerIOS {
    this._iso15693HandlerIOS ||= new Iso15693HandlerIOS();
    return this._iso15693HandlerIOS;
  }
}

function extractNdefMessage(tag: unknown): unknown[] | null {
  if (typeof tag !== 'object' || tag === null || !('ndefMessage' in tag)) {
    return null;
  }
  return Array.isArray(tag.ndefMessage) ? tag.ndefMessage : null;
}

class NfcManagerIOS extends NfcManagerIOSSession {
  isEnabled = async (): Promise<boolean> => true;

  override requestTechnology = async (
    tech: string | string[],
    options: IRegisterTagEventOptions = {},
  ): Promise<unknown> => {
    const techs = typeof tech === 'string' ? [tech] : tech;
    const techList = techs.map(t => {
      if (t === NfcTech.NfcA) {
        return NfcTech.MifareIOS;
      }
      if (t === NfcTech.NfcV) {
        return NfcTech.Iso15693IOS;
      }
      return t;
    });
    return handleNativeException(
      callNative('requestTechnology', [
        techList,
        {
          ...DEFAULT_REGISTER_TAG_EVENT_OPTIONS,
          ...options,
        },
      ]),
    );
  };

  override cancelTechnologyRequest = async (
    options: ICancelTechnologyRequestOptions = {},
  ): Promise<unknown> => {
    const { throwOnError = false } = options;
    return handleNativeException(
      callNative('cancelTechnologyRequest'),
      !throwOnError,
    );
  };

  override getBackgroundTag = (): Promise<unknown> =>
    handleNativeException(callNative('getBackgroundTag'));

  override clearBackgroundTag = (): Promise<unknown> =>
    handleNativeException(callNative('clearBackgroundTag'));

  getBackgroundNdef = async (): Promise<unknown[] | null> => {
    const tag = await this.getBackgroundTag();
    return extractNdefMessage(tag);
  };

  override setAlertMessage = (alertMessage: string): Promise<unknown> =>
    handleNativeException(callNative('setAlertMessage', [alertMessage]));
}

export { NfcManagerIOS, Nfc15693RequestFlagIOS, Nfc15693ResponseFlagIOS };
