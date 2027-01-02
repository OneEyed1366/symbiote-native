# @symbiote-native/vector-icons

## Install

Install `@symbiote-native/vector-icons` in a SymbioteNative app and rebuild the native project to autolink its iOS and Android code.

## Shape

Shared code lives in `core`; framework entry points provide React, Vue, Svelte, Solid and Angular bindings.

## Use it

Import from `@symbiote-native/vector-icons/<framework>` for your adapter.

## API

The adapter entry exports the generated API for @react-native-vector-icons/get-image.

## Test it

Run `pnpm --filter @symbiote-native/vector-icons test` and `pnpm --filter @symbiote-native/vector-icons typecheck`. Verify native autolinking on iOS and Android.
