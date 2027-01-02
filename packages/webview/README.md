# @symbiote-native/webview

A SymbioteNative wrapper for `react-native-webview`.

## Install

```sh
npm install @symbiote-native/webview
cd ios && pod install
```

Rebuild the native application after installing the package.

## Shape

The package contains a shared core and React, Vue, Svelte, Solid and Angular entries. The native proxy links the upstream Android and Apple sources.

## Use it

```tsx
import { WebView } from '@symbiote-native/webview/react';

<WebView source={{ uri: 'https://example.com' }} />
```

Use the matching `/vue`, `/svelte`, `/solid` or `/angular` entry for the other adapters.

## API

`WebView` accepts a `source` and exposes navigation, messaging and loading callbacks. See the adapter's exported types for the full platform-specific surface.

## Test it

Run the package tests and verify native autolinking and rendering on iOS and Android after integrating the package into the workspace.
