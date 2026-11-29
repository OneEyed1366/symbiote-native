# react-migrator loop ledger

Read first, update last. Task: port real RN packages through the migrator, vue-sfc first, then
vue-tsx, angular, svelte, solid. A wrong or refused output is fixed in the migrator as a general rule.

## Environment
- Run node, vitest and tsc with Node 24 (`$HOME/.nvm/versions/node/v24.19.0/bin` first in PATH).
  Node 22.13 cannot load `core/css-parser/src/index.ts` (no type stripping), so `.vue` compile dies.
- `pnpm run <x>` first runs `pnpm install`, which fails on `packages/apple-authentication` prepare
  (`NativeViewBase` not exported from `@symbiote-native/angular`). Call binaries directly.
- Hook check by hand: `python3.13 ~/.claude/hooks/hooks-check.py <files>` (3.12 crashes).

## Packages
| Package | Target | Oracle | Refused |
|---|---|---|---|
| react-native-safe-area-context 5.11.1 | vue-sfc | 18 runtime cases (2 on refs), tsc clean over `.ts` | none (44) |
| react-native-safe-area-context 5.11.1 | vue-tsx | same 18 cases, tsc clean | none (44) |
| react-native-safe-area-context 5.11.1 | solid | 18 runtime cases (2 on refs), tsc clean | none (44) |
| react-native-safe-area-context 5.11.1 | svelte | 18 runtime cases (2 on refs), tsc clean over `.ts` | none (44) |
| react-native-safe-area-context 5.11.1 | angular | 21 runtime cases on the AOT build (2 on refs), tsc and strict `ngc` clean | none (44) |
| react-native-safe-area-context 5.11.1 | react | upstream's own 18 cases run over the port, tsc clean | none (44) |

All targets run `viewChildren` (SafeAreaView paints its children), corner-adapted insets (3),
`initialSafeAreaInsets` (1) and `SafeAreaListener` (3). Upstream runs 18 cases, each new string in
`SAFE_AREA_SCREEN` was recorded from its output. The ports needed no generator change.
Corner cases are the one runtime path through `settleBodyReads`: with the hoisted local
`undefined` at run time the Angular mount case shows `vertical=47` instead of 59.
Counts before 2026-11-29 were higher: a component was recorded twice, as ported and again with the
outcome of printing it, so a refused one also showed as ported (`guarded`, `statements.ts`).

## Forwarded ref, per target (oracle cases `refs` and `wrappedRef`)
| Target | How the caller reaches it | Refused |
|---|---|---|
| vue-sfc, vue-tsx | `$el` of the component ref | ref below the root |
| solid | the `ref` prop: through the rest spread, else read as `props.ref` | factory with no props spread |
| svelte | `{@attach}`: through the rest spread, else `forwardAttachments` | factory with no props spread, ref on a component with no rest |

- Vue, under a context Provider: one element takes the Provider's place (`providerContent`,
  vue-tsx). A Fragment root made `$el` an empty `#anchor`. With a sibling the ref is refused.
- Vue HOC: the parent gets `$el` only, not what the wrapped component exposes.
- Solid reading `props.ref` widens the props type with `ref?: Ref<IHostInstance>`.
- Svelte needed `forwardAttachments` exported from `@symbiote-native/svelte/native-view-bridge`.

CLI: `node src/port/port-package.ts <src> <out> [vue-sfc|vue-tsx|solid|svelte|angular|react]` (`portPackage`, `PORT_TARGET`
in `src/port/targets.ts`). vue-tsx: each component becomes `const X = defineComponent((props,
{ slots }) => { setup; return () => <jsx/> }, { name, props })` in its own file, written `.tsx`
(`src/port/vue-tsx/{component,sites}.ts`); props read as `props.x`, children `slots.default?.()`,
a Provider becomes its children plus `Ctx.provide` before the render return, a native view local
becomes `const Local = 'ViewName'` after a bare import of its module. vitest: `MIGRATOR_VUE_TSX`
(Vue JSX pair) and `MIGRATOR_VUE_ENTRY` (`vue` -> `@vue/runtime-core`) in `vitest.config.ts`.
The oracle writes both ports in `vi.hoisted` before `vi.mock`: a mock of a not-yet-written path
never matches (vue-tsx failed on a clean scratch for that reason only).
A native view in TSX is `h(Local, { ...attrs }, [children])`, not a JSX tag: a view-name string
cannot type as one without a cast. Its handlers lose React's contextual type there, so the
module imports the spec's props type (`nativeSpecOf` -> `codegenNativeComponent<P>`) under a free
alias and types `(e)` as `Parameters<NonNullable<Alias['onX']>>[0]` (`typeHandlers`).
Typecheck oracle runs every target with `jsx: preserve` and the target adapter as
`jsxImportSource`. Solid runs with no DOM lib: with it solid-js `JSX.Element` is a DOM `Node`.
`adapterExports` follows the adapter barrel's `export *`.

