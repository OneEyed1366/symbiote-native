---
'@symbiote-native/engine': patch
'@symbiote-native/react': patch
'@symbiote-native/vue': patch
'@symbiote-native/svelte': patch
'@symbiote-native/solid': patch
'@symbiote-native/angular': patch
---

An event now has `preventDefault` and `isDefaultPrevented`, as React Native's synthetic event does. Every listener of one dispatch reads the same flag.
