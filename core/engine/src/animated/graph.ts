// The Animated dependency graph: a directed acyclic graph of value nodes that
// sits ABOVE symbiote's shadow tree. Ported from React Native's AnimatedNode.js
// + AnimatedWithChildren.js, with every native-driver path
// (NativeAnimatedHelper / __isNative / __makeNative / __getNativeConfig) removed:
// this is a JS-driven engine. A native driver re-introduces those hooks separately.
//
// Two phases drive an update:
//   A) top-down: when a Value changes, walk children to the leaf nodes (the
//      ones with an `update()` method) and flag them.
//   B) bottom-up: each flagged leaf re-pulls its whole subtree via __getValue()
//      to rebuild composite props (e.g. transform from many parents).

import {
  generateNativeNodeTag,
  nativeAnimated,
  type INativeNodeConfig,
  type IPlatformConfig,
} from './native/native-animated';
import { validateInterpolation } from './native/validation';
import type { IOpaqueColorValue } from '../platform-color';
import {
  checkValidRanges,
  createInterpolation,
  nativeOutput,
  type IInterpolationConfig,
} from './interpolation';
import { dlog } from '../debug';

// Most nodes emit a scalar; a composite node (AnimatedColor) emits its rasterized
// string (an rgba() value). The payload is the union so one listener map serves
// both. Scalar nodes only ever pass a number.
export type IListenerValue = number | string | IOpaqueColorValue;
export type IValueListener = (state: { value: IListenerValue }) => void;

let nextListenerId = 1;

// Depth of the currently-active withSuspendedCallbacks blocks. While > 0, a
// composite setter (AnimatedColor.setValue) is driving several channels in a row;
// each channel's own flushValue is suppressed so the bound leaf commits ONCE (at
// the single flushValue the composite issues after the block) instead of once per
// channel. RN tolerates the per-channel flushes and relies on a downstream commit-
// coalescing layer; symbiote has none here, so it coalesces at the source.
let flushSuspendDepth = 0;

// Has this process ever constructed an Animated node at all?
//
// `routeProp` checks whether a prop holds an animated value on every write
// For apps with no animations, one boolean read is the cheap answer
// Set in the base constructor so every node type raises it, including operators
let anyAnimatedNode = false;

export function hasAnimatedNodes(): boolean {
  return anyAnimatedNode;
}

// Listener and callback-suspension base kept apart so `AnimatedNode` stays readable
class AnimatedNodeListeners {
  private readonly listeners = new Map<string, IValueListener>();

  // While > 0, this node's own `__callListeners` is a no-op
  // Composite setters like `AnimatedColor.setValue` suppress intermediate channel fires
  // then fire once with the final value (ported from RN `AnimatedColor._suspendCallbacks`)
  private suspendCallbacks = 0;

  // Asynchronous observation of value updates
  // There is no synchronous read once driven by an animation, so consumers subscribe
  addListener(callback: IValueListener): string {
    const id = String(nextListenerId++);
    this.listeners.set(id, callback);
    return id;
  }

  removeListener(id: string): void {
    this.listeners.delete(id);
  }

  removeAllListeners(): void {
    this.listeners.clear();
  }

  hasListeners(): boolean {
    return this.listeners.size > 0;
  }

  __callListeners(value: IListenerValue): void {
    if (this.suspendCallbacks > 0) return;
    const event = { value };
    this.listeners.forEach(listener => {
      listener(event);
    });
  }

  // Run `fn` with this node's listeners and every `flushValue` suspended
  // Restores prior depth even if `fn` throws
  protected withSuspendedCallbacks(fn: () => void): void {
    this.suspendCallbacks++;
    flushSuspendDepth++;
    try {
      fn();
    } finally {
      this.suspendCallbacks--;
      flushSuspendDepth--;
    }
  }
}

// Native-driver state and mirroring kept apart so `AnimatedNode` stays focused on the graph
class AnimatedNativeNode extends AnimatedNodeListeners {
  // Off until a `useNativeDriver` animation marks the graph native
  // `nativeTag` is allocated lazily on first reference
  protected isNative = false;
  private nativeTag: number | undefined;
  // RN's `AnimatedNode._platformConfig`: tuning bag passed via `__makeNative`
  private platformConfig: IPlatformConfig | undefined;

