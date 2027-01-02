// Animated.event: bridge a real native event (a scroll's contentOffset, a pan's
// translation) into the value graph. An argMapping like
// `[{nativeEvent: {contentOffset: {y: scrollY}}}]` names, at its leaf positions,
// the AnimatedValues to drive; the path to each leaf is the key path inside the
// event object. Ported from RN's AnimatedEvent.js (JS + native paths), with the
// native-driver branches kept
//
// Two ways the mapping is consumed:
//   - JS path: __getHandler() returns a callback the adapter wires as the view's
//     event prop. Each fired event is walked against the mapping; every leaf
//     AnimatedValue is set from the matching event field, then flushed so its
//     bound props re-paint. config.listener is invoked passthrough.
//   - Native path: __attach(viewTag, eventName) mirrors each leaf value into native
//     and registers the key path with the stock native module, so the event drives
//     the view with zero JS per event.

import { dlog } from '../debug';
import { isDevBuild } from '../platform/shared';
import { MISSING_DRIVER_WARNING } from './animations/base';
import { AnimatedEventBase } from './event-base';
import { validateMapping } from './event-validation';
import { getNativeTag, whenCommitted } from '../imperative';
import {
  isSymbioteNode,
  type INativeSyntheticEvent,
  type ISymbioteNode,
} from '../node';
import { AnimatedNode, flushValue } from './graph';
import {
  isNativeAnimatedAvailable,
  nativeAnimated,
} from './native/native-animated';
import { isRecord } from '../type-guards';

// Лист маппинга - `AnimatedNode`, AnimatedValueXY - запись с листьями `x` и `y`
type IMapping =
  | AnimatedNode
  | { readonly x: AnimatedNode; readonly y: AnimatedNode }
  | { readonly [key: string]: IMapping };

// `null` пропускает аргумент события, как в RN
type IArgMapping = readonly (IMapping | null)[];

// Позиция элемента маппинга: номер аргумента события и путь внутри него
type IMappingLocation = {
  readonly argIndex: number;
  readonly path: readonly string[];
};

type IEventArgs<T> = [T] extends [never]
  ? unknown[]
  : [INativeSyntheticEvent<T>, ...unknown[]];

type IEventOptions<TArgs extends unknown[]> = {
  readonly listener?: IEventListener<TArgs>;
  // При доступном нативном модуле привязывает маппинг к смонтированному узлу
  readonly useNativeDriver?: boolean;
};

export type IEventConfig<T = never> = IEventOptions<IEventArgs<T>>;

// Один лист маппинга: AnimatedValue по `path` внутри аргумента события `argIndex`
type IMappedValue = IMappingLocation & {
  readonly node: AnimatedNode;
};

// The native driver accepts only leaves under the first argument's `nativeEvent`
const NATIVE_EVENT_KEY = 'nativeEvent';
const NATIVE_ARG_INDEX = 0;
const NATIVE_PATH_MESSAGE =
  'Native driven events only support animated values contained inside `nativeEvent`.';
const MISSING_OPTIONS_WARNING =
  'Animated.event now requires a second argument for options';

function isNativeLeaf(mapped: IMappedValue): boolean {
  return (
    mapped.argIndex === NATIVE_ARG_INDEX && mapped.path[0] === NATIVE_EVENT_KEY
  );
}

// A value node settable from an event field. AnimatedValue carries setValue; we
// duck-type it (rather than importing AnimatedValue) to keep this leaf-agnostic
// and avoid a value<->event import cycle.
function settableValue(
  node: AnimatedNode,
): ((value: number) => void) | undefined {
  const candidate = Reflect.get(node, 'setValue');
  return typeof candidate === 'function'
    ? value => candidate.call(node, value)
    : undefined;
}

// Обходим маппинг до листьев `AnimatedNode`, общий для JS-обработчика и native attach
function collectMappedValues(
  mapping: unknown,
  at: IMappingLocation,
  out: IMappedValue[],
): void {
  if (mapping instanceof AnimatedNode) {
    out.push({ ...at, node: mapping });
    return;
  }
  if (!isRecord(mapping)) return;
  for (const key of Object.keys(mapping)) {
    collectMappedValues(
      Reflect.get(mapping, key),
      { argIndex: at.argIndex, path: [...at.path, key] },
      out,
    );
  }
}

// Pull the numeric field at `path` out of one event argument. Returns undefined
// when the path is absent or the leaf is not a number, so a malformed event is a
// no-op rather than a throw inside an event dispatch.
function extractAtPath(
  arg: unknown,
  path: readonly string[],
): number | undefined {
  let current: unknown = arg;
  for (const key of path) {
    if (!isRecord(current)) return undefined;
    current = Reflect.get(current, key);
  }
  return typeof current === 'number' ? current : undefined;
}

