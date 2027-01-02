import type { BleContext } from './ble-context';
import type { IMonitorListener } from './ble-types';
import type { IBleModuleInterface, INativeCharacteristic, INativeDescriptor, INativeService } from './BleModule';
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

  private async wrapCharacteristicTx(
    transactionId: ITransactionId | null | undefined,
    task: (mod: IBleModuleInterface, txId: ITransactionId) => Promise<INativeCharacteristic>,
  ): Promise<Characteristic> {
    return new Characteristic(await this.context.runTx(transactionId, task), this.context);
  }

  private async wrapDescriptorTx(
    transactionId: ITransactionId | null | undefined,
    task: (mod: IBleModuleInterface, txId: ITransactionId) => Promise<INativeDescriptor>,
  ): Promise<Descriptor> {
    return new Descriptor(await this.context.runTx(transactionId, task), this.context);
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

  readCharacteristic(
    characteristicUUID: IUUID,
    transactionId?: ITransactionId | null,
  ): Promise<Characteristic> {
    return this.wrapCharacteristicTx(transactionId, (mod, txId) =>
      mod.readCharacteristicForService(this.id, characteristicUUID, txId),
    );
  }

  private writeCharacteristic(
    characteristicUUID: IUUID,
    valueBase64: IBase64,
    withResponse: boolean,
    transactionId?: ITransactionId | null,
  ): Promise<Characteristic> {
    return this.wrapCharacteristicTx(transactionId, (mod, txId) =>
      mod.writeCharacteristicForService(this.id, characteristicUUID, valueBase64, withResponse, txId),
    );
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

  readDescriptorForCharacteristic(
    characteristicUUID: IUUID,
    descriptorUUID: IUUID,
    transactionId?: ITransactionId | null,
  ): Promise<Descriptor> {
    return this.wrapDescriptorTx(transactionId, (mod, txId) =>
      mod.readDescriptorForService(this.id, characteristicUUID, descriptorUUID, txId),
    );
  }

  writeDescriptorForCharacteristic(options: {
    characteristicUUID: IUUID;
    descriptorUUID: IUUID;
    valueBase64: IBase64;
    transactionId?: ITransactionId | null;
  }): Promise<Descriptor> {
    return this.wrapDescriptorTx(options.transactionId, (mod, txId) =>
      mod.writeDescriptorForService(
        this.id,
        options.characteristicUUID,
        options.descriptorUUID,
        options.valueBase64,
        txId,
      ),
    );
  }
}