## Svelte target: done for safe-area (2026-11-29)
- One SFC pipeline, two dialects: `ISfcDialect` (`vue-sfc/component.ts`), `vue-sfc/dialect.ts`
  and `svelte/dialect.ts`. The template walker (`vue-sfc/template.ts`) knows neither.
- Svelte rewrites hooks BEFORE printing markup (`isTemplateUnwrapping: false`), Vue after.
- A hook returns a boxed getter `{ get current() }`. State is `$state.raw`, memo `$derived.by`.
  A plain `.ts` module takes no rune, so the module run uses `hasRunes: false`.
- A mixed-case native view is `<svelte:element this={'Name'} {@attach hostProps({...})}>`.
- A HOC calls the wrapped component `(internals, mergeProps(props, { get a() {} }))`.
- `context-consumer.svelte` and `merge-props.ts` are copied beside `context-bridge.ts`
  (`companions` in `TARGET_SETUP`).
- No Svelte effect runtime yet: an effect is refused (`hasEffectHelper`). keyboard-controller has 13.
- Oracle: `src/svelte/safe-area-port.test.ts`, vitest project `migrator-svelte`.
- The typecheck oracle shims `.vue` and `.svelte`, so no component file is type-checked itself.

## React target: done for safe-area (2026-11-29)
- `src/port/react/port-file.ts` (`portReactFile`), outside `portFile`: upstream's code stays,
  files keep their extension (`outPathRule`), no helper is copied.
- Three rewrites: `react-native` imports to the adapter, a primitive to its host tag, a native
  view to `createElement(Local, props, ...children)` with `const Local = 'ViewName'`
  (`bindViewNames`, `vue-tsx/sites.ts`).
- User (grill-me): native view by name, as the `packages/slider` wrapper does. A JSX tag over
  the spec's component does not type-check: its `ref` takes neither the adapter's ref type nor
  React Native's own `Ref<View>`.
- `Ref<View>` is typed by the `View` twin `IHostInstance` (`TARGET_SETUP`).
- Ledger entries: one per named declaration of upstream, through `guarded` (`statements.ts`).
  A statement no rule covers is left out and recorded as refused, the rest of the file ports.
- Oracle: `upstream-safe-area-oracle.test.tsx` runs `describe.each` over upstream and the port.
  Rules: `src/port/react-rules.test.ts`.
- Fixed for every JSX target: `pruneUnusedImports` read no JSX name, so the Solid and vue-tsx
  ports dropped the import of a component only a tag named (`ReferenceError` at run time).
  safe-area has no such import.

## Solid target: done (2026-11-29)
- Printer in `src/port/solid/{component,factory,reactivity}.ts`, picked by `printers.ts`
  (`targetRun`, `tsxPrinter`). Copied helpers in `src/port/solid/runtime/` (outside the migrator
  tsconfig, checked by the port typecheck oracle). Per target: `TARGET_SETUP`, `port-package.ts`.
- `hooks.ts` takes an `IReactivity { read, state, derive, derivedType }` dialect (Vue `.value`,
  Solid `x()`).
- A component keeps its JSX and takes `props` whole; rest -> `splitProps` (children stay in the
  rest unless destructured, in vue-tsx too: SafeAreaView children were dropped in both).
- A native view is `<NativeView view={Local}>` (runtime `createElement` + `spread`): JSX has no tag
  for a view-name string.
- A state read twice in one callback is read once into a local (`snapshotReads`): TS narrows it and
  the callback sees one value, as a React render did.
- Provider value is wrapped `() => expr`; HOC React types retype to Solid's (`retypeReact`).
- Props type of `forwardRef<I, P>` comes from `P` (`propsTypeOf`).
- vitest project `solid` runs `src/solid/**` with `SOLID_TRANSFORM` (universal mode).
- Env: never run a filtered `pnpm install`, it prunes the root `node_modules` (vitest then dies on
  `react-native-worklets/plugin`). Repair: delete `node_modules/.modules.yaml` (ask first), then
  `pnpm install --ignore-scripts --config.optimistic-repeat-install=false`.

