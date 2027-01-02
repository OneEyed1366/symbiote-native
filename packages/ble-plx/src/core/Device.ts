import type { BleContext } from './ble-context';
import type { IDisconnectListener } from './ble-types';
import type { IBleModuleInterface, INativeDevice } from './BleModule';
import { Service } from './Service';
import type {
  IBase64,
  IConnectionOptions,
  IConnectionPriorityValue,
  IDeviceId,
  ISubscription,
  ITransactionId,
  IUUID,
} from './TypeDefinition';

export function subscribeDeviceDisconnection(
  context: BleContext,
  deviceIdentifier: IDeviceId,
  listener: IDisconnectListener<Device>,
): ISubscription {
  const mod = context.requireModule();
  const rawListener = (payload: [string | null | undefined, INativeDevice]) => {
    const [error, nativeDevice] = payload;
    if (deviceIdentifier !== nativeDevice.id) {
      return;
    }
    listener(error ? context.parseError(error) : null, new Device(nativeDevice, context));
  };
  const raw = context.eventEmitter.addListener(mod.DisconnectionEvent, rawListener);
  return context.trackSubscription(raw);
}

export async function runDevice(
  context: BleContext,
  task: (mod: IBleModuleInterface) => Promise<INativeDevice>,
): Promise<Device> {
  return new Device(await context.run(task), context);
}

export async function runDeviceTx(
  context: BleContext,
  transactionId: ITransactionId | null | undefined,
  task: (mod: IBleModuleInterface, txId: ITransactionId) => Promise<INativeDevice>,
): Promise<Device> {
  return new Device(await context.runTx(transactionId, task), context);
}

export class Device {
  private readonly context: BleContext;
  readonly id: IDeviceId;
  readonly name: string | null;
  readonly rssi: number | null;
  readonly mtu: number;
  readonly manufacturerData: IBase64 | null;
  readonly rawScanRecord: IBase64;
  readonly serviceData: Record<IUUID, IBase64> | null;
  readonly serviceUUIDs: IUUID[] | null;
  readonly localName: string | null;
  readonly txPowerLevel: number | null;
  readonly solicitedServiceUUIDs: IUUID[] | null;
  readonly isConnectable: boolean | null;
  readonly overflowServiceUUIDs: IUUID[] | null;

  constructor(nativeDevice: INativeDevice, context: BleContext) {
    this.context = context;
    this.id = nativeDevice.id;
    this.name = nativeDevice.name;
    this.rssi = nativeDevice.rssi;
    this.mtu = nativeDevice.mtu;
    this.manufacturerData = nativeDevice.manufacturerData;
    this.rawScanRecord = nativeDevice.rawScanRecord;
    this.serviceData = nativeDevice.serviceData;
    this.serviceUUIDs = nativeDevice.serviceUUIDs;
    this.localName = nativeDevice.localName;
    this.txPowerLevel = nativeDevice.txPowerLevel;
    this.solicitedServiceUUIDs = nativeDevice.solicitedServiceUUIDs;
    this.isConnectable = nativeDevice.isConnectable;
    this.overflowServiceUUIDs = nativeDevice.overflowServiceUUIDs;
  }

  requestConnectionPriority(
    connectionPriority: IConnectionPriorityValue,
    transactionId?: ITransactionId | null,
  ): Promise<Device> {
    return runDeviceTx(this.context, transactionId, (mod, txId) =>
      mod.requestConnectionPriorityForDevice(this.id, connectionPriority, txId),
    );
  }

  readRSSI(transactionId?: ITransactionId | null): Promise<Device> {
    return runDeviceTx(this.context, transactionId, (mod, txId) =>
      mod.readRSSIForDevice(this.id, txId),
    );
  }

  requestMTU(mtu: number, transactionId?: ITransactionId | null): Promise<Device> {
    return runDeviceTx(this.context, transactionId, (mod, txId) =>
      mod.requestMTUForDevice(this.id, mtu, txId),
    );
  }

  connect(options?: IConnectionOptions): Promise<Device> {
    return runDevice(this.context, mod => mod.connectToDevice(this.id, options ?? null));
  }

  cancelConnection(): Promise<Device> {
    return runDevice(this.context, mod => mod.cancelDeviceConnection(this.id));
  }

  isConnected(): Promise<boolean> {
    return this.context.run(mod => mod.isDeviceConnected(this.id));
  }

  onDisconnected(listener: IDisconnectListener<Device>): ISubscription {
    return subscribeDeviceDisconnection(this.context, this.id, listener);
  }

  discoverAllServicesAndCharacteristics(
    transactionId?: ITransactionId | null,
  ): Promise<Device> {
    return runDeviceTx(this.context, transactionId, (mod, txId) =>
      mod.discoverAllServicesAndCharacteristicsForDevice(this.id, txId),
    );
  }

  async services(): Promise<Service[]> {
    const list = await this.context.run(mod => mod.servicesForDevice(this.id));
    return list.map(native => new Service(native, this.context));
  }
}
