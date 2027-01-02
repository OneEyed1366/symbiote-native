---
paths:
  - 'packages/react-migrator/src/port/vue-sfc/**/*.ts'
  - 'packages/react-migrator/src/port/vue-tsx/**/*.ts'
---
When bridging a required prop (like `FlatList`'s `data`) across a prop-partition loop in `vue-setup.ts` `prepareComponent`:

- Static membership sets and prop types in Gesture Handler style wrappers are spread across barrel re-exports (`index.ts` `export ... from` / `export *`), `as` casts on the collection (`nativeViewProps as readonly string[]`), and outer `as TSFunctionType` annotations on an otherwise untyped arrow param. Resolve via `findReExport` + `resolveModule` and `unwrapCasts` (see `list-partition.ts`, `static-string-set.ts`).
- Do not pull the bridged key into the component's destructuring pattern: the SFC props macro turns destructured keys into `defineProps` fields typed `?: unknown`, producing `Type 'unknown' is not assignable to type 'readonly unknown[]'`. Keep `rest` untouched and bind a typed local from `rest` (`rest.data as unknown[]`, wrapped in `computed` by setup lowering) passed as JSX `data` before the accumulator spread.
