import { Platform } from '@symbiote-native/engine';
import type { IEventSubscription } from '@symbiote-native/engine';
import {
  NativeNfcManager,
  NfcManagerEmitter,
  callNative,
} from './NativeNfcManager';
import { NdefHandler, NdefStatus } from './NfcTech/NdefHandler';
import { NfcAHandler } from './NfcTech/NfcAHandler';
import { NfcVHandler } from './NfcTech/NfcVHandler';
import { IsoDepHandler } from './NfcTech/IsoDepHandler';
import {
  handleNativeException,
  buildNfcExceptionIOS,
  UserCancel,
} from './NfcError';

const NfcEvents = {
  DiscoverTag: 'NfcManagerDiscoverTag',
  DiscoverBackgroundTag: 'NfcManagerDiscoverBackgroundTag',
  SessionClosed: 'NfcManagerSessionClosed',
  StateChanged: 'NfcManagerStateChanged',
} as const;

const NfcTech = {
  Ndef: 'Ndef',
  NfcA: 'NfcA',
  NfcB: 'NfcB',
  NfcF: 'NfcF',
  NfcV: 'NfcV',
  IsoDep: 'IsoDep',
  MifareClassic: 'MifareClassic',
  MifareUltralight: 'MifareUltralight',
  MifareIOS: 'mifare',
  Iso15693IOS: 'iso15693',
  FelicaIOS: 'felica',
  NdefFormatable: 'NdefFormatable',
} as const;

const DEFAULT_REGISTER_TAG_EVENT_OPTIONS = {
  alertMessage: 'Please tap NFC tags',
  invalidateAfterFirstRead: false,
  isReaderModeEnabled: false,
  readerModeFlags: 0,
  readerModeDelay: 250,
} as const;

const ALL_NFC_EVENTS: readonly INfcEventName[] = Object.values(NfcEvents);

type INfcEventName = (typeof NfcEvents)[keyof typeof NfcEvents];
type IRegisterTagEventOptions = Partial<
  typeof DEFAULT_REGISTER_TAG_EVENT_OPTIONS
>;
type IWriteNdefOptions = {
  reconnectAfterWrite?: boolean;
};
export type IGetTagOptions = {
  readNdef?: boolean;
};
type IClientEventCallback = ((payload: unknown) => void) | null;
type INativeSubscriptionMap = Partial<Record<INfcEventName, IEventSubscription>>;
type IClientListenerMap = Partial<Record<INfcEventName, IClientEventCallback>>;

class NfcEventBridge {
  _subscriptions: INativeSubscriptionMap = {};
  _clientListeners: IClientListenerMap = {};

  constructor() {
    this._subscribeNativeEvents();
  }

  setEventListener(name: INfcEventName, callback: IClientEventCallback): void {
    if (!ALL_NFC_EVENTS.includes(name)) {
      throw new Error('no such event');
    }
    this._clientListeners[name] = callback;
  }

  _onDiscoverTag = (tag: unknown): void => {
    this._clientListeners[NfcEvents.DiscoverTag]?.(tag);
  };

  _onDiscoverBackgroundTag = (tag: unknown): void => {
    this._clientListeners[NfcEvents.DiscoverBackgroundTag]?.(tag);
  };

  _onSessionClosedIOS = (payload: unknown): void => {
    const callback = this._clientListeners[NfcEvents.SessionClosed];
    if (!callback) {
      return;
    }
    const resp = payload as { error: string };
    const error = buildNfcExceptionIOS(resp.error);
    callback(error instanceof UserCancel ? null : error);
  };

  _onStateChangedAndroid = (state: unknown): void => {
    this._clientListeners[NfcEvents.StateChanged]?.(state);
  };

  _subscribeNativeEvents = (): void => {
    this._subscriptions = {};
    this._clientListeners = {};
    this._subscriptions[NfcEvents.DiscoverTag] = NfcManagerEmitter.addListener(
      NfcEvents.DiscoverTag,
      this._onDiscoverTag,
    );
    this._subscriptions[NfcEvents.DiscoverBackgroundTag] =
      NfcManagerEmitter.addListener(
        NfcEvents.DiscoverBackgroundTag,
        this._onDiscoverBackgroundTag,
      );
    if (Platform.OS === 'ios') {
      this._subscriptions[NfcEvents.SessionClosed] =
        NfcManagerEmitter.addListener(
          NfcEvents.SessionClosed,
          this._onSessionClosedIOS,
        );
    }
    if (Platform.OS === 'android') {
      this._subscriptions[NfcEvents.StateChanged] =
        NfcManagerEmitter.addListener(
          NfcEvents.StateChanged,
          this._onStateChangedAndroid,
        );
    }
  };
}

