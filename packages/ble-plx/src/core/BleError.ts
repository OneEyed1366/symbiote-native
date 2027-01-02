import { fillStringWithArguments } from './Utils';

export const BleErrorCode = {
  UnknownError: 0,
  BluetoothManagerDestroyed: 1,
  OperationCancelled: 2,
  OperationTimedOut: 3,
  OperationStartFailed: 4,
  InvalidIdentifiers: 5,
  BluetoothUnsupported: 100,
  BluetoothUnauthorized: 101,
  BluetoothPoweredOff: 102,
  BluetoothInUnknownState: 103,
  BluetoothResetting: 104,
  BluetoothStateChangeFailed: 105,
  DeviceConnectionFailed: 200,
  DeviceDisconnected: 201,
  DeviceRSSIReadFailed: 202,
  DeviceAlreadyConnected: 203,
  DeviceNotFound: 204,
  DeviceNotConnected: 205,
  DeviceMTUChangeFailed: 206,
  ServicesDiscoveryFailed: 300,
  IncludedServicesDiscoveryFailed: 301,
  ServiceNotFound: 302,
  ServicesNotDiscovered: 303,
  CharacteristicsDiscoveryFailed: 400,
  CharacteristicWriteFailed: 401,
  CharacteristicReadFailed: 402,
  CharacteristicNotifyChangeFailed: 403,
  CharacteristicNotFound: 404,
  CharacteristicsNotDiscovered: 405,
  CharacteristicInvalidDataFormat: 406,
  DescriptorsDiscoveryFailed: 500,
  DescriptorWriteFailed: 501,
  DescriptorReadFailed: 502,
  DescriptorNotFound: 503,
  DescriptorsNotDiscovered: 504,
  DescriptorInvalidDataFormat: 505,
  DescriptorWriteNotAllowed: 506,
  ScanStartFailed: 600,
  LocationServicesDisabled: 601,
} as const;

export const BleATTErrorCode = {
  Success: 0,
  InvalidHandle: 1,
  ReadNotPermitted: 2,
  WriteNotPermitted: 3,
  InvalidPdu: 4,
  InsufficientAuthentication: 5,
  RequestNotSupported: 6,
  InvalidOffset: 7,
  InsufficientAuthorization: 8,
  PrepareQueueFull: 9,
  AttributeNotFound: 10,
  AttributeNotLong: 11,
  InsufficientEncryptionKeySize: 12,
  InvalidAttributeValueLength: 13,
  UnlikelyError: 14,
  InsufficientEncryption: 15,
  UnsupportedGroupType: 16,
  InsufficientResources: 17,
} as const;

export const BleIOSErrorCode = {
  Unknown: 0,
  InvalidParameters: 1,
  InvalidHandle: 2,
  NotConnected: 3,
  OutOfSpace: 4,
  OperationCancelled: 5,
  ConnectionTimeout: 6,
  PeripheralDisconnected: 7,
  UuidNotAllowed: 8,
  AlreadyAdvertising: 9,
  ConnectionFailed: 10,
  ConnectionLimitReached: 11,
  UnknownDevice: 12,
} as const;

export const BleAndroidErrorCode = {
  NoResources: 0x80,
  InternalError: 0x81,
  WrongState: 0x82,
  DbFull: 0x83,
  Busy: 0x84,
  Error: 0x85,
  CmdStarted: 0x86,
  IllegalParameter: 0x87,
  Pending: 0x88,
  AuthFail: 0x89,
  More: 0x8a,
  InvalidCfg: 0x8b,
  ServiceStarted: 0x8c,
  EncrypedNoMitm: 0x8d,
  NotEncrypted: 0x8e,
  Congested: 0x8f,
} as const;

export type IBleErrorCodeValue =
  (typeof BleErrorCode)[keyof typeof BleErrorCode];
