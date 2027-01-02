---
'@symbiote-native/react': patch
'@symbiote-native/vue': patch
'@symbiote-native/svelte': patch
'@symbiote-native/solid': patch
'@symbiote-native/angular': patch
---

Every adapter now exports the `IStyleProp` type, so an app can type a style prop without importing the engine.
