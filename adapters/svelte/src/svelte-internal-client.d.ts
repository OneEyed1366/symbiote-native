// Svelte ships no types for `svelte/internal/client`, so what is imported is declared by hand
// Re-check on every `svelte` bump: `runes/attachments.ts` takes `attribute_effect`, and
// `modules/animated/create-animated-component.ts` the primitives the compiler emits
declare module 'svelte/internal/client' {
  // internal/client/dom/elements/attributes.js, what `{...spread}` on an element compiles to
  // Each symbol key gets its own effect, restarted only when the function under it changes
  export function attribute_effect(
    element: unknown,
    getAttributes: () => object,
  ): void;

  // internal/client/reactivity/{sources,deriveds}.js. Opaque by design: a signal is only ever
  // produced by state()/derived() and consumed by get()/set(), never inspected.
  export type ISignal<T> = { readonly __signal: (value: T) => void };
  // `$state.raw(v)` — the plain source, with no deep proxy around the value.
  export function state<T>(value: T): ISignal<T>;
  // `$derived.by(fn)` — memoized, recomputed when a tracked read changes.
  export function derived<T>(fn: () => T): ISignal<T>;
  export function get<T>(signal: ISignal<T>): T;
  export function set<T>(signal: ISignal<T>, value: T): T;

  // internal/client/reactivity/effects.js. `$effect(fn)`: deferred to mount while a component
  // context is open (see push/pop below), which is why the wrapper opens one.
  export function user_effect(fn: () => void | (() => void)): void;

  // internal/client/context.js. The `<script>` scope of a compiled component: push on entry,
  // pop on exit returning the component's exports.
  export function push(props: object, runes: boolean): void;
  export function pop<T>(component: T): T;

  // internal/client/dom/blocks/snippet.js. `{@render children()}` compiles to EXACTLY this call —
  // probed against 5.56.8: `$.snippet(node, () => $$props.children)`. create-portal/index.ts makes
  // the same call and substitutes one argument, the anchor, which is the whole portal mechanism.
  // Args are omitted from the declaration because a portal never passes snippet parameters.
  export function snippet(
    node: unknown,
    getSnippet: () => import('svelte').Snippet | undefined,
  ): void;

  // internal/client/reactivity/props.js, the `{...spread}` target: a Proxy merging its sources
  // The generic return type lets a caller hand it to a base with a known prop type, no `as` cast
  export function spread_props<TProps>(...sources: unknown[]): TProps;

  // internal/client/dom/elements/style.js. Called only by `style-cache.ts`, against a
  // probe object, to learn the private Symbol it caches its argument under. The real call sites
  // are the ones the compiler emits.
  export function set_style(dom: unknown, value: unknown): void;
}
