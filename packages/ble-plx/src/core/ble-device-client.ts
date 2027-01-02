import type { BleContext } from './ble-context';
import type { IDisconnectListener } from './ble-types';
import { Device, subscribeDeviceDisconnection } from './Device';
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

  async connect(deviceIdentifier: IDeviceId, options?: IConnectionOptions): Promise<Device> {
    const native = await this.context.run(mod =>
      mod.connectToDevice(deviceIdentifier, options ?? null),
    );
    return new Device(native, this.context);
  }

  async cancelConnection(deviceIdentifier: IDeviceId): Promise<Device> {
    const native = await this.context.run(mod => mod.cancelDeviceConnection(deviceIdentifier));
    return new Device(native, this.context);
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

  async readRSSI(
    deviceIdentifier: IDeviceId,
    transactionId?: ITransactionId | null,
  ): Promise<Device> {
    const native = await this.context.runTx(transactionId, (mod, txId) =>
      mod.readRSSIForDevice(deviceIdentifier, txId),
    );
    return new Device(native, this.context);
  }

  async requestMTU(
    deviceIdentifier: IDeviceId,
    mtu: number,
    transactionId?: ITransactionId | null,
  ): Promise<Device> {
    const native = await this.context.runTx(transactionId, (mod, txId) =>
      mod.requestMTUForDevice(deviceIdentifier, mtu, txId),
    );
    return new Device(native, this.context);
  }

  async requestConnectionPriority(
    deviceIdentifier: IDeviceId,
    connectionPriority: IConnectionPriorityValue,
    transactionId?: ITransactionId | null,
  ): Promise<Device> {
    const native = await this.context.runTx(transactionId, (mod, txId) =>
      mod.requestConnectionPriorityForDevice(deviceIdentifier, connectionPriority, txId),
    );
    return new Device(native, this.context);
  }

  async discoverAllServicesAndCharacteristics(
    deviceIdentifier: IDeviceId,
    transactionId?: ITransactionId | null,
  ): Promise<Device> {
    const native = await this.context.runTx(transactionId, (mod, txId) =>
      mod.discoverAllServicesAndCharacteristicsForDevice(deviceIdentifier, txId),
    );
    return new Device(native, this.context);
  }

  async services(deviceIdentifier: IDeviceId): Promise<Service[]> {
    const list = await this.context.run(mod => mod.servicesForDevice(deviceIdentifier));
    return list.map(native => new Service(native, this.context));
  }
}
