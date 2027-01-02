---
"@symbiote-native/engine": minor
"@symbiote-native/vue": minor
"@symbiote-native/solid": minor
"@symbiote-native/svelte": minor
"@symbiote-native/angular": minor
"@symbiote-native/cli": minor
"@symbiote-native/datetimepicker": minor
"@symbiote-native/lottie": minor
"@symbiote-native/pager-view": minor
"@symbiote-native/picker": minor
"@symbiote-native/safe-area-context": minor
"@symbiote-native/svg": minor
"@symbiote-native/vector-icons": minor
"@symbiote-native/webview": minor
---

- Promote eight migrator-generated libraries into `@symbiote-native/*` wrapper packages: `datetimepicker`, `lottie`, `pager-view`, `picker`, `safe-area-context`, `svg`, `vector-icons`, and `webview`.
- Register native layers for all eight packages in `@symbiote-native/cli` and migrate the six example apps off `scratch/`.
- Extract shared `port-runtime` helpers into `@symbiote-native/engine/port-runtime` and `@symbiote-native/{vue,solid,svelte,angular}/port-runtime`.
- Move `react-migrator` into `apps/react-migrator` as a private internal tool.
