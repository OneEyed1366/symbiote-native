# @symbiote-native/svg

SVG views for SymbioteNative, based on `react-native-svg`.

## Install

Add `@symbiote-native/svg` to your app and rebuild its native iOS and Android projects so React Native autolinks the SVG native views.

## Shape

The package wraps `react-native-svg` native views and exposes an entry for each SymbioteNative adapter. Shared parsing and SVG types live in the core entry.

## Use it

Import from the entry for your adapter, for example:

```tsx
import Svg, { Circle } from '@symbiote-native/svg/react';

<Svg width={100} height={100}>
  <Circle cx={50} cy={50} r={40} fill="tomato" />
</Svg>
```

The corresponding entry points are `/vue`, `/svelte`, `/solid` and `/angular`.

## API

The adapter entries expose `Svg`, shape and gradient components, and the generated XML helpers. The root entry exports shared SVG types and matrix utilities.

## Test it

Run `pnpm --filter @symbiote-native/svg test` from the workspace root. Native rendering and autolinking also require a rebuilt app on each platform.
