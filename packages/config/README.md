# @symbiote-native/config

SymbioteNative wrapper for `react-native-config`.

## Install

```sh
npx @symbiote-native/cli add config
```

Or install `@symbiote-native/config` directly and rebuild the native app.

## Use it

```ts
import Config from '@symbiote-native/config';

console.log(Config.API_URL);
```

Every adapter entry (`./react`, `./vue`, `./svelte`, `./solid`, `./angular`) re-exports the same framework-agnostic API.

## API

### Exports

| Export | Type | Description |
| --- | --- | --- |
| `Config` / `default` | `INativeConfig` | Environment variables loaded from the native `RNCConfigModule` TurboModule. |

## Test it

```sh
pnpm --filter @symbiote-native/config test
```