## Decisions (user, grill-me 2026-11-29)
- Upstream `as`/`satisfies`/`!` stay in a generated `.ts` module (`stripCasts` dropped): a port is
  upstream's code, the no-`as` rule is for app code. SFC scripts still lose all types.
- `react-native` TYPE imports retarget to the adapter's `I<Name>` (`ViewProps` -> `IViewProps`);
  codegen/TurboModule specs (`specs/*`) keep `react-native` as is, RN is the app's peer.
- A RN type with no adapter twin gets one in the engine, re-exported by all 5 adapters
  (`INativeSyntheticEvent<T>` in `core/engine/src/node-types.ts`). Added so far: that one.
- Vendored sources: read built `@vidact/compiler` / `babel-plugin-react-compiler` from node_modules;
  the codemod is not used. The repo's vendored-sources link stays broken.
- WIP junk reverted (root `package.json`, `examples/solid` pnpm files), lock via
  `pnpm install --lockfile-only --ignore-scripts`. Root `node_modules` still holds the stale links
  until a real install.

## Angular, step 0: what the hand port taught (2026-11-29)
- The hand files (`expected/angular*.ts`) are deleted, the user's yes: both safe-area Angular
  tests run the generated port, built by `src/safe-area-angular-build.ts`.
- The printer shape: the React body is a module `setup(props)` run in `ngOnInit` inside
  `runInInjectionContext`; `PortedElement<TProps, TScope>` (`runtime/ported-element.ts`) keeps
  the bindings as one `props` signal. State is `signal`, memo `computed`.
- The rest spread: `PortedElement` extends the adapter's public `SymbioteElement` (every view
  input) and overrides `ngOnChanges`. `packages/slider` declares only a11y, testID and style.
  A static `class` arrives as an input, `[class.x]` needs `anchorHostStyle` (a test goes red).
- A context read is `skipSelf`: a provider component reads its parent's value, never its own.
  Providers are `Ctx.provide(() => inject(forwardRef(() => Self)).scope.x)`.
- A ref is `nativeElement` of the component; through the HOC it is `instance`, the wrapped
  component. Unchecked: a device run.
- The oracle runs the BUILT port (`src/angular/aot-build.ts`): `ngc` partial with the adapter's
  `strictTemplates`, then `babel-register-composed` + `babel-linker`, as an app's Babel does. So a
  package registers nothing itself, and a template typo fails the suite. One difference from an
  app: `useDefineForClassFields: true`, since Vitest runs the adapter in JIT.
- The generated-port tsc oracle for Angular must be this build, `ts.createProgram` reads no template.
- Types of `@symbiote-native/angular` come from its `build/angular`: stale types fail tsc,
  `pnpm --filter @symbiote-native/angular run ng:build` refreshes them.

## Angular printer: design (all 4 slices written)
- State: a copied `createState(init)` returning React's `[signal, set(value | updater)]` pair, so
  `rewriteComponentHooks` stays as Solid's (`read` is a call, memo is `computed`).
- A native view takes ONE `[symbioteHostProps]="scope.nativeProps()"`: a `computed` over the
  object `renderProps` (`vue-sfc/factory.ts`) builds from the JSX attributes. No per-attribute
  template syntax. Conditions, texts and Provider values are hoisted into the scope the same way.
- Inputs must cover the whole props type, through aliases and `extends`. A destructure list is
  not enough, `SafeAreaView` also takes `mode` and `cornerAdaptation`, and a static attribute with
  no input is dropped silently (red test, fixed in the hand port).
- No TS checker (replaced 2026-11-29): `react-native` `ViewProps` is covered by
  `SymbioteElement`, so a Babel walk over the package's own types is enough. It follows local and
  relative-import aliases, interfaces and intersections. Any other base (`Omit`, `Pick`, a
  generic, another package) refuses the component.
- The class stands in the module where the function stood, no file per component.
- Unchecked: that `SymbioteElement` declares every a11y, aria and responder member of
  `IElementProps` (its own fields were compared by reading, they match).
- A required prop (`SafeAreaListener.onChange`): `@Input({ required: true })` plus a real runtime
  guard narrowing `Partial<TProps>`, no cast.
- A separate class-file assembler; `jsxToTemplate` reused through `ITemplateDialect.element`.
  A construct with no rule (effect, a second ref, a non-native element) is refused.

- A `Context.Consumer` export cannot be a bridge member: `ngc` compiles no class made at run
  time. The printer emits one static component per Consumer export, the bridge creates none.
