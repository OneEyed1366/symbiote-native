import { BleError, BleErrorCode, BleErrorCodeMessage, parseBleError } from './BleError';
import type { IBleErrorCodeMessageMapping } from './BleError';
import { EventEmitter, getBleModule } from './BleModule';
import type { IBleModuleInterface } from './BleModule';
import type { ISubscription, ITransactionId } from './TypeDefinition';

const MODULE_UNAVAILABLE_REASON = 'BlePlx native module is not available';

export class BleContext {
  readonly errorMapping: IBleErrorCodeMessageMapping;
  readonly eventEmitter: InstanceType<typeof EventEmitter>;
  private uniqueId = 0;
  private readonly activePromises = new Map<string, (error: BleError) => void>();
  private readonly activeSubscriptions = new Map<string, ISubscription>();

  constructor(errorMapping?: IBleErrorCodeMessageMapping) {
    this.errorMapping = errorMapping ?? BleErrorCodeMessage;
    const mod = getBleModule();
    this.eventEmitter = new EventEmitter(mod ?? undefined);
  }

  requireModule(): IBleModuleInterface {
    const mod = getBleModule();
    if (!mod) {
      throw new BleError(
        {
          errorCode: BleErrorCode.BluetoothUnsupported,
          attErrorCode: null,
          iosErrorCode: null,
          androidErrorCode: null,
          reason: MODULE_UNAVAILABLE_REASON,
        },
        this.errorMapping,
      );
    }
    return mod;
  }

  nextUniqueID(): ITransactionId {
    this.uniqueId += 1;
    return String(this.uniqueId);
  }

  resolveTransactionId(transactionId?: ITransactionId | null): ITransactionId {
    return transactionId || this.nextUniqueID();
  }

  parseError(message: string): BleError {
    return parseBleError(message, this.errorMapping);
  }

  createDestroyedError(): BleError {
    return new BleError(
      {
        errorCode: BleErrorCode.BluetoothManagerDestroyed,
        attErrorCode: null,
        iosErrorCode: null,
        androidErrorCode: null,
        reason: null,
      },
      this.errorMapping,
    );
  }

  async callPromise<T>(promise: Promise<T>): Promise<T> {
    const id = this.nextUniqueID();
    const destroyPromise = new Promise<never>((_, reject) => {
      this.activePromises.set(id, reject);
    });
    try {
      return await Promise.race([destroyPromise, promise]);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      throw this.parseError(message);
    } finally {
      this.activePromises.delete(id);
    }
  }

  runTx<T>(
    transactionId: ITransactionId | null | undefined,
    task: (mod: IBleModuleInterface, txId: ITransactionId) => Promise<T>,
  ): Promise<T> {
    const mod = this.requireModule();
    const txId = this.resolveTransactionId(transactionId);
    return this.callPromise(task(mod, txId));
  }

  run<T>(task: (mod: IBleModuleInterface) => Promise<T>): Promise<T> {
    const mod = this.requireModule();
    return this.callPromise(task(mod));
  }

  trackSubscription(rawSubscription: ISubscription, onRemove?: () => void): ISubscription {
    const id = this.nextUniqueID();
    const wrapped: ISubscription = {
      remove: () => {
        if (!this.activeSubscriptions.has(id)) {
          return;
        }
        onRemove?.();
        this.activeSubscriptions.delete(id);
        rawSubscription.remove();
      },
    };
    this.activeSubscriptions.set(id, wrapped);
    return wrapped;
  }

  cancelTransaction(transactionId: ITransactionId): void {
    const mod = getBleModule();
    if (!mod) {
      return;
    }
    void this.callPromise(mod.cancelTransaction(transactionId));
  }

  destroyAll(): void {
    for (const subscription of this.activeSubscriptions.values()) {
      subscription.remove();
    }
    const destroyedError = this.createDestroyedError();
    for (const reject of this.activePromises.values()) {
      reject(destroyedError);
    }
    this.activePromises.clear();
  }
}
