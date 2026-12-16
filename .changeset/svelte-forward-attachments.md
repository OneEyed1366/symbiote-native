---
'@symbiote-native/svelte': minor
---

Export `forwardAttachments` from `@symbiote-native/svelte/native-view-bridge`. An attachment it forwards now restarts only when its own function changes. Before, a change of any other prop could restart it
