---
'@symbiote-native/engine': minor
'@symbiote-native/components': patch
'@symbiote-native/react': patch
'@symbiote-native/vue': patch
'@symbiote-native/solid': patch
'@symbiote-native/svelte': patch
'@symbiote-native/angular': patch
---

`processColor` returns the new exported type `IProcessedColorValue` (`IColorValue | undefined`) instead of `unknown`, and every adapter re-exports it. It also takes no color, `null` or `undefined`, as React Native's does. `IPlatformStatic` narrows `Version` by `OS`, a number on `android` and a string elsewhere, as React Native's own types do. `IDynamicColorIOSTuple` and `IOpaqueColorValue` are `type` aliases, not interfaces.
