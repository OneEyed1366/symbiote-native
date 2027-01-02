import { NativeEventEmitter, getNativeModule } from '@symbiote-native/engine';
import type {
  IBase64,
  ICharacteristicSubscriptionType,
  IConnectionOptions,
  IConnectionPriorityValue,
  IDeviceId,
  IIdentifier,
  ILogLevelValue,
  IScanOptions,
  IStateValue,
  ITransactionId,
  IUUID,
} from './TypeDefinition';

export type INativeDevice = {
  id: IDeviceId;
  name: string | null;
  rssi: number | null;
  mtu: number;
  manufacturerData: IBase64 | null;
  rawScanRecord: IBase64;
  serviceData: Record<IUUID, IBase64> | null;
  serviceUUIDs: IUUID[] | null;
  localName: string | null;
  txPowerLevel: number | null;
  solicitedServiceUUIDs: IUUID[] | null;
  isConnectable: boolean | null;
  overflowServiceUUIDs: IUUID[] | null;
};

export type INativeService = {
  id: IIdentifier;
  uuid: IUUID;
  deviceID: IDeviceId;
  isPrimary: boolean;
};

export type INativeCharacteristic = {
  id: IIdentifier;
  uuid: IUUID;
  serviceID: IIdentifier;
  serviceUUID: IUUID;
  deviceID: IDeviceId;
  isReadable: boolean;
  isWritableWithResponse: boolean;
  isWritableWithoutResponse: boolean;
  isNotifiable: boolean;
  isNotifying: boolean;
  isIndicatable: boolean;
  value: IBase64 | null;
};

export type INativeDescriptor = {
  id: IIdentifier;
  uuid: IUUID;
  characteristicID: IIdentifier;
  characteristicUUID: IUUID;
  serviceID: IIdentifier;
  serviceUUID: IUUID;
  deviceID: IDeviceId;
  value: IBase64 | null;
};

export type INativeBleRestoredState = {
  connectedPeripherals: INativeDevice[];
};