// The callback shape adapters wire as the view's event prop, carrying the
// AnimatedEvent so the native attach path is reachable from the handler alone.
export type IAnimatedEventHandler<TArgs extends unknown[] = unknown[]> = {
  (...args: TArgs): void;
  __getEvent(): AnimatedEvent<TArgs>;
};

export type IEventListener<TArgs extends unknown[] = unknown[]> = (
  ...args: TArgs
) => void;

export class AnimatedEvent<
  TArgs extends unknown[] = unknown[],
> extends AnimatedEventBase {
  // Listeners fired (in registration order) after the values are driven. Seeded
  // with config.listener; forkEvent appends more via __addListener (RN
  // AnimatedEvent.js seeds `__addListener(config.listener)` in its constructor).
  private readonly listeners: IEventListener<TArgs>[] = [];
  private readonly argMapping: IArgMapping;
  // Все листья маппинга для JS-обработчика, считаются один раз в конструкторе
  private readonly mappedValues: readonly IMappedValue[];
  // Native принимает только листья под `argMapping[0].nativeEvent` (инвариант RN)
  private readonly nativeValues: readonly IMappedValue[];
  // RN parity: the event remembers whether useNativeDriver was requested. Honored only
  // when a native module is present (__isNative); otherwise the JS path drives values.
  private readonly nativeDriverRequested: boolean;
  // После нативной привязки JS вызывает только слушателей, чтобы не обновлять значения дважды
  private attachedNatively = false;

  constructor(argMapping: IArgMapping, config?: IEventOptions<TArgs>) {
    super();
    if (config == null) console.warn(MISSING_OPTIONS_WARNING);
    else if (config.useNativeDriver == null)
      console.warn(MISSING_DRIVER_WARNING);
    this.argMapping = argMapping;
    if (config?.listener !== undefined) this.listeners.push(config.listener);
    this.nativeDriverRequested = config?.useNativeDriver === true;
    const mapped: IMappedValue[] = [];
    argMapping.forEach((mapping, argIndex) => {
      collectMappedValues(mapping, { argIndex, path: [] }, mapped);
    });
    this.mappedValues = mapped;
    this.nativeValues = mapped.filter(isNativeLeaf);
  }

  // Append / drop a listener (RN AnimatedEvent.js __addListener / __removeListener).
  // forkEvent/unforkEvent use these to combine extra handlers onto one AnimatedEvent.
  __addListener(callback: IEventListener<TArgs>): void {
    this.listeners.push(callback);
  }

  __removeListener(callback: IEventListener<TArgs>): void {
    const index = this.listeners.indexOf(callback);
    if (index !== -1) this.listeners.splice(index, 1);
  }

  // Native path: mirror each leaf value into native and register its key path with
  // the stock module, so the event drives the view with zero JS per event.
  // Whether this event should drive its values natively: useNativeDriver requested AND
  // a native module present. The adapter consults it before native-attaching to a view.
  __isNative(): boolean {
    return this.nativeDriverRequested && isNativeAnimatedAvailable();
  }

  __attach(viewTag: number, eventName: string): void {
    if (!this.hasNativeEventMapping()) throw new Error(NATIVE_PATH_MESSAGE);
    for (const mapped of this.nativeValues) {
      mapped.node.__makeNative();
      dlog(
        `event: attach ${eventName} path=${mapped.path.join('.')} -> view=${viewTag}`,
      );
      nativeAnimated.addAnimatedEventToView(viewTag, eventName, {
        nativeEventPath: mapped.path.slice(1),
        animatedValueTag: mapped.node.__getNativeTag(),
      });
    }
    this.attachedNatively = true;
  }

  __detach(viewTag: number, eventName: string): void {
    for (const mapped of this.nativeValues) {
      dlog(`event: detach ${eventName} -> view=${viewTag}`);
      nativeAnimated.removeAnimatedEventFromView(
        viewTag,
        eventName,
        mapped.node.__getNativeTag(),
      );
    }
    this.attachedNatively = false;
  }

  private hasNativeEventMapping(): boolean {
    const first = this.argMapping[0];
    return isRecord(first) && Boolean(Reflect.get(first, NATIVE_EVENT_KEY));
  }

  // JS path: walk each leaf, set its value from the matching event field, flush so
  // its bound props re-paint, then forward the raw args to the user's listener.
  __getHandler(): IAnimatedEventHandler<TArgs> {
    let isMappingValidated = false;
    const handler: IAnimatedEventHandler<TArgs> = Object.assign(
      (...args: TArgs): void => {
        if (!isMappingValidated && isDevBuild()) {
          validateMapping(this.argMapping, args);
          isMappingValidated = true;
        }
        // Once natively attached, the UI thread owns the values, so skip the JS set/flush
        // (it would double-drive and commit per tick); only forward listeners below.
        if (!this.attachedNatively) {
          for (const mapped of this.mappedValues) {
            const extracted = extractAtPath(args[mapped.argIndex], mapped.path);
            if (extracted === undefined) continue;
            const setValue = settableValue(mapped.node);
            if (setValue === undefined) continue;
            setValue(extracted);
            flushValue(mapped.node);
          }
        }
        for (const listener of this.listeners) listener(...args);
      },
      { __getEvent: (): AnimatedEvent<TArgs> => this },
    );
    return handler;
  }
}

