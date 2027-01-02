import type { Device } from './Device';
import type { IBleErrorCodeMessageMapping, IBleErrorCodeValue } from './BleError';

export type { IBleErrorCodeMessageMapping, IBleErrorCodeValue };

export type IDeviceId = string;
export type IIdentifier = number;
export type IUUID = string;
export type IBase64 = string;
export type ITransactionId = string;
export type ICharacteristicSubscriptionType = 'notification' | 'indication';
export type IRefreshGattMoment = 'OnConnected';

export type ISubscription = {
  remove(): void;
};

export type IBleRestoredState = {
  connectedPeripherals: Device[];
};

export type IBleManagerOptions = {
  restoreStateIdentifier?: string;
  restoreStateFunction?: (restoredState: IBleRestoredState | null | undefined) => void;
  errorCodesToMessagesMapping?: IBleErrorCodeMessageMapping;
};

export const ScanMode = {
  Opportunistic: -1,
  LowPower: 0,
  Balanced: 1,
  LowLatency: 2,
} as const;

export type IScanModeValue = (typeof ScanMode)[keyof typeof ScanMode];

export const ScanCallbackType = {
  AllMatches: 1,
  FirstMatch: 2,
  MatchLost: 4,
} as const;

export type IScanCallbackTypeValue = (typeof ScanCallbackType)[keyof typeof ScanCallbackType];

export type IScanOptions = {
  allowDuplicates?: boolean;
  scanMode?: IScanModeValue;
  callbackType?: IScanCallbackTypeValue;
  legacyScan?: boolean;
};

export type IConnectionOptions = {
  autoConnect?: boolean;
  requestMTU?: number;
  refreshGatt?: IRefreshGattMoment;
  timeout?: number;
};

export const State = {
  Unknown: 'Unknown',
  Resetting: 'Resetting',
  Unsupported: 'Unsupported',
  Unauthorized: 'Unauthorized',
  PoweredOff: 'PoweredOff',
  PoweredOn: 'PoweredOn',
} as const;

export type IStateValue = (typeof State)[keyof typeof State];

export const LogLevel = {
  None: 'None',
  Verbose: 'Verbose',
  Debug: 'Debug',
  Info: 'Info',
  Warning: 'Warning',
  Error: 'Error',
} as const;

export type ILogLevelValue = (typeof LogLevel)[keyof typeof LogLevel];

export const ConnectionPriority = {
  Balanced: 0,
  High: 1,
  LowPower: 2,
} as const;

export type IConnectionPriorityValue =
  (typeof ConnectionPriority)[keyof typeof ConnectionPriority];