export type IBleModuleInterface = {
  addListener(eventName: string): void;
  removeListeners(count: number): void;
  createClient(restoreIdentifierKey: string | null): void;
  destroyClient(): Promise<void>;
  enable(transactionId: ITransactionId): Promise<void>;
  disable(transactionId: ITransactionId): Promise<void>;
  state(): Promise<IStateValue>;
  startDeviceScan(
    filteredUUIDs: IUUID[] | null,
    options: IScanOptions | null,
  ): Promise<void>;
  stopDeviceScan(): Promise<void>;
  requestConnectionPriorityForDevice(
    deviceIdentifier: IDeviceId,
    connectionPriority: IConnectionPriorityValue,
    transactionId: ITransactionId,
  ): Promise<INativeDevice>;
  readRSSIForDevice(
    deviceIdentifier: IDeviceId,
    transactionId: ITransactionId,
  ): Promise<INativeDevice>;
  requestMTUForDevice(
    deviceIdentifier: IDeviceId,
    mtu: number,
    transactionId: ITransactionId,
  ): Promise<INativeDevice>;
  devices(deviceIdentifiers: IDeviceId[]): Promise<INativeDevice[]>;
  connectedDevices(serviceUUIDs: IUUID[]): Promise<INativeDevice[]>;
  connectToDevice(
    deviceIdentifier: IDeviceId,
    options: IConnectionOptions | null,
  ): Promise<INativeDevice>;
  cancelDeviceConnection(deviceIdentifier: IDeviceId): Promise<INativeDevice>;
  isDeviceConnected(deviceIdentifier: IDeviceId): Promise<boolean>;
  discoverAllServicesAndCharacteristicsForDevice(
    deviceIdentifier: IDeviceId,
    transactionId: ITransactionId,
  ): Promise<INativeDevice>;
  servicesForDevice(deviceIdentifier: IDeviceId): Promise<INativeService[]>;
  characteristicsForDevice(
    deviceIdentifier: IDeviceId,
    serviceUUID: IUUID,
  ): Promise<INativeCharacteristic[]>;
  characteristicsForService(
    serviceIdentifier: IIdentifier,
  ): Promise<INativeCharacteristic[]>;
  descriptorsForDevice(
    deviceIdentifier: IDeviceId,
    serviceUUID: IUUID,
    characteristicUUID: IUUID,
  ): Promise<INativeDescriptor[]>;
  descriptorsForService(
    serviceIdentifier: IIdentifier,
    characteristicUUID: IUUID,
  ): Promise<INativeDescriptor[]>;
  descriptorsForCharacteristic(
    characteristicIdentifier: IIdentifier,
  ): Promise<INativeDescriptor[]>;
  readCharacteristicForDevice(
    deviceIdentifier: IDeviceId,
    serviceUUID: IUUID,
    characteristicUUID: IUUID,
    transactionId: ITransactionId,
  ): Promise<INativeCharacteristic>;
  readCharacteristicForService(
    serviceIdentifier: IIdentifier,
    characteristicUUID: IUUID,
    transactionId: ITransactionId,
  ): Promise<INativeCharacteristic>;
  readCharacteristic(
    characteristicIdentifier: IIdentifier,
    transactionId: ITransactionId,
  ): Promise<INativeCharacteristic>;
  writeCharacteristicForDevice(
    deviceIdentifier: IDeviceId,
    serviceUUID: IUUID,
    characteristicUUID: IUUID,
    valueBase64: IBase64,
    withResponse: boolean,
    transactionId: ITransactionId,
  ): Promise<INativeCharacteristic>;
  writeCharacteristicForService(
    serviceIdentifier: IIdentifier,
    characteristicUUID: IUUID,
    valueBase64: IBase64,
    withResponse: boolean,
    transactionId: ITransactionId,
  ): Promise<INativeCharacteristic>;
  writeCharacteristic(
    characteristicIdentifier: IIdentifier,
    valueBase64: IBase64,
    withResponse: boolean,
    transactionId: ITransactionId,
  ): Promise<INativeCharacteristic>;
  monitorCharacteristicForDevice(
    deviceIdentifier: IDeviceId,
    serviceUUID: IUUID,
    characteristicUUID: IUUID,
    transactionId: ITransactionId,
    subscriptionType: ICharacteristicSubscriptionType | null,
  ): Promise<void>;
  monitorCharacteristicForService(
    serviceIdentifier: IIdentifier,
    characteristicUUID: IUUID,
    transactionId: ITransactionId,
    subscriptionType: ICharacteristicSubscriptionType | null,
  ): Promise<void>;
  monitorCharacteristic(
    characteristicIdentifier: IIdentifier,
    transactionId: ITransactionId,
    subscriptionType: ICharacteristicSubscriptionType | null,
  ): Promise<void>;
  readDescriptorForDevice(
    deviceIdentifier: IDeviceId,
    serviceUUID: IUUID,
    characteristicUUID: IUUID,
    descriptorUUID: IUUID,
    transactionId: ITransactionId,
  ): Promise<INativeDescriptor>;
  readDescriptorForService(
    serviceIdentifier: IIdentifier,
    characteristicUUID: IUUID,
    descriptorUUID: IUUID,
    transactionId: ITransactionId,
  ): Promise<INativeDescriptor>;
  readDescriptorForCharacteristic(
    characteristicIdentifier: IIdentifier,
    descriptorUUID: IUUID,
    transactionId: ITransactionId,
  ): Promise<INativeDescriptor>;
  readDescriptor(
    descriptorIdentifier: IIdentifier,
    transactionId: ITransactionId,
  ): Promise<INativeDescriptor>;
  writeDescriptorForDevice(
    deviceIdentifier: IDeviceId,
    serviceUUID: IUUID,
    characteristicUUID: IUUID,
    descriptorUUID: IUUID,
    valueBase64: IBase64,
    transactionId: ITransactionId,
  ): Promise<INativeDescriptor>;
  writeDescriptorForService(
    serviceIdentifier: IIdentifier,
    characteristicUUID: IUUID,
    descriptorUUID: IUUID,
    valueBase64: IBase64,
    transactionId: ITransactionId,
  ): Promise<INativeDescriptor>;
  writeDescriptorForCharacteristic(
    characteristicIdentifier: IIdentifier,
    descriptorUUID: IUUID,
    valueBase64: IBase64,
    transactionId: ITransactionId,
  ): Promise<INativeDescriptor>;
  writeDescriptor(
    descriptorIdentifier: IIdentifier,
    valueBase64: IBase64,
    transactionId: ITransactionId,
  ): Promise<INativeDescriptor>;
  cancelTransaction(transactionId: ITransactionId): Promise<void>;
  setLogLevel(logLevel: ILogLevelValue): Promise<ILogLevelValue | void>;
  logLevel(): Promise<ILogLevelValue>;
  ScanEvent: string;
  ReadEvent: string;
  StateChangeEvent: string;
  RestoreStateEvent: string;
  DisconnectionEvent: string;
};

export function getBleModule(): IBleModuleInterface | null {
  return getNativeModule<IBleModuleInterface>('BlePlx');
}

export const EventEmitter = NativeEventEmitter;
