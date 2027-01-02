# @symbiote-native/safe-area-context

## Install

Install `@symbiote-native/safe-area-context` in a SymbioteNative app and rebuild the native project to autolink its iOS and Android code.

## Shape

Shared code lives in `core`; framework entry points provide React, Vue, Svelte, Solid and Angular bindings.

## Use it

Import from `@symbiote-native/safe-area-context/<framework>` for your adapter.

## API

The adapter entry exports the generated API for react-native-safe-area-context.

## Test it

Run `pnpm --filter @symbiote-native/safe-area-context test` and `pnpm --filter @symbiote-native/safe-area-context typecheck`. Verify native autolinking on iOS and Android.
