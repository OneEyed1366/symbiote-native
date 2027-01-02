---
'@symbiote-native/angular': patch
---

Make the Hermes `FinalizationRegistry` polyfill a module so `ngc` builds that resolve both its source and its emitted declaration do not fail with a duplicate global identifier error.
