import type { BleContext } from './ble-context';
import type { IDescriptorRef, IWriteDescriptorOptions } from './ble-types';
import type { IBleModuleInterface, INativeDescriptor } from './BleModule';
import { Descriptor } from './Descriptor';
import type { IDeviceId, IIdentifier, ITransactionId, IUUID } from './TypeDefinition';

export class BleDescriptorClient {
  private readonly context: BleContext;

  constructor(context: BleContext) {
    this.context = context;
  }

  private async mapDescriptors(
    task: (mod: IBleModuleInterface) => Promise<INativeDescriptor[]>,
  ): Promise<Descriptor[]> {
    const list = await this.context.run(task);
    return list.map(native => new Descriptor(native, this.context));
  }

  private async wrapDescriptorTx(
    transactionId: ITransactionId | null | undefined,
    task: (mod: IBleModuleInterface, txId: ITransactionId) => Promise<INativeDescriptor>,
  ): Promise<Descriptor> {
    return new Descriptor(await this.context.runTx(transactionId, task), this.context);
  }

  listForDevice(options: {
    deviceIdentifier: IDeviceId;
    serviceUUID: IUUID;
    characteristicUUID: IUUID;
  }): Promise<Descriptor[]> {
    return this.mapDescriptors(mod =>
      mod.descriptorsForDevice(
        options.deviceIdentifier,
        options.serviceUUID,
        options.characteristicUUID,
      ),
    );
  }

  listForService(serviceIdentifier: IIdentifier, characteristicUUID: IUUID): Promise<Descriptor[]> {
    return this.mapDescriptors(mod =>
      mod.descriptorsForService(serviceIdentifier, characteristicUUID),
    );
  }

  listForCharacteristic(characteristicIdentifier: IIdentifier): Promise<Descriptor[]> {
    return this.mapDescriptors(mod => mod.descriptorsForCharacteristic(characteristicIdentifier));
  }

  read(ref: IDescriptorRef): Promise<Descriptor> {
    return this.wrapDescriptorTx(ref.transactionId, (mod, txId) => {
      if (typeof ref.descriptorIdentifier === 'number') {
        return mod.readDescriptor(ref.descriptorIdentifier, txId);
      }
      if (typeof ref.characteristicIdentifier === 'number') {
        return mod.readDescriptorForCharacteristic(
          ref.characteristicIdentifier,
          ref.descriptorUUID,
          txId,
        );
      }
      if (typeof ref.serviceIdentifier === 'number') {
        return mod.readDescriptorForService(
          ref.serviceIdentifier,
          ref.characteristicUUID ?? '',
          ref.descriptorUUID,
          txId,
        );
      }
      return mod.readDescriptorForDevice(
        ref.deviceIdentifier ?? '',
        ref.serviceUUID ?? '',
        ref.characteristicUUID ?? '',
        ref.descriptorUUID,
        txId,
      );
    });
  }

  write(options: IWriteDescriptorOptions): Promise<Descriptor> {
    return this.wrapDescriptorTx(options.transactionId, (mod, txId) => {
      if (typeof options.descriptorIdentifier === 'number') {
        return mod.writeDescriptor(options.descriptorIdentifier, options.valueBase64, txId);
      }
      if (typeof options.characteristicIdentifier === 'number') {
        return mod.writeDescriptorForCharacteristic(
          options.characteristicIdentifier,
          options.descriptorUUID,
          options.valueBase64,
          txId,
        );
      }
      if (typeof options.serviceIdentifier === 'number') {
        return mod.writeDescriptorForService(
          options.serviceIdentifier,
          options.characteristicUUID ?? '',
          options.descriptorUUID,
          options.valueBase64,
          txId,
        );
      }
      return mod.writeDescriptorForDevice(
        options.deviceIdentifier ?? '',
        options.serviceUUID ?? '',
        options.characteristicUUID ?? '',
        options.descriptorUUID,
        options.valueBase64,
        txId,
      );
    });
  }
}