// The Animated.event factory: returns the handler an adapter wires as the event
// prop. The handler also exposes the AnimatedEvent (__getEvent) for adapters that
// need the native attach path.
export function event<T = never>(
  argMapping: IArgMapping,
  config?: IEventConfig<T>,
): IAnimatedEventHandler<IEventArgs<T>> {
  return new AnimatedEvent<IEventArgs<T>>(argMapping, config).__getHandler();
}

export type INativeEventAttachment = {
  detach(): void;
};

// Императивно привязывает native-событие узла к значениям маппинга, как `attachNativeEvent` в RN
// NOTE: без native-модуля значения не двигаются, вызывающий гейтит по `isNativeAnimatedAvailable()`
export function attachNativeEvent(
  node: ISymbioteNode,
  eventName: string,
  argMapping: IArgMapping,
): INativeEventAttachment {
  const animatedEvent = new AnimatedEvent(argMapping, {
    useNativeDriver: true,
  });
  let attachedTag: number | undefined;

  // Vue/Svelte коммитят в микротаске, тега может ещё не быть, поэтому ждём коммит
  const cancel = whenCommitted(node, () => {
    const viewTag = getNativeTag(node);
    if (viewTag === undefined) return;
    dlog(`attachNativeEvent: ${eventName} -> view=${viewTag}`);
    animatedEvent.__attach(viewTag, eventName);
    attachedTag = viewTag;
  });

  return {
    detach(): void {
      cancel();
      if (attachedTag !== undefined)
        animatedEvent.__detach(attachedTag, eventName);
    },
  };
}

// В отличие от `attachNativeEvent` переиспользует `AnimatedEvent` из обработчика `event(...)`
// Не native-обработчик даёт undefined, вызывающий остаётся на JS-пути
export function attachNativeEventHandler(
  node: unknown,
  eventName: string,
  handler: unknown,
): INativeEventAttachment | undefined {
  if (!isSymbioteNode(node) || typeof handler !== 'function') return undefined;
  const accessor = Reflect.get(handler, '__getEvent');
  if (typeof accessor !== 'function') return undefined;
  const animatedEvent: unknown = accessor.call(handler);
  if (!(animatedEvent instanceof AnimatedEvent) || !animatedEvent.__isNative())
    return undefined;
  let attachedTag: number | undefined;

  const cancel = whenCommitted(node, () => {
    const viewTag = getNativeTag(node);
    if (viewTag === undefined) return;
    animatedEvent.__attach(viewTag, eventName);
    attachedTag = viewTag;
  });

  return {
    detach: (): void => {
      cancel();
      if (attachedTag !== undefined)
        animatedEvent.__detach(attachedTag, eventName);
    },
  };
}

// Сохраняет обработчик AnimatedEvent, чтобы новый слушатель не разорвал нативную привязку
export function forkEvent<TArgs extends unknown[]>(
  existing: IAnimatedEventHandler<TArgs> | IEventListener<TArgs> | undefined,
  listener: IEventListener<TArgs>,
): IAnimatedEventHandler<TArgs> | IEventListener<TArgs> {
  if (existing === undefined) return listener;
  const animatedEvent = getAnimatedEvent(existing);
  if (animatedEvent !== undefined) {
    animatedEvent.__addListener(listener);
    return existing;
  }
  return (...args: TArgs): void => {
    existing(...args);
    listener(...args);
  };
}

// Слушатель можно снять только с AnimatedEvent, где хранится список подписок
export function unforkEvent<TArgs extends unknown[]>(
  existing: IAnimatedEventHandler<TArgs> | IEventListener<TArgs> | undefined,
  listener: IEventListener<TArgs>,
): void {
  const animatedEvent =
    existing === undefined ? undefined : getAnimatedEvent(existing);
  animatedEvent?.__removeListener(listener);
}

function getAnimatedEvent<TArgs extends unknown[]>(
  candidate: IAnimatedEventHandler<TArgs> | IEventListener<TArgs>,
): AnimatedEvent<TArgs> | undefined {
  if (!('__getEvent' in candidate)) return undefined;
  const accessor = candidate.__getEvent;
  return typeof accessor === 'function' ? accessor.call(candidate) : undefined;
}
