import type { BleContext } from './ble-context';
import type { INativeDescriptor } from './BleModule';
import type {
  IBase64,
  IDeviceId,
  IIdentifier,
  ITransactionId,
  IUUID,
} from './TypeDefinition';

export class Descriptor {
  private readonly context: BleContext;
  readonly id: IIdentifier;
  readonly uuid: IUUID;
  readonly characteristicID: IIdentifier;
  readonly characteristicUUID: IUUID;
  readonly serviceID: IIdentifier;
  readonly serviceUUID: IUUID;
  readonly deviceID: IDeviceId;
  readonly value: IBase64 | null;

  constructor(nativeDescriptor: INativeDescriptor, context: BleContext) {
    this.context = context;
    this.id = nativeDescriptor.id;
    this.uuid = nativeDescriptor.uuid;
    this.characteristicID = nativeDescriptor.characteristicID;
    this.characteristicUUID = nativeDescriptor.characteristicUUID;
    this.serviceID = nativeDescriptor.serviceID;
    this.serviceUUID = nativeDescriptor.serviceUUID;
    this.deviceID = nativeDescriptor.deviceID;
    this.value = nativeDescriptor.value;
  }

  async read(transactionId?: ITransactionId | null): Promise<Descriptor> {
    const native = await this.context.runTx(transactionId, (mod, txId) =>
      mod.readDescriptor(this.id, txId),
    );
    return new Descriptor(native, this.context);
  }

  async write(valueBase64: IBase64, transactionId?: ITransactionId | null): Promise<Descriptor> {
    const native = await this.context.runTx(transactionId, (mod, txId) =>
      mod.writeDescriptor(this.id, valueBase64, txId),
    );
    return new Descriptor(native, this.context);
  }
}
