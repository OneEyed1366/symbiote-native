# @symbiote-native/restart

SymbioteNative wrapper for `react-native-restart`.

## Install

```sh
npx @symbiote-native/cli add restart
```

Or install `@symbiote-native/restart` directly and rebuild the native app.

## Use it

```ts
import RNRestart from '@symbiote-native/restart';

RNRestart.restart('theme-change');
const reason = await RNRestart.getReason();
```

Every adapter entry (`./react`, `./vue`, `./svelte`, `./solid`, `./angular`) re-exports the same framework-agnostic API.

## API

### Methods

| Method | Signature | Description |
| --- | --- | --- |
| `restart` | `(reason?: string) => void` | Reloads the React Native application with an optional reason string. |
| `Restart` | `(reason?: string) => void` | Deprecated alias for `restart`. |
| `getReason` | `() => Promise<string \| null>` | Resolves to the reason passed to the most recent restart, if any. |

## Test it

```sh
pnpm --filter @symbiote-native/restart test
```