  protected detachNative(): void {
    if (this.isNative && this.nativeTag !== undefined) {
      nativeAnimated.dropAnimatedNode(this.nativeTag);
      this.nativeTag = undefined;
    }
  }

  __isNative(): boolean {
    return this.isNative;
  }

  // Mirror this node and its subtree into the native module in two strict phases
  // `connectAnimatedNodes` asserts both nodes exist, so create all before connecting
  __makeNative(platformConfig?: IPlatformConfig): void {
    if (this.isNative) return;
    this.isNative = true;
    // Store `_platformConfig` before minting the tag so `__getNativeTag` merges it in
    if (platformConfig !== undefined) this.platformConfig = platformConfig;
    this.__getNativeTag();
    this.__connectNativeChildren();
  }

  // Phase 2 hook: a leaf has no graph children, `AnimatedWithChildren` wires its own
  protected __connectNativeChildren(): void {}

  // Stable native tag, minted on first use
  // Creation only: config reads child tags without issuing `connectAnimatedNodes`
  __getNativeTag(): number {
    if (this.nativeTag === undefined) {
      this.nativeTag = generateNativeNodeTag();
      // Merge `_platformConfig` after `__getNativeConfig` returns, matching RN
      const config =
        this.platformConfig === undefined
          ? this.__getNativeConfig()
          : {
              ...this.__getNativeConfig(),
              platformConfig: this.platformConfig,
            };
      nativeAnimated.createAnimatedNode(this.nativeTag, config);
    }
    return this.nativeTag;
  }

  // Concrete node types override this with their native shape
  __getNativeConfig(): INativeNodeConfig {
    throw new Error(
      'This animated node type cannot be used as a native animated node',
    );
  }
}

export class AnimatedNode extends AnimatedNativeNode {
  constructor() {
    super();
    anyAnimatedNode = true;
  }

  __attach(): void {}

  __detach(): void {
    this.removeAllListeners();
    this.detachNative();
  }

  // Heterogeneous across the graph, so base is `unknown` and subclasses narrow it
  __getValue(): unknown {
    return undefined;
  }

  __getAnimatedValue(): unknown {
    return this.__getValue();
  }

  // `JSON.stringify(new AnimatedValue(10))` returns `10`, matching RN
  toJSON(): unknown {
    return this.__getValue();
  }

  // Map this node's value before it reaches a prop, e.g. 0..1 -> 0..10
  // `AnimatedInterpolation` lives at the bottom of this file to avoid a lazy-load cycle
  interpolate(config: IInterpolationConfig): AnimatedInterpolation {
    return new AnimatedInterpolation(this, config);
  }

  __addChild(_child: AnimatedNode): void {}
  __removeChild(_child: AnimatedNode): void {}
  __getChildren(): readonly AnimatedNode[] {
    return [];
  }
}

export class AnimatedWithChildren extends AnimatedNode {
  protected children: AnimatedNode[] = [];

  // Phase 2: every child's subtree is fully made native (created + its own edges
  // wired) before we connect this node to it, so both endpoints exist at connect.
  protected override __connectNativeChildren(): void {
    for (const child of this.children) {
      child.__makeNative();
    }
    for (const child of this.children) {
      nativeAnimated.connectAnimatedNodes(
        this.__getNativeTag(),
        child.__getNativeTag(),
      );
    }
  }

  override __addChild(child: AnimatedNode): void {
    if (this.children.length === 0) {
      this.__attach();
    }
    this.children.push(child);
    // A child joining an already-native parent must itself be made native and wired.
    if (this.isNative) {
      child.__makeNative();
      nativeAnimated.connectAnimatedNodes(
        this.__getNativeTag(),
        child.__getNativeTag(),
      );
    }
  }

  override __removeChild(child: AnimatedNode): void {
    const index = this.children.indexOf(child);
    if (index === -1) {
      return;
    }
    if (this.isNative && child.__isNative()) {
      nativeAnimated.disconnectAnimatedNodes(
        this.__getNativeTag(),
        child.__getNativeTag(),
      );
    }
    this.children.splice(index, 1);
    if (this.children.length === 0) {
      this.__detach();
    }
  }

  override __getChildren(): readonly AnimatedNode[] {
    return this.children;
  }

