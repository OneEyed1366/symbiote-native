import type { BleContext } from './ble-context';
import type { IDisconnectListener } from './ble-types';
import { Device, runDevice, runDeviceTx, subscribeDeviceDisconnection } from './Device';
import { Service } from './Service';
import type {
  IConnectionOptions,
  IConnectionPriorityValue,
  IDeviceId,
  ISubscription,
  ITransactionId,
  IUUID,
} from './TypeDefinition';

export class BleDeviceClient {
  private readonly context: BleContext;

  constructor(context: BleContext) {
    this.context = context;
  }

  async list(deviceIdentifiers: IDeviceId[]): Promise<Device[]> {
    const list = await this.context.run(mod => mod.devices(deviceIdentifiers));
    return list.map(native => new Device(native, this.context));
  }

  async listConnected(serviceUUIDs: IUUID[]): Promise<Device[]> {
    const list = await this.context.run(mod => mod.connectedDevices(serviceUUIDs));
    return list.map(native => new Device(native, this.context));
  }

  connect(deviceIdentifier: IDeviceId, options?: IConnectionOptions): Promise<Device> {
    return runDevice(this.context, mod => mod.connectToDevice(deviceIdentifier, options ?? null));
  }

  cancelConnection(deviceIdentifier: IDeviceId): Promise<Device> {
    return runDevice(this.context, mod => mod.cancelDeviceConnection(deviceIdentifier));
  }

  isConnected(deviceIdentifier: IDeviceId): Promise<boolean> {
    return this.context.run(mod => mod.isDeviceConnected(deviceIdentifier));
  }

  onDisconnected(
    deviceIdentifier: IDeviceId,
    listener: IDisconnectListener<Device>,
  ): ISubscription {
    return subscribeDeviceDisconnection(this.context, deviceIdentifier, listener);
  }

  readRSSI(deviceIdentifier: IDeviceId, transactionId?: ITransactionId | null): Promise<Device> {
    return runDeviceTx(this.context, transactionId, (mod, txId) =>
      mod.readRSSIForDevice(deviceIdentifier, txId),
    );
  }

  requestMTU(
    deviceIdentifier: IDeviceId,
    mtu: number,
    transactionId?: ITransactionId | null,
  ): Promise<Device> {
    return runDeviceTx(this.context, transactionId, (mod, txId) =>
      mod.requestMTUForDevice(deviceIdentifier, mtu, txId),
    );
  }

  requestConnectionPriority(
    deviceIdentifier: IDeviceId,
    connectionPriority: IConnectionPriorityValue,
    transactionId?: ITransactionId | null,
  ): Promise<Device> {
    return runDeviceTx(this.context, transactionId, (mod, txId) =>
      mod.requestConnectionPriorityForDevice(deviceIdentifier, connectionPriority, txId),
    );
  }

  discoverAllServicesAndCharacteristics(
    deviceIdentifier: IDeviceId,
    transactionId?: ITransactionId | null,
  ): Promise<Device> {
    return runDeviceTx(this.context, transactionId, (mod, txId) =>
      mod.discoverAllServicesAndCharacteristicsForDevice(deviceIdentifier, txId),
    );
  }

  async services(deviceIdentifier: IDeviceId): Promise<Service[]> {
    const list = await this.context.run(mod => mod.servicesForDevice(deviceIdentifier));
    return list.map(native => new Service(native, this.context));
  }
}
