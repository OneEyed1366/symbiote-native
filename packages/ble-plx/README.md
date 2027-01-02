# @symbiote-native/ble-plx

Framework-agnostic SymbioteNative wrapper for `react-native-ble-plx`.

## Install

```bash
npm install @symbiote-native/ble-plx
```

## Required one-time step: native autolinking wiring

Rebuild native projects (`pod install` on iOS, Gradle sync on Android) after installing.

## Shape

Shared runtime lives in `src/core/` and is re-exported verbatim from `./react`, `./vue`, `./svelte`, `./solid`, and `./angular`.
To keep every client cohesive and options-driven, `BleManager` splits operations across:

- `manager.devices` (`BleDeviceClient`)
- `manager.characteristics` (`BleCharacteristicClient`)
- `manager.descriptors` (`BleDescriptorClient`)

## Use it

```ts
import { BleManager } from '@symbiote-native/ble-plx';

const manager = new BleManager();
await manager.state();
```

## API

### `BleManager`

| Member | Description |
| --- | --- |
| `devices` | Device connection, RSSI, MTU, priority, and service discovery client |
| `characteristics` | Characteristic list, read, write, and monitor client |
| `descriptors` | Descriptor list, read, and write client |
| `state()` | Current Bluetooth adapter state |
| `onStateChange(listener, emitCurrentState?)` | Subscribes to adapter state changes |
| `startDeviceScan(UUIDs, options, listener)` | Starts scanning for nearby peripherals |
| `stopDeviceScan()` | Stops an active scan |
| `destroy()` | Cancels active operations and destroys the native client |

## Test it

```bash
pnpm --filter @symbiote-native/ble-plx test
```
