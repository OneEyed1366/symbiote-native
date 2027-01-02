import type { BleContext } from './ble-context';
import type { IDescriptorRef, IWriteDescriptorOptions } from './ble-types';
import { Descriptor } from './Descriptor';
import type { IDeviceId, IIdentifier, IUUID } from './TypeDefinition';

export class BleDescriptorClient {
  private readonly context: BleContext;

  constructor(context: BleContext) {
    this.context = context;
  }

  async listForDevice(options: {
    deviceIdentifier: IDeviceId;
    serviceUUID: IUUID;
    characteristicUUID: IUUID;
  }): Promise<Descriptor[]> {
    const list = await this.context.run(mod =>
      mod.descriptorsForDevice(
        options.deviceIdentifier,
        options.serviceUUID,
        options.characteristicUUID,
      ),
    );
    return list.map(native => new Descriptor(native, this.context));
  }

  async listForService(
    serviceIdentifier: IIdentifier,
    characteristicUUID: IUUID,
  ): Promise<Descriptor[]> {
    const list = await this.context.run(mod =>
      mod.descriptorsForService(serviceIdentifier, characteristicUUID),
    );
    return list.map(native => new Descriptor(native, this.context));
  }

  async listForCharacteristic(characteristicIdentifier: IIdentifier): Promise<Descriptor[]> {
    const list = await this.context.run(mod =>
      mod.descriptorsForCharacteristic(characteristicIdentifier),
    );
    return list.map(native => new Descriptor(native, this.context));
  }

  async read(ref: IDescriptorRef): Promise<Descriptor> {
    const native = await this.context.runTx(ref.transactionId, (mod, txId) => {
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
    return new Descriptor(native, this.context);
  }

  async write(options: IWriteDescriptorOptions): Promise<Descriptor> {
    const native = await this.context.runTx(options.transactionId, (mod, txId) => {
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
    return new Descriptor(native, this.context);
  }
}