- Provider factory lazy: `const self = inject(X); return computed(() => self.scope.y())`.
- Custom hooks are renamed `use*` -> `inject*` (project precedent; the user was told).
- Oracle: the shared cases over the generated port through `buildAngularPort`; the tsc oracle's
  angular case goes through it too.
- Slices: 1 contexts and hooks (components refused), 2 native views, 3 Provider and
  `ng-template`, 4 Consumer and the HOC.
- Slice 1 DONE (`src/port/angular/`, rules in `src/port/angular-rules.test.ts`): `run.ts`
  (target run), `reactivity.ts` over `pair-reactivity.ts` (shared with Solid), `hook-names.ts`,
  runtime `create-state.ts` + `context-bridge.ts`. `ViewProps` -> `IElementProps`
  (`TARGET_SETUP.typeTwins`): the adapter exports no `IViewProps`.
- Slice 2 DONE (2026-11-29): `angular/component.ts` (`portAngularComponent`), one component over
  a native view. Rules in `src/port/angular-view-rules.test.ts` (9, on the AOT build). Inputs come
  from `inputsOf` (`angular/prop-names.ts`), the base is the copied `runtime/ported-element.ts`.
  - A required member gets `@Input({ required: true })`, and a destructured one is read through
    `PortedElement.required`, since a dynamically created component skips the template check.
  - A handler is typed off the spec's props (`typeHandlers`), as in vue-tsx and Solid. So
    `portTsxSites` now imports the spec's props type in a class module too.
  - A prop read in the body of `setup` is refused ("read once"): `setup` runs once.
  - Refused: a root that is no native view, children other than `{children}`, a lost ref.
  - The generated safe-area port passes `ngc` with `strictTemplates`, and the same build rejects
    a misspelled template name (`safe-area-vue-sfc-typecheck.test.ts`).
- Slice 3 DONE (2026-11-29): `angular/content.ts` (`contentOf`). A root holds nothing,
  `{children}` (`<ng-content />`), or `{test ? <Providers>{children}</Providers> : null}`.
  - Under a test or a Provider the app passes `<ng-template>`. The class takes it by
    `@ContentChild(TemplateRef)`, `@if (scope.isShown())` renders it by `NgTemplateOutlet`.
  - Each Provider is a `providers` entry over `scope.provided<Context>`. `&&`, a non-null
    other branch and a context provided twice are refused.
  - A `createState` start that reads one signal twice takes it into a local
    (`settleBodyReads`). Solid keeps component reads, there they must stay live.
  - OPEN: an app that forgets `<ng-template>` gets no children and no error.
- Slice 4 DONE (2026-11-29): `angular/factory.ts`, rules in
  `src/port/angular-factory-rules.test.ts` (9). Each is one static class (`parsed-class.ts`).
  - `export const X = Ctx.Consumer` (`portConsumerAlias`, `statements.ts`): the app's
    `<ng-template let-value>` gets the signal's value. A `Consumer` read elsewhere is refused.
  - A HOC is renamed to PascalCase and takes `[component]` and `[inputs]`. `setup` returns
    what it adds, the ref is `instance`. Refused: props not spread first, a factory that reads
    its props, a rendered component other than the one it takes.
- `src/safe-area-angular-oracle.test.ts` runs the GENERATED port. Two mutations of
  `factory.ts` turned 3 cases red.
- `safe-area-angular-bridge.test.ts` runs the generated hooks too. Contract, user-approved:
  without a Provider `read()` is a signal of the default, and `injectSafeAreaInsets` throws at
  the first read, not at inject. A consumer that never reads gets no error.
- Contexts are injected above `computed` in generated hooks, checked at run time and by a
  mutation (a deferred `inject` fails 3 cases with NG0203).
- `codegraph-gate` does not see a symbol named through a shell variable: name it literally.
- User approved (2026-11-29): `isUpdater` stays a named guard (`.claude/unused.json`). Inlined,
  `typeof next === 'function'` leaves `TValue & Function` in the union and `tsc` fails.

## Angular decisions (user, grill-me 2026-11-29)
- Conditional children: the app wraps them in `<ng-template>`, so they are created only once
  insets exist, as upstream. `<ng-content>` creates its content at once, even under `@if`.
- A HOC (`withSafeAreaInsets`) becomes a static component, `[component]` and `[inputs]`, that
  renders the class through `NgComponentOutlet` and adds `insets`: AOT compiles no class at runtime.

