---
name: symbiote-migrator-body-derived
description: "Refusal contracts and fold traps of `vue-sfc/body-derived.ts` (`foldSteppedLets`, `memoizeDeclarator`, `refuseWrites`) and the kept-class refusals behind `MapView` in `packages/react-migrator`. Read BEFORE widening body-derived `let` folds, trying to fold multi-let branch assignments, or moving a `React.createRef` / constructor-state class into `lowerKeptClass`. Trigger on: 'is derived in the body', 'is assigned in the body', 'foldSteppedLets', 'class component member constructor has no rule'."
---

# Body-derived folds and refusal contracts in `packages/react-migrator`

Two different refusals come from `vue-sfc/body-derived.ts` and are guarded by different tests:

- `'<name> is derived in the body: no rule'` (`memoizeDeclarator`): the `let` has a reactive `init` and `constantViolations.length > 0`. Fixed by folding `let` + following `if` steps into `useMemo` (`foldSteppedLets`, in `body-derived-steps.ts`).
- `'<name> is assigned in the body: no rule'` (`refuseWrites`): an `if`/`for` statement reads reactive state and writes a body local. Folding multi-`let` groups with non-prop literal initialisers (`let hint = 'none'; let label = 'none'; if (count > 0) { ... }`) into a `useMemo` violates the pinned refusal contract in `body-derived-ports.test.ts` (`ASSIGNED`). Only fold multi-`let` groups when at least one `init` reads prop/param bindings or `this.props`, and none of the group or its steps contain JSX.

## Traps when changing `foldSteppedLets`

- Keep uninitialised `let` in the fold. `let gradient: T; if (p) gradient = ...` (`MapHeatmap`) was folded by the old single-var pass; adding a `!decl.init` guard leaves it as a body write and regresses `MapHeatmap` from `ported` to `'gradient is assigned in the body'` on all 5 non-React targets.
- Keep single-var JSX folds. `maplibre.test.ts` (`let map: ReactElement | null = null; if (isReady) map = <NativeMapView .../>`) relies on single-var folding into `useMemo` for ref-spread typechecks; skipping JSX for `names.length === 1` breaks `maplibre.test.ts`. Multi-var JSX `let`s (`toolbar` fixture) belong to the child-partition pass; `body-derived-branches.test.ts` accepts only `'ported'` or `'background is assigned in the body: no rule'` there, never `'markup in the script'`.
- Always run the wave2a `baseline.mjs` runner (`all maps` and `all maplibre`) plus `body-derived-ports.test.ts` and `body-derived-branches.test.ts`: unit tests alone miss upstream regressions on files that used to port. Expect newly-ported classes on Angular to advance to `a ref on a local component has no query` (`localOutletPart` in `angular/content-tree.ts`, because `const AIRMapX = this.getNativeComponent()` is a local tag drawn via an outlet descriptor).

## `MapView` refusal chain (why clearing `constructor` alone does not port it)

`MapView` has constructor `this.state = {...}` + `React.createRef` fields. `classesIn` (`package-facts.ts`) requires `isStateful = told.length > 0 && untold.length === 0`, and `lifecycleOf` (`class-members.ts`) puts `createRef` in `untold`. Letting `createRef` through and folding `createRef()` to a ref box in `lowerKeptClass` advances `MapView` only to `'a kept render draws a context or a member tag: no rule yet'` (`kept-elements.ts` `elementOf`), because `render` wraps `FabricMap` in a `ProviderContext.Provider` tag.

`IContextBridge` is not uniform across targets: Solid has `Provider` (value = accessor), whereas Vue/Svelte `provide` is `provide`/`setContext` callable only in setup, and Angular `provide(factory)` must go into a component's `providers`. The `context-bridge.ts` runtimes must gain a drawData-compatible provider story before context provider tags inside kept renders can be lowered; do not silently drop the wrapper.
