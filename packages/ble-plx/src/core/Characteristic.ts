import type { BleContext } from './ble-context';
import type { IMonitorListener } from './ble-types';
import type { INativeCharacteristic } from './BleModule';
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

export function subscribeCharacteristicMonitor(
  context: BleContext,
  monitorPromise: Promise<void>,
  transactionId: ITransactionId,
  listener: IMonitorListener<Characteristic>,
): ISubscription {
  const mod = context.requireModule();
  const monitorListener = (
    payload: [string | null | undefined, INativeCharacteristic, ITransactionId],
  ) => {
    const [error, nativeChar, msgTransactionId] = payload;
    if (transactionId !== msgTransactionId) {
      return;
    }
    if (error) {
      listener(context.parseError(error), null);
      return;
    }
    listener(null, new Characteristic(nativeChar, context));
  };
  const raw = context.eventEmitter.addListener(mod.ReadEvent, monitorListener);
  const tracked = context.trackSubscription(raw);
  void context.callPromise(monitorPromise).then(
    () => tracked.remove(),
    (error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      listener(context.parseError(message), null);
      tracked.remove();
    },
  );
  return {
    remove: () => {
      context.cancelTransaction(transactionId);
      tracked.remove();
    },
  };
}

export class Characteristic {
  private readonly context: BleContext;
  readonly id: IIdentifier;
  readonly uuid: IUUID;
  readonly serviceID: IIdentifier;
  readonly serviceUUID: IUUID;
  readonly deviceID: IDeviceId;
  readonly isReadable: boolean;
  readonly isWritableWithResponse: boolean;
  readonly isWritableWithoutResponse: boolean;
  readonly isNotifiable: boolean;
  readonly isNotifying: boolean;
  readonly isIndicatable: boolean;
  readonly value: IBase64 | null;

  constructor(nativeCharacteristic: INativeCharacteristic, context: BleContext) {
    this.context = context;
    this.id = nativeCharacteristic.id;
    this.uuid = nativeCharacteristic.uuid;
    this.serviceID = nativeCharacteristic.serviceID;
    this.serviceUUID = nativeCharacteristic.serviceUUID;
    this.deviceID = nativeCharacteristic.deviceID;
    this.isReadable = nativeCharacteristic.isReadable;
    this.isWritableWithResponse = nativeCharacteristic.isWritableWithResponse;
    this.isWritableWithoutResponse = nativeCharacteristic.isWritableWithoutResponse;
    this.isNotifiable = nativeCharacteristic.isNotifiable;
    this.isNotifying = nativeCharacteristic.isNotifying;
    this.isIndicatable = nativeCharacteristic.isIndicatable;
    this.value = nativeCharacteristic.value;
  }

  async descriptors(): Promise<Descriptor[]> {
    const list = await this.context.run(mod => mod.descriptorsForCharacteristic(this.id));
    return list.map(native => new Descriptor(native, this.context));
  }

  async read(transactionId?: ITransactionId | null): Promise<Characteristic> {
    const native = await this.context.runTx(transactionId, (mod, txId) =>
      mod.readCharacteristic(this.id, txId),
    );
    return new Characteristic(native, this.context);
  }

  private async write(
    valueBase64: IBase64,
    withResponse: boolean,
    transactionId?: ITransactionId | null,
  ): Promise<Characteristic> {
    const native = await this.context.runTx(transactionId, (mod, txId) =>
      mod.writeCharacteristic(this.id, valueBase64, withResponse, txId),
    );
    return new Characteristic(native, this.context);
  }

  writeWithResponse(
    valueBase64: IBase64,
    transactionId?: ITransactionId | null,
  ): Promise<Characteristic> {
    return this.write(valueBase64, true, transactionId);
  }

  writeWithoutResponse(
    valueBase64: IBase64,
    transactionId?: ITransactionId | null,
  ): Promise<Characteristic> {
    return this.write(valueBase64, false, transactionId);
  }

  monitor(
    listener: IMonitorListener<Characteristic>,
    transactionId?: ITransactionId | null,
    subscriptionType?: ICharacteristicSubscriptionType | null,
  ): ISubscription {
    const mod = this.context.requireModule();
    const txId = this.context.resolveTransactionId(transactionId);
    const promise = mod.monitorCharacteristic(
      this.id,
      txId,
      isIOS ? null : (subscriptionType ?? null),
    );
    return subscribeCharacteristicMonitor(this.context, promise, txId, listener);
  }

  async readDescriptor(
    descriptorUUID: IUUID,
    transactionId?: ITransactionId | null,
  ): Promise<Descriptor> {
    const native = await this.context.runTx(transactionId, (mod, txId) =>
      mod.readDescriptorForCharacteristic(this.id, descriptorUUID, txId),
    );
    return new Descriptor(native, this.context);
  }

  async writeDescriptor(
    descriptorUUID: IUUID,
    valueBase64: IBase64,
    transactionId?: ITransactionId | null,
  ): Promise<Descriptor> {
    const native = await this.context.runTx(transactionId, (mod, txId) =>
      mod.writeDescriptorForCharacteristic(this.id, descriptorUUID, valueBase64, txId),
    );
    return new Descriptor(native, this.context);
  }
}