export type IBleErrorCodeMessageMapping = {
  [key in IBleErrorCodeValue]: string;
};
export type IBleATTErrorCodeValue =
  (typeof BleATTErrorCode)[keyof typeof BleATTErrorCode];
export type IBleIOSErrorCodeValue =
  (typeof BleIOSErrorCode)[keyof typeof BleIOSErrorCode];
export type IBleAndroidErrorCodeValue =
  (typeof BleAndroidErrorCode)[keyof typeof BleAndroidErrorCode];

export type INativeBleError = {
  errorCode: IBleErrorCodeValue;
  attErrorCode: IBleATTErrorCodeValue | null;
  iosErrorCode: IBleIOSErrorCodeValue | null;
  androidErrorCode: IBleAndroidErrorCodeValue | null;
  reason: string | null;
  deviceID?: string;
  serviceUUID?: string;
  characteristicUUID?: string;
  descriptorUUID?: string;
  internalMessage?: string;
};

export const BleErrorCodeMessage: IBleErrorCodeMessageMapping = {
  [BleErrorCode.UnknownError]:
    'Unknown error occurred. This is probably a bug! Check reason property.',
  [BleErrorCode.BluetoothManagerDestroyed]: 'BleManager was destroyed',
  [BleErrorCode.OperationCancelled]: 'Operation was cancelled',
  [BleErrorCode.OperationTimedOut]: 'Operation timed out',
  [BleErrorCode.OperationStartFailed]: 'Operation was rejected',
  [BleErrorCode.InvalidIdentifiers]:
    'Invalid UUIDs or IDs were passed: {internalMessage}',
  [BleErrorCode.BluetoothUnsupported]: 'BluetoothLE is unsupported on this device',
  [BleErrorCode.BluetoothUnauthorized]:
    'Device is not authorized to use BluetoothLE',
  [BleErrorCode.BluetoothPoweredOff]: 'BluetoothLE is powered off',
  [BleErrorCode.BluetoothInUnknownState]: 'BluetoothLE is in unknown state',
  [BleErrorCode.BluetoothResetting]: 'BluetoothLE is resetting',
  [BleErrorCode.BluetoothStateChangeFailed]: 'Bluetooth state change failed',
  [BleErrorCode.DeviceConnectionFailed]: 'Device {deviceID} connection failed',
  [BleErrorCode.DeviceDisconnected]: 'Device {deviceID} was disconnected',
  [BleErrorCode.DeviceRSSIReadFailed]: 'RSSI read failed for device {deviceID}',
  [BleErrorCode.DeviceAlreadyConnected]: 'Device {deviceID} is already connected',
  [BleErrorCode.DeviceNotFound]: 'Device {deviceID} not found',
  [BleErrorCode.DeviceNotConnected]: 'Device {deviceID} is not connected',
  [BleErrorCode.DeviceMTUChangeFailed]:
    'Device {deviceID} could not change MTU size',
  [BleErrorCode.ServicesDiscoveryFailed]:
    'Services discovery failed for device {deviceID}',
  [BleErrorCode.IncludedServicesDiscoveryFailed]:
    'Included services discovery failed for device {deviceID} and service: {serviceUUID}',
  [BleErrorCode.ServiceNotFound]:
    'Service {serviceUUID} for device {deviceID} not found',
  [BleErrorCode.ServicesNotDiscovered]:
    'Services not discovered for device {deviceID}',
  [BleErrorCode.CharacteristicsDiscoveryFailed]:
    'Characteristic discovery failed for device {deviceID} and service {serviceUUID}',
  [BleErrorCode.CharacteristicWriteFailed]:
    'Characteristic {characteristicUUID} write failed for device {deviceID} and service {serviceUUID}',
  [BleErrorCode.CharacteristicReadFailed]:
    'Characteristic {characteristicUUID} read failed for device {deviceID} and service {serviceUUID}',
  [BleErrorCode.CharacteristicNotifyChangeFailed]:
    'Characteristic {characteristicUUID} notify change failed for device {deviceID} and service {serviceUUID}',
  [BleErrorCode.CharacteristicNotFound]:
    'Characteristic {characteristicUUID} not found',
  [BleErrorCode.CharacteristicsNotDiscovered]:
    'Characteristics not discovered for device {deviceID} and service {serviceUUID}',
  [BleErrorCode.CharacteristicInvalidDataFormat]:
    'Cannot write to characteristic {characteristicUUID} with invalid data format: {internalMessage}',
  [BleErrorCode.DescriptorsDiscoveryFailed]:
    'Descriptor {descriptorUUID} discovery failed for device {deviceID}, service {serviceUUID} and characteristic {characteristicUUID}',
  [BleErrorCode.DescriptorWriteFailed]:
    'Descriptor {descriptorUUID} write failed for device {deviceID}, service {serviceUUID} and characteristic {characteristicUUID}',
  [BleErrorCode.DescriptorReadFailed]:
    'Descriptor {descriptorUUID} read failed for device {deviceID}, service {serviceUUID} and characteristic {characteristicUUID}',
  [BleErrorCode.DescriptorNotFound]: 'Descriptor {descriptorUUID} not found',
  [BleErrorCode.DescriptorsNotDiscovered]:
    'Descriptors not discovered for device {deviceID}, service {serviceUUID} and characteristic {characteristicUUID}',
  [BleErrorCode.DescriptorInvalidDataFormat]:
    'Cannot write to descriptor {descriptorUUID} with invalid data format: {internalMessage}',
  [BleErrorCode.DescriptorWriteNotAllowed]:
    "Cannot write to descriptor {descriptorUUID}. It's not allowed by iOS and therefore forbidden on Android as well.",
  [BleErrorCode.ScanStartFailed]: 'Cannot start scanning operation',
  [BleErrorCode.LocationServicesDisabled]: 'Location services are disabled',
};

