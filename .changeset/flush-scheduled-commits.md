---
'@symbiote-native/engine': patch
'@symbiote-native/react': patch
'@symbiote-native/vue': patch
'@symbiote-native/svelte': patch
'@symbiote-native/solid': patch
'@symbiote-native/angular': patch
---

`flushScheduledCommits()` runs the batched commits now, so code that acts on a native node, `focus` or `measure` in a mount hook, finds it committed