## Rules added (loop)
- Oracles: `src/safe-area-vue-sfc-port.test.ts` (runtime, generated port vs `SAFE_AREA_SCREEN`),
  `src/safe-area-vue-sfc-typecheck.test.ts` (tsc over the port + no `react-native` outside specs),
  `src/port/vue-sfc-rules.test.ts` (one mini package per general rule). `.vue` compiles through
  `compileVueSfc` (Metro's `compileSfc`), plugin `MIGRATOR_VUE_SFC` in `vitest.config.ts`.
- Props type: `children` and `ref` members dropped (`FRAMEWORK_MEMBERS`, `statements.ts`).
- `Context.Consumer`: the bridge's `Consumer` component, value through the default scoped slot.
- HOC (function returning `forwardRef`/`memo`/a function with JSX): `vue-sfc/factory.ts`, a
  `defineComponent` render function, props whole -> `attrs`, children -> slots, ref dropped.
- An import specifier only types read is marked `type` (`markTypeOnlySpecifiers`, `port-file.ts`).
- Copied helpers: `PORT_RUNTIME` (`hooks.ts`) -> `RUNTIME_FILE` (`port-file.ts`), copied by
  `writePort`: `createContextBridge` (context-bridge.ts), `runEffect` (effect.ts).
- `useEffect`/`useLayoutEffect(run, deps)` -> `runEffect(run, [() => dep])`: first run in
  `onMounted`, a `watch` on the dep getters reruns it after mount, cleanup before a rerun and on
  unmount; no deps -> `onUpdated`. `useRef<T>(x)` -> `{ current: x }` typed `{ current: T }`.
- A custom hook calling useState/useRef/useMemo/useCallback/an effect ports as a setup body,
  its return wrapped in `computed` (`rewriteSetupComposable`). An arrow hook becomes a function
  declaration first (`hookAsFunction`, `statements.ts`).
- `effect.ts` keeps its own `runCleanup`: a copied helper may import only `@vue/runtime-core`.
- `(props) => { const {a} = props; ... }` -> props destructured in the signature
  (`destructureWholeProps`, `component.ts`), when that statement is the only read of `props`.
- A file exporting a component re-exports it from its SFC (`reExportSfc`): an entry that declares
  a component used to emit no `index.ts` at all.
- A react-native primitive the adapter exports no value for, whose kebab name is an
  `ISymbioteIntrinsic` tag, is written as that tag (`Text` -> `<text>`; `intrinsicTagOf`).

## Loop prompt v2 (2026-11-29): package by package, every package on ALL adapters
Order: finish safe-area on vue-tsx, angular, svelte, solid, react before keyboard-controller.
User (grill-me): one FULL self-contained copy per adapter (no shared core folder); a React port
is generated too (imports `@symbiote-native/react`, not `react-native`); output stays in the
gitignored `.ports/<pkg>/<target>`, a publishable package comes once the migrator is debugged.

## keyboard-controller 1.24.0, ported / refused
vue-sfc 193 / 27, vue-tsx 190 / 30, solid 190 / 30, svelte 189 / 31. All four run to a report.
Per-reason counts: group `entries` of `.ports/react-native-keyboard-controller/<target>/ledger.json`.
- A prop used as a JSX tag is refused in vue-tsx and Solid (it crashed the port before).
- A crashed port leaves an out folder with no `ledger.json`, which the next run refuses to replace.

No oracle yet: the npm tarball ships no tests; upstream repo at tag 1.24.0 is being vendored.
Left: reanimated hooks (`useAnimatedReaction` etc.) as statements, hook results destructured,
effect deps not an array literal, props taken whole, JSX member tags, React types in props types.
First run's classes:
- hooks inside a custom hook: useState / useRef / useCallback / useMemo (5)
- effects: useEffect / useLayoutEffect (5); useContext in a hook (2)
- props taken whole (4); JSX member tag (2); more than one return (1); rest spread below root (1)
- a ref other than the forwarded one (2); hook argument computed in the hook body (3)
- React namespace types in props types (3)

## Open
- The vendor symlink now points at the user's home vendors folder (tracked symlink changed, his
  call). vidact clone failed on a network reset; codemod + React Compiler (sparse `compiler/`) cloning.
- Ported modules import `@vue/runtime-core`, SFCs import `vue` (the transformer rewrites `vue`).
- `port-package.ts:38` `reachableFiles.visit` has the shape of `classify-hooks.ts:202` (reuse note).
- Next package: react-native-keyboard-controller 1.24.0 (installed, pinned).
- Next: keyboard-controller on every target (safe-area is done on all six).
  - React probe: 59 files, 220 declarations, 0 refused. That only says no rewrite refused:
    the port has no typecheck and no runtime case yet. Next step: tsc over it.