function isNativeBleError(value: unknown): value is INativeBleError {
  return (
    typeof value === 'object' &&
    value !== null &&
    'errorCode' in value &&
    typeof Reflect.get(value, 'errorCode') === 'number'
  );
}

export class BleError extends Error {
  errorCode: IBleErrorCodeValue;
  attErrorCode: IBleATTErrorCodeValue | null;
  iosErrorCode: IBleIOSErrorCodeValue | null;
  androidErrorCode: IBleAndroidErrorCodeValue | null;
  reason: string | null;

  constructor(
    nativeBleError: INativeBleError | string,
    errorMessageMapping: IBleErrorCodeMessageMapping,
  ) {
    super();
    this.message = errorMessageMapping[BleErrorCode.UnknownError];
    if (typeof nativeBleError === 'string') {
      this.errorCode = BleErrorCode.UnknownError;
      this.attErrorCode = null;
      this.iosErrorCode = null;
      this.androidErrorCode = null;
      this.reason = nativeBleError;
    } else {
      const message = errorMessageMapping[nativeBleError.errorCode];
      if (message) {
        this.message = fillStringWithArguments(message, nativeBleError);
      }
      this.errorCode = nativeBleError.errorCode;
      this.attErrorCode = nativeBleError.attErrorCode;
      this.iosErrorCode = nativeBleError.iosErrorCode;
      this.androidErrorCode = nativeBleError.androidErrorCode;
      this.reason = nativeBleError.reason;
    }
    this.name = 'BleError';
  }
}

export function parseBleError(
  errorMessage: string,
  errorMessageMapping?: IBleErrorCodeMessageMapping,
): BleError {
  const errorMapping = errorMessageMapping ?? BleErrorCodeMessage;
  try {
    const parsed: unknown = JSON.parse(errorMessage);
    if (isNativeBleError(parsed)) {
      return new BleError(parsed, errorMapping);
    }
    return new BleError(errorMessage, errorMapping);
  } catch {
    return new BleError(errorMessage, errorMapping);
  }
}
