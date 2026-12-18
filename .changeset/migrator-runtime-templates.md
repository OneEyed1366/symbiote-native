---
'@symbiote-native/react-migrator': patch
---

Exclude Angular and Svelte runtime templates from the migrator build. Their relative imports resolve in generated apps, so compiling them in the package caused missing module errors.
