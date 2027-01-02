export type INativePackageLayerName =
  | 'ble-plx'
  | 'config'
  | 'datetimepicker'
  | 'image-crop-picker'
  | 'lottie'
  | 'nfc-manager'
  | 'pager-view'
  | 'picker'
  | 'restart'
  | 'safe-area-context'
  | 'svg'
  | 'vector-icons'
  | 'webview';

export type INativePackageLayer = {
  readonly id: INativePackageLayerName;
  readonly label: string;
  readonly symbiotePackage: string;
};

export const NATIVE_PACKAGE_LAYERS: readonly INativePackageLayer[] = [
  {
    id: 'ble-plx',
    label: 'BLE PLX',
    symbiotePackage: '@symbiote-native/ble-plx',
  },
  {
    id: 'config',
    label: 'Config',
    symbiotePackage: '@symbiote-native/config',
  },
  {
    id: 'datetimepicker',
    label: 'DateTimePicker',
    symbiotePackage: '@symbiote-native/datetimepicker',
  },
  {
    id: 'image-crop-picker',
    label: 'Image crop picker',
    symbiotePackage: '@symbiote-native/image-crop-picker',
  },
  { id: 'lottie', label: 'Lottie', symbiotePackage: '@symbiote-native/lottie' },
  {
    id: 'nfc-manager',
    label: 'NFC Manager',
    symbiotePackage: '@symbiote-native/nfc-manager',
  },
  {
    id: 'pager-view',
    label: 'PagerView',
    symbiotePackage: '@symbiote-native/pager-view',
  },
  { id: 'picker', label: 'Picker', symbiotePackage: '@symbiote-native/picker' },
  {
    id: 'restart',
    label: 'Restart',
    symbiotePackage: '@symbiote-native/restart',
  },
  {
    id: 'safe-area-context',
    label: 'Safe area context',
    symbiotePackage: '@symbiote-native/safe-area-context',
  },
  { id: 'svg', label: 'SVG', symbiotePackage: '@symbiote-native/svg' },
  {
    id: 'vector-icons',
    label: 'Vector icons',
    symbiotePackage: '@symbiote-native/vector-icons',
  },
  {
    id: 'webview',
    label: 'WebView',
    symbiotePackage: '@symbiote-native/webview',
  },
];

const NATIVE_PACKAGE_LAYER_IDS: ReadonlySet<string> = new Set(
  NATIVE_PACKAGE_LAYERS.map(layer => layer.id),
);

export function isNativePackageLayerName(
  value: string,
): value is INativePackageLayerName {
  return NATIVE_PACKAGE_LAYER_IDS.has(value);
}
