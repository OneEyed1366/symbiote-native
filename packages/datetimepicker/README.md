# @symbiote-native/datetimepicker

A Symbiote wrapper for `@react-native-community/datetimepicker`.

## Install

Install `@symbiote-native/datetimepicker` in your app and rebuild its native project so React Native autolinking includes the picker. On iOS, run `pod install` after installing the package.

## Shape

The package shares picker types, validation and native module specs in `core`; framework entries provide React, Vue, Svelte, Solid and Angular components. The package proxies the native iOS and Android sources.

## Use it

```tsx
import DateTimePicker from '@symbiote-native/datetimepicker/react';

<DateTimePicker value={new Date()} onValueChange={(_event, date) => console.log(date)} />
```

Import the matching `/vue`, `/svelte`, `/solid` or `/angular` entry for the other frameworks.

## API

The picker accepts `value`, `onValueChange`, `onDismiss`, date bounds and platform-specific display options. Android also exposes `DateTimePickerAndroid` for the imperative dialog API. Refer to the upstream datetimepicker documentation for platform-specific options.

## Test it

From the workspace root, run `pnpm --filter @symbiote-native/datetimepicker test` and `pnpm --filter @symbiote-native/datetimepicker typecheck`. Native autolinking and rendering also require an iOS or Android app build.
