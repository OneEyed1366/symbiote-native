import type { BleContext } from './ble-context';
import type { IMonitorListener } from './ble-types';
import type { INativeService } from './BleModule';
import { Characteristic, subscribeCharacteristicMonitor } from './Characteristic';
import { Descriptor } from './Descriptor';
import type {
  IBase64,
  ICharacteristicSubscriptionType,
  IDeviceId,
  IIdentifier,
  ISubscription,
  ITransactionId,
  IUUID,
} from './TypeDefinition';
import { isIOS } from './Utils';

export class Service {
  private readonly context: BleContext;
  readonly id: IIdentifier;
  readonly uuid: IUUID;
  readonly deviceID: IDeviceId;
  readonly isPrimary: boolean;

  constructor(nativeService: INativeService, context: BleContext) {
    this.context = context;
    this.id = nativeService.id;
    this.uuid = nativeService.uuid;
    this.deviceID = nativeService.deviceID;
    this.isPrimary = nativeService.isPrimary;
  }

  async characteristics(): Promise<Characteristic[]> {
    const list = await this.context.run(mod => mod.characteristicsForService(this.id));
    return list.map(native => new Characteristic(native, this.context));
  }

  async descriptorsForCharacteristic(characteristicUUID: IUUID): Promise<Descriptor[]> {
    const list = await this.context.run(mod =>
      mod.descriptorsForService(this.id, characteristicUUID),
    );
    return list.map(native => new Descriptor(native, this.context));
  }

  async readCharacteristic(
    characteristicUUID: IUUID,
    transactionId?: ITransactionId | null,
  ): Promise<Characteristic> {
    const native = await this.context.runTx(transactionId, (mod, txId) =>
      mod.readCharacteristicForService(this.id, characteristicUUID, txId),
    );
    return new Characteristic(native, this.context);
  }

  private async writeCharacteristic(
    characteristicUUID: IUUID,
    valueBase64: IBase64,
    withResponse: boolean,
    transactionId?: ITransactionId | null,
  ): Promise<Characteristic> {
    const native = await this.context.runTx(transactionId, (mod, txId) =>
      mod.writeCharacteristicForService(this.id, characteristicUUID, valueBase64, withResponse, txId),
    );
    return new Characteristic(native, this.context);
  }

  writeCharacteristicWithResponse(
    characteristicUUID: IUUID,
    valueBase64: IBase64,
    transactionId?: ITransactionId | null,
  ): Promise<Characteristic> {
    return this.writeCharacteristic(characteristicUUID, valueBase64, true, transactionId);
  }

  writeCharacteristicWithoutResponse(
    characteristicUUID: IUUID,
    valueBase64: IBase64,
    transactionId?: ITransactionId | null,
  ): Promise<Characteristic> {
    return this.writeCharacteristic(characteristicUUID, valueBase64, false, transactionId);
  }

  monitorCharacteristic(
    characteristicUUID: IUUID,
    listener: IMonitorListener<Characteristic>,
    transactionId?: ITransactionId | null,
    subscriptionType?: ICharacteristicSubscriptionType | null,
  ): ISubscription {
    const mod = this.context.requireModule();
    const txId = this.context.resolveTransactionId(transactionId);
    const promise = mod.monitorCharacteristicForService(
      this.id,
      characteristicUUID,
      txId,
      isIOS ? null : (subscriptionType ?? null),
    );
    return subscribeCharacteristicMonitor(this.context, promise, txId, listener);
  }

  async readDescriptorForCharacteristic(
    characteristicUUID: IUUID,
    descriptorUUID: IUUID,
    transactionId?: ITransactionId | null,
  ): Promise<Descriptor> {
    const native = await this.context.runTx(transactionId, (mod, txId) =>
      mod.readDescriptorForService(this.id, characteristicUUID, descriptorUUID, txId),
    );
    return new Descriptor(native, this.context);
  }

  async writeDescriptorForCharacteristic(
    options: {
      characteristicUUID: IUUID;
      descriptorUUID: IUUID;
      valueBase64: IBase64;
      transactionId?: ITransactionId | null;
    },
  ): Promise<Descriptor> {
    const native = await this.context.runTx(options.transactionId, (mod, txId) =>
      mod.writeDescriptorForService(
        this.id,
        options.characteristicUUID,
        options.descriptorUUID,
        options.valueBase64,
        txId,
      ),
    );
    return new Descriptor(native, this.context);
  }
}
