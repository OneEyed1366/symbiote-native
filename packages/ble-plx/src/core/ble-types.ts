import type { BleError } from './BleError';
import type {
  IBase64,
  ICharacteristicSubscriptionType,
  IDeviceId,
  IIdentifier,
  ITransactionId,
  IUUID,
} from './TypeDefinition';

export type IDeviceRef = {
  deviceIdentifier: IDeviceId;
  transactionId?: ITransactionId | null;
};

export type ICharacteristicRef = {
  characteristicIdentifier?: IIdentifier;
  deviceIdentifier?: IDeviceId;
  serviceIdentifier?: IIdentifier;
  serviceUUID?: IUUID;
  characteristicUUID: IUUID;
  transactionId?: ITransactionId | null;
};

export type IDescriptorRef = {
  descriptorIdentifier?: IIdentifier;
  characteristicIdentifier?: IIdentifier;
  deviceIdentifier?: IDeviceId;
  serviceIdentifier?: IIdentifier;
  serviceUUID?: IUUID;
  characteristicUUID?: IUUID;
  descriptorUUID: IUUID;
  transactionId?: ITransactionId | null;
};

export type IWriteCharacteristicOptions = ICharacteristicRef & {
  valueBase64: IBase64;
};

export type IWriteDescriptorOptions = IDescriptorRef & {
  valueBase64: IBase64;
};

export type IMonitorCharacteristicOptions<TCharacteristic> = ICharacteristicRef & {
  subscriptionType?: ICharacteristicSubscriptionType | null;
  listener: IMonitorListener<TCharacteristic>;
};

export type IMonitorListener<TCharacteristic> = (
  error: BleError | null,
  characteristic: TCharacteristic | null,
) => void;

export type IScanListener<TDevice> = (
  error: BleError | null,
  scannedDevice: TDevice | null,
) => void | Promise<void>;

export type IDisconnectListener<TDevice> = (
  error: BleError | null,
  device: TDevice,
) => void;
