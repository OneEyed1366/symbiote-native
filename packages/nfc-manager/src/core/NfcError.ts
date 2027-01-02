import { Platform } from '@symbiote-native/engine';
export class NfcErrorBase extends Error {
  readonly nativeDetail?: string;
}
export class UnsupportedFeature extends NfcErrorBase {}
export class SecurityViolation extends NfcErrorBase {
  constructor(message?: string, nativeDetail?: string) {
    super(message);
    if (nativeDetail !== undefined) {
      Object.defineProperty(this, 'nativeDetail', {
        value: nativeDetail
      });
    }
  }
}
export class InvalidParameter extends NfcErrorBase {}
export class InvalidParameterLength extends NfcErrorBase {}
export class ParameterOutOfBound extends NfcErrorBase {}
export class RadioDisabled extends NfcErrorBase {}
export class TagConnectionLost extends NfcErrorBase {}
export class RetryExceeded extends NfcErrorBase {}
export class TagResponseError extends NfcErrorBase {}
export class SessionInvalidated extends NfcErrorBase {}
export class TagNotConnected extends NfcErrorBase {}
export class PacketTooLong extends NfcErrorBase {}
export class UserCancel extends NfcErrorBase {}
export class Timeout extends NfcErrorBase {}
export class Unexpected extends NfcErrorBase {}
export class SystemBusy extends NfcErrorBase {}
export class FirstNdefInvalid extends NfcErrorBase {}
export class InvalidConfiguration extends NfcErrorBase {}
export class TagNotWritable extends NfcErrorBase {}
export class TagUpdateFailure extends NfcErrorBase {}
export class TagSizeTooSmall extends NfcErrorBase {}
export class ZeroLengthMessage extends NfcErrorBase {}
export const NfcErrorIOS = {
  errCodes: {
    unknown: -1,
    unsupportedFeature: 1,
    securityViolation: 2,
    invalidParameter: 3,
    invalidParameterLength: 4,
    parameterOutOfBound: 5,
    radioDisabled: 6,
    tagConnectionLost: 100,
    retryExceeded: 101,
    tagResponseError: 102,
    sessionInvalidated: 103,
    tagNotConnected: 104,
    packetTooLong: 105,
    userCancel: 200,
    timeout: 201,
    unexpected: 202,
    systemBusy: 203,
    firstNdefInvalid: 204,
    invalidConfiguration: 300,
    tagNotWritable: 400,
    tagUpdateFailure: 401,
    tagSizeTooSmall: 402,
    zeroLengthMessage: 403
  },
  parse: (error: string | UserCancel | unknown) => {
    if (typeof error === 'string') {
      const [domainError] = error.split(',');
      if (domainError) {
        const [nfcError, nfcErrorCode] = domainError.split(':');
        if (nfcError === 'NFCError') {
          return parseInt(nfcErrorCode, 10);
        }
      }
    } else if (error instanceof UserCancel) {
      console.warn('API Deprecated: please use NfcError.UserCancel instead');
      return NfcErrorIOS.errCodes.userCancel;
    }
    return NfcErrorIOS.errCodes.unknown;
  }
};
// Lookup table keeps every iOS NFC error code mapped in one place
const IOS_ERROR_FACTORIES: Record<number, () => NfcErrorBase> = {
  [NfcErrorIOS.errCodes.unsupportedFeature]: () => new UnsupportedFeature(),
  [NfcErrorIOS.errCodes.securityViolation]: () => new SecurityViolation(),
  [NfcErrorIOS.errCodes.invalidParameter]: () => new InvalidParameter(),
  [NfcErrorIOS.errCodes.invalidParameterLength]: () =>
    new InvalidParameterLength(),
  [NfcErrorIOS.errCodes.parameterOutOfBound]: () => new ParameterOutOfBound(),
  [NfcErrorIOS.errCodes.radioDisabled]: () => new RadioDisabled(),
  [NfcErrorIOS.errCodes.tagConnectionLost]: () => new TagConnectionLost(),
  [NfcErrorIOS.errCodes.retryExceeded]: () => new RetryExceeded(),
  [NfcErrorIOS.errCodes.tagResponseError]: () => new TagResponseError(),
  [NfcErrorIOS.errCodes.sessionInvalidated]: () => new SessionInvalidated(),
  [NfcErrorIOS.errCodes.tagNotConnected]: () => new TagNotConnected(),
  [NfcErrorIOS.errCodes.packetTooLong]: () => new PacketTooLong(),
  [NfcErrorIOS.errCodes.userCancel]: () => new UserCancel(),
  [NfcErrorIOS.errCodes.timeout]: () => new Timeout(),
  [NfcErrorIOS.errCodes.unexpected]: () => new Unexpected(),
  [NfcErrorIOS.errCodes.systemBusy]: () => new SystemBusy(),
  [NfcErrorIOS.errCodes.firstNdefInvalid]: () => new FirstNdefInvalid(),
  [NfcErrorIOS.errCodes.invalidConfiguration]: () => new InvalidConfiguration(),
  [NfcErrorIOS.errCodes.tagNotWritable]: () => new TagNotWritable(),
  [NfcErrorIOS.errCodes.tagUpdateFailure]: () => new TagUpdateFailure(),
  [NfcErrorIOS.errCodes.tagSizeTooSmall]: () => new TagSizeTooSmall(),
  [NfcErrorIOS.errCodes.zeroLengthMessage]: () => new ZeroLengthMessage(),
};

export function buildNfcExceptionIOS(error: string): NfcErrorBase {
  const code = NfcErrorIOS.parse(error);
  const factory = IOS_ERROR_FACTORIES[code];
  return factory ? factory() : new NfcErrorBase(error);
}
export function buildNfcExceptionAndroid(error: string) {
  if (error === 'cancelled') {
    return new UserCancel();
  }
  switch (error) {
    case 'security violation:stale-tag':
      return new SecurityViolation('security violation', 'Android reported that the NFC tag handle is no longer valid.');
    case 'security violation:payment-reader-permission':
      return new SecurityViolation('security violation', 'Android referenced android.permission.NFC_PAYMENT_AID_READER.');
    case 'security violation':
      return new SecurityViolation(error);
  }
  return new NfcErrorBase(error);
}
export async function handleNativeException<T>(
  callNativePromise: Promise<T>,
  ignoreError = false,
): Promise<T | undefined> {
  try {
    return await callNativePromise;
  } catch (err) {
    if (ignoreError) {
      return undefined;
    }
    if (typeof err !== 'string') {
      throw err;
    }
    if (Platform.OS === 'ios') {
      throw buildNfcExceptionIOS(err);
    }
    if (Platform.OS === 'android') {
      throw buildNfcExceptionAndroid(err);
    }
    throw err;
  }
}
