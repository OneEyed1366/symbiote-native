---
'@symbiote-native/engine': patch
'@symbiote-native/react': patch
'@symbiote-native/vue': patch
'@symbiote-native/svelte': patch
'@symbiote-native/solid': patch
'@symbiote-native/angular': patch
---

`codegenNativeCommands` sends its commands to the engine's view. The forwarded React Native builder dispatched through React's renderer, which only logged an error for an engine node.