  override __callListeners(value: IListenerValue): void {
    super.__callListeners(value);
    // У native-узла дети обновляются в native, JS-слушатели детей молчат
    // NOTE: лог остаётся, так тихо умирает слушатель на интерполяции под native-значением
    if (this.isNative) {
      if (this.children.length > 0) {
        dlog(
          `STICKY[cascade] native value silences ${this.children.length} child JS listener(s) value=${String(value)}`,
        );
      }
      return;
    }
    for (const child of this.children) {
      child.__callListeners(numericValueOf(child));
    }
  }
}

function numericValueOf(node: AnimatedNode): number {
  const value = node.__getValue();
  return typeof value === 'number' ? value : 0;
}

// A leaf carries an `update()` that re-pulls its subtree and commits: the seam
// where the value graph meets symbiote's engine. It is NOT declared on the base:
// a class field would be initialised to undefined and shadow a subclass method
// under useDefineForClassFields. So leaves are detected structurally instead.
function leafUpdate(node: AnimatedNode): (() => void) | undefined {
  const candidate = Reflect.get(node, 'update');
  return typeof candidate === 'function'
    ? () => candidate.call(node)
    : undefined;
}

// Обход вниз до листьев, лист обновляется один раз даже в ромбе графа
// Внутри `withSuspendedCallbacks` молчит, составной сеттер сам делает итоговый flush
export function flushValue(rootNode: AnimatedNode): void {
  flushValues([rootNode]);
}

// Несколько корней с одним общим набором листьев, лист обновляется один раз
export function flushValues(rootNodes: readonly AnimatedNode[]): void {
  if (flushSuspendDepth > 0) return;
  const leaves = new Map<AnimatedNode, () => void>();
  function collect(node: AnimatedNode): void {
    const update = leafUpdate(node);
    if (update === undefined) {
      node.__getChildren().forEach(collect);
    } else {
      leaves.set(node, update);
    }
  }
  rootNodes.forEach(collect);
  leaves.forEach(update => update());
}

// AnimatedInterpolation: a graph node that maps its parent's numeric value through an
// interpolation. Ported from RN's AnimatedInterpolation.js (numeric, string-with-units and
// color output ranges; platform colors stay out of scope, color.ts defers them).
//
// Must stay next to `AnimatedNode`, not in `interpolation-node.ts`
// Metro `inlineRequires` defers lazy barrel imports, so a separate factory never registers
// `.interpolate()` threw in release builds until this lived here directly
export class AnimatedInterpolation extends AnimatedWithChildren {
  private readonly parent: AnimatedNode;
  private readonly config: IInterpolationConfig;
  private readonly interpolation: (
    input: number,
  ) => number | string | IOpaqueColorValue;

  constructor(parent: AnimatedNode, config: IInterpolationConfig) {
    super();
    this.parent = parent;
    this.config = config;
    // Плохой диапазон или разный шаблон строк падают сразу, а не на первом кадре
    checkValidRanges(config.inputRange, config.outputRange);
    this.interpolation = createInterpolation(config);
  }

  override __getValue(): number | string | IOpaqueColorValue {
    const parentValue = this.parent.__getValue();
    if (typeof parentValue !== 'number') {
      throw new Error('Cannot interpolate an input which is not a number');
    }
    return this.interpolation(parentValue);
  }

  override __attach(): void {
    this.parent.__addChild(this);
    super.__attach();
  }

  override __detach(): void {
    this.parent.__removeChild(this);
    super.__detach();
  }

  // Make the upstream value native first, so the parent->interpolation edge can be
  // wired when this node is reached from a leaf rather than from the value.
  override __makeNative(platformConfig?: IPlatformConfig): void {
    this.parent.__makeNative(platformConfig);
    super.__makeNative(platformConfig);
  }

  override __getNativeConfig(): INativeNodeConfig {
    validateInterpolation(this.config);
    const { outputRange, outputType } = nativeOutput(this.config.outputRange);
    return {
      type: 'interpolation',
      inputRange: this.config.inputRange,
      outputRange,
      outputType,
      extrapolateLeft:
        this.config.extrapolateLeft ?? this.config.extrapolate ?? 'extend',
      extrapolateRight:
        this.config.extrapolateRight ?? this.config.extrapolate ?? 'extend',
    };
  }
}
