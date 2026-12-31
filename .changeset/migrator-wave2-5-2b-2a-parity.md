---
'@symbiote-native/react-migrator': patch
'@symbiote-native/engine': patch
'@symbiote-native/react': patch
'@symbiote-native/solid': patch
'@symbiote-native/svelte': patch
---

Port Wave 2.5, Wave 2b, and Wave 2a packages cleanly across all six targets on iOS and Android:
- Wave 2.5 (5 packages): `react-native-config`, `react-native-image-crop-picker`, `react-native-ble-plx`, `react-native-restart`, `react-native-nfc-manager`.
- Wave 2b (7 packages): `react-native-nitro-image`, `react-native-vision-camera`, `react-native-vision-camera-worklets`, plus 4 latest plugins (`barcode-scanner`, `face-detector`, `mlkit`, `document-scanner-plugin`).
- Wave 2a (3 packages): `@maplibre/maplibre-react-native`, `react-native-maps`, `@rnmapbox/maps` (auto-port).
- All 360/360 matrix rows pass with zero regressions and verified differential runtime probes.
