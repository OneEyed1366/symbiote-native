# @symbiote-native/picker

A SymbioteNative wrapper for `@react-native-picker/picker`.

## Install

```sh
npm install @symbiote-native/picker
cd ios && pod install
```

Rebuild the native application after installing the package.

## Shape

The package contains React, Vue, Svelte, Solid and Angular entries. The native proxy links the upstream Android and iOS sources.

## Use it

```tsx
import { Picker } from '@symbiote-native/picker/react';

<Picker selectedValue={value} onValueChange={setValue}>
  <Picker.Item label="One" value="one" />
</Picker>
```

Use the matching `/vue`, `/svelte`, `/solid` or `/angular` entry for the other adapters.

## API

`Picker` accepts `selectedValue`, `onValueChange` and `Picker.Item` children. See the adapter's exported types for platform-specific props and methods.

## Test it

Run the package tests and verify native autolinking and rendering on iOS and Android after integrating the package into the workspace.