class NfcManagerHandlers extends NfcEventBridge {
  _ndefHandler: NdefHandler | null = null;
  _nfcAHandler: NfcAHandler | null = null;
  _nfcVHandler: NfcVHandler | null = null;
  _isoDepHandler: IsoDepHandler | null = null;

  get ndefHandler(): NdefHandler {
    this._ndefHandler ||= new NdefHandler();
    return this._ndefHandler;
  }

  get nfcAHandler(): NfcAHandler {
    this._nfcAHandler ||= new NfcAHandler();
    return this._nfcAHandler;
  }

  get nfcVHandler(): NfcVHandler {
    this._nfcVHandler ||= new NfcVHandler();
    return this._nfcVHandler;
  }

  get isoDepHandler(): IsoDepHandler {
    this._isoDepHandler ||= new IsoDepHandler();
    return this._isoDepHandler;
  }

  get MIFARE_BLOCK_SIZE(): number {
    return NativeNfcManager.MIFARE_BLOCK_SIZE as unknown as number;
  }

  get MIFARE_ULTRALIGHT_PAGE_SIZE(): number {
    return NativeNfcManager.MIFARE_ULTRALIGHT_PAGE_SIZE as unknown as number;
  }

  get MIFARE_ULTRALIGHT_TYPE(): number {
    return NativeNfcManager.MIFARE_ULTRALIGHT_TYPE as unknown as number;
  }

  get MIFARE_ULTRALIGHT_TYPE_C(): number {
    return NativeNfcManager.MIFARE_ULTRALIGHT_TYPE_C as unknown as number;
  }

  get MIFARE_ULTRALIGHT_TYPE_UNKNOWN(): number {
    return NativeNfcManager.MIFARE_ULTRALIGHT_TYPE_UNKNOWN as unknown as number;
  }
}

class NfcManagerBase extends NfcManagerHandlers {
  async start(): Promise<unknown> {
    return handleNativeException(callNative('start'));
  }

  async isSupported(tech = ''): Promise<unknown> {
    return handleNativeException(callNative('isSupported', [tech]));
  }

  async registerTagEvent(
    options: IRegisterTagEventOptions = {},
  ): Promise<unknown> {
    const optionsWithDefault = {
      ...DEFAULT_REGISTER_TAG_EVENT_OPTIONS,
      ...options,
    };
    return handleNativeException(
      callNative('registerTagEvent', [optionsWithDefault]),
    );
  }

  async unregisterTagEvent(): Promise<unknown> {
    return handleNativeException(callNative('unregisterTagEvent'));
  }

  async getTag(options: IGetTagOptions = {}): Promise<unknown> {
    return handleNativeException(
      callNative('getTag', [options.readNdef ?? true]),
    );
  }

  async writeNdefMessage(
    bytes: number[],
    options: IWriteNdefOptions = {},
  ): Promise<unknown> {
    return this.ndefHandler.writeNdefMessage(bytes, options);
  }

  async getNdefMessage(): Promise<unknown> {
    return this.ndefHandler.getNdefMessage();
  }

  requestTechnology(
    _tech: string | string[],
    _options?: Record<string, unknown>,
  ): Promise<unknown> {
    return Promise.reject(new Error('not implemented'));
  }

  cancelTechnologyRequest(
    _options?: Record<string, unknown>,
  ): Promise<unknown> {
    return Promise.reject(new Error('not implemented'));
  }

  getBackgroundTag(): Promise<unknown> {
    return Promise.reject(new Error('not implemented'));
  }

  clearBackgroundTag(): Promise<unknown> {
    return Promise.reject(new Error('not implemented'));
  }

  setAlertMessage(_alertMessage: string): Promise<unknown> {
    return Promise.resolve();
  }
}

export {
  NfcTech,
  NfcEvents,
  NfcManagerBase,
  NdefStatus,
  DEFAULT_REGISTER_TAG_EVENT_OPTIONS,
};
