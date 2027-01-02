import type { BleContext } from './ble-context';
import type {
  ICharacteristicRef,
  IMonitorCharacteristicOptions,
  IWriteCharacteristicOptions,
} from './ble-types';
import { Characteristic, subscribeCharacteristicMonitor } from './Characteristic';
import type { IDeviceId, IIdentifier, ISubscription, IUUID } from './TypeDefinition';
import { isIOS } from './Utils';

export class BleCharacteristicClient {
  private readonly context: BleContext;

  constructor(context: BleContext) {
    this.context = context;
  }

  async listForDevice(deviceIdentifier: IDeviceId, serviceUUID: IUUID): Promise<Characteristic[]> {
    const list = await this.context.run(mod =>
      mod.characteristicsForDevice(deviceIdentifier, serviceUUID),
    );
    return list.map(native => new Characteristic(native, this.context));
  }

  async listForService(serviceIdentifier: IIdentifier): Promise<Characteristic[]> {
    const list = await this.context.run(mod => mod.characteristicsForService(serviceIdentifier));
    return list.map(native => new Characteristic(native, this.context));
  }

  async read(ref: ICharacteristicRef): Promise<Characteristic> {
    const native = await this.context.runTx(ref.transactionId, (mod, txId) => {
      if (typeof ref.characteristicIdentifier === 'number') {
        return mod.readCharacteristic(ref.characteristicIdentifier, txId);
      }
      if (typeof ref.serviceIdentifier === 'number') {
        return mod.readCharacteristicForService(ref.serviceIdentifier, ref.characteristicUUID, txId);
      }
      return mod.readCharacteristicForDevice(
        ref.deviceIdentifier ?? '',
        ref.serviceUUID ?? '',
        ref.characteristicUUID,
        txId,
      );
    });
    return new Characteristic(native, this.context);
  }

  async write(options: IWriteCharacteristicOptions, withResponse: boolean): Promise<Characteristic> {
    const native = await this.context.runTx(options.transactionId, (mod, txId) => {
      if (typeof options.characteristicIdentifier === 'number') {
        return mod.writeCharacteristic(
          options.characteristicIdentifier,
          options.valueBase64,
          withResponse,
          txId,
        );
      }
      if (typeof options.serviceIdentifier === 'number') {
        return mod.writeCharacteristicForService(
          options.serviceIdentifier,
          options.characteristicUUID,
          options.valueBase64,
          withResponse,
          txId,
        );
      }
      return mod.writeCharacteristicForDevice(
        options.deviceIdentifier ?? '',
        options.serviceUUID ?? '',
        options.characteristicUUID,
        options.valueBase64,
        withResponse,
        txId,
      );
    });
    return new Characteristic(native, this.context);
  }

  monitor(options: IMonitorCharacteristicOptions<Characteristic>): ISubscription {
    const mod = this.context.requireModule();
    const txId = this.context.resolveTransactionId(options.transactionId);
    const subType = isIOS ? null : (options.subscriptionType ?? null);
    let promise: Promise<void>;
    if (typeof options.characteristicIdentifier === 'number') {
      promise = mod.monitorCharacteristic(options.characteristicIdentifier, txId, subType);
    } else if (typeof options.serviceIdentifier === 'number') {
      promise = mod.monitorCharacteristicForService(
        options.serviceIdentifier,
        options.characteristicUUID,
        txId,
        subType,
      );
    } else {
      promise = mod.monitorCharacteristicForDevice(
        options.deviceIdentifier ?? '',
        options.serviceUUID ?? '',
        options.characteristicUUID,
        txId,
        subType,
      );
    }
    return subscribeCharacteristicMonitor(this.context, promise, txId, options.listener);
  }
}
