# `@symbiote-native/nfc-manager`

SymbioteNative wrapper for [`react-native-nfc-manager`](https://github.com/revtel/react-native-nfc-manager), exposing NFC tag reading, writing, NDEF helpers, and platform-specific tech handlers across all five adapters (`react`, `vue`, `svelte`, `solid`, `angular`).

## Install

```sh
npx @symbiote-native/cli add nfc-manager
```

Or add the dependency manually:

```sh
npm install @symbiote-native/nfc-manager
```

## Required one-time step: native autolinking wiring

Rebuild the native app after installing so iOS CocoaPods (`symbiote-nfc-manager.podspec` with weak-linked `CoreNFC`) and Android Gradle (`react-native.config.cjs`) link `react-native-nfc-manager`.

On iOS, add `NFCReaderUsageDescription` to `Info.plist` and enable the Near Field Communication Tag Reading capability in Xcode.

## Shape

- `src/core/`: shared TurboModule wrapper (`NfcManagerBase`, `NfcManagerIOS`, `NfcManagerAndroid`), error classes, `NfcTech/*` handlers, and `ndef-lib`.
- `src/{react,vue,svelte,solid,angular}/index.ts`: thin adapter barrels re-exporting `../core/index`.

## Use it

```ts
import NfcManager, { NfcTech, Ndef } from '@symbiote-native/nfc-manager/react';

await NfcManager.start();
await NfcManager.requestTechnology(NfcTech.Ndef);
const tag = await NfcManager.getTag();
await NfcManager.cancelTechnologyRequest();
```

Swap `/react` for `/vue`, `/svelte`, `/solid`, or `/angular`.

## API

- Default export: platform `NfcManagerIOS` or `NfcManagerAndroid` instance.
- Named exports: `NfcTech`, `NfcEvents`, `NfcAdapter`, `Nfc15693RequestFlagIOS`, `Nfc15693ResponseFlagIOS`, `Ndef`, `NdefStatus`, `NfcError`, `NfcErrorIOS`.
- Type exports: `IGetTagOptions`.

## Test it

```sh
pnpm --filter @symbiote-native/nfc-manager test
pnpm --filter @symbiote-native/nfc-manager typecheck
pnpm --filter @symbiote-native/nfc-manager ng:build
pnpm --filter @symbiote-native/nfc-manager lint
```
