import { BleCharacteristicClient } from './ble-characteristic-client';
import { BleContext } from './ble-context';
import { BleDescriptorClient } from './ble-descriptor-client';
import { BleDeviceClient } from './ble-device-client';
import type { IScanListener } from './ble-types';
import type { INativeBleRestoredState, INativeDevice } from './BleModule';
import { Device } from './Device';
import type {
  IBleErrorCodeMessageMapping,
  ILogLevelValue,
  IScanOptions,
  IStateValue,
  ISubscription,
  ITransactionId,
  IUUID,
} from './TypeDefinition';

export type IBleRestoredState = {
  connectedPeripherals: Device[];
};

export type IBleManagerOptions = {
  restoreStateIdentifier?: string;
  restoreStateFunction?: (restoredState: IBleRestoredState | null | undefined) => void;
  errorCodesToMessagesMapping?: IBleErrorCodeMessageMapping;
};

const ENABLE_DISABLE_DEPRECATED_MESSAGE =
  'react-native-ble-plx: The enable and disable feature is no longer supported on Android SDK 31+';

export class BleManager {
  static sharedInstance: BleManager | null = null;
  readonly devices: BleDeviceClient;
  readonly characteristics: BleCharacteristicClient;
  readonly descriptors: BleDescriptorClient;
  private readonly context: BleContext;
  private scanSubscription: ISubscription | null = null;

  constructor(options: IBleManagerOptions = {}) {
    if (BleManager.sharedInstance !== null) {
      this.context = BleManager.sharedInstance.context;
      this.devices = BleManager.sharedInstance.devices;
      this.characteristics = BleManager.sharedInstance.characteristics;
      this.descriptors = BleManager.sharedInstance.descriptors;
      return BleManager.sharedInstance;
    }
    this.context = new BleContext(options.errorCodesToMessagesMapping);
    this.devices = new BleDeviceClient(this.context);
    this.characteristics = new BleCharacteristicClient(this.context);
    this.descriptors = new BleDescriptorClient(this.context);

    const mod = this.context.requireModule();
    const restoreStateFunction = options.restoreStateFunction;
    if (restoreStateFunction && options.restoreStateIdentifier) {
      const raw = this.context.eventEmitter.addListener(
        mod.RestoreStateEvent,
        (nativeRestoredState: INativeBleRestoredState | null | undefined) => {
          if (!nativeRestoredState) {
            restoreStateFunction(null);
            return;
          }
          restoreStateFunction({
            connectedPeripherals: nativeRestoredState.connectedPeripherals.map(
              nativeDevice => new Device(nativeDevice, this.context),
            ),
          });
        },
      );
      this.context.trackSubscription(raw);
    }
    mod.createClient(options.restoreStateIdentifier ?? null);
    BleManager.sharedInstance = this;
  }

  async destroy(): Promise<void> {
    const mod = this.context.requireModule();
    const response = await this.context.callPromise(mod.destroyClient());
    if (this.scanSubscription) {
      this.scanSubscription.remove();
      this.scanSubscription = null;
    }
    this.context.destroyAll();
    BleManager.sharedInstance = null;
    return response;
  }

  setLogLevel(logLevel: ILogLevelValue): Promise<ILogLevelValue | void> {
    return this.context.run(mod => mod.setLogLevel(logLevel));
  }

  logLevel(): Promise<ILogLevelValue> {
    return this.context.run(mod => mod.logLevel());
  }

  cancelTransaction(transactionId: ITransactionId): void {
    this.context.cancelTransaction(transactionId);
  }

  async enable(transactionId?: ITransactionId | null): Promise<BleManager> {
    await this.context.runTx(transactionId, (mod, txId) => mod.enable(txId));
    return this;
  }

  async disable(transactionId?: ITransactionId | null): Promise<BleManager> {
    console.warn(ENABLE_DISABLE_DEPRECATED_MESSAGE);
    await this.context.runTx(transactionId, (mod, txId) => mod.disable(txId));
    return this;
  }

  state(): Promise<IStateValue> {
    return this.context.run(mod => mod.state());
  }

  onStateChange(
    listener: (newState: IStateValue) => void,
    emitCurrentState = false,
  ): ISubscription {
    const mod = this.context.requireModule();
    const raw = this.context.eventEmitter.addListener(mod.StateChangeEvent, listener);
    let cancelled = false;
    if (emitCurrentState) {
      void this.state().then(currentState => {
        if (!cancelled) {
          listener(currentState);
        }
      });
    }
    return this.context.trackSubscription(raw, () => {
      cancelled = true;
    });
  }

  async startDeviceScan(
    UUIDs: IUUID[] | null | undefined,
    options: IScanOptions | null | undefined,
    listener: IScanListener<Device>,
  ): Promise<void> {
    const mod = this.context.requireModule();
    const scanListener = (payload: [string | null | undefined, INativeDevice | null | undefined]) => {
      const [error, nativeDevice] = payload;
      void listener(
        error ? this.context.parseError(error) : null,
        nativeDevice ? new Device(nativeDevice, this.context) : null,
      );
    };
    this.scanSubscription = this.context.eventEmitter.addListener(mod.ScanEvent, scanListener);
    return this.context.callPromise(mod.startDeviceScan(UUIDs ?? null, options ?? null));
  }

  stopDeviceScan(): Promise<void> {
    if (this.scanSubscription) {
      this.scanSubscription.remove();
      this.scanSubscription = null;
    }
    return this.context.run(mod => mod.stopDeviceScan());
  }
}
