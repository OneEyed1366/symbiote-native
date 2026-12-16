import {
  isSymbioteEvent,
  isSymbioteNode,
  propOf,
  routeProp,
  setEventListener,
  type ISymbioteNode,
} from '@symbiote-native/engine';
import {
  createCallbackWrapper,
  flushViewFor,
  isWrappableCallback,
  type ICallbackWrapper,
} from '../change-detection-flush';
import { RendererStyling } from './styling';
import { VALUE_CHANGE_EVENT, VALUE_CHANGE_PROP } from './value-change';

type IReadBackListener = (event: unknown) => unknown;

// Angular and the matched directive can install the same two-way binding twice
const bridgedValueChangeHandlers = new WeakSet<IReadBackListener>();
// Rebinding `[onValueChange]` must not replace the installed bridge
const explicitValueChangeHandlers = new WeakMap<
  ISymbioteNode,
  IReadBackListener
>();
const REFRESH_EVENT = 'refresh';

function isReadBackListener(value: unknown): value is IReadBackListener {
  return typeof value === 'function';
}

function withChangeDetection(
  node: ISymbioteNode,
  listener: IReadBackListener,
): IReadBackListener {
  return (event: unknown): unknown => {
    const result = listener(event);
    flushViewFor(node);
    return result;
  };
}

function composeValueChangeHandler(
  target: ISymbioteNode,
  bridgeCallback: (event: unknown) => boolean | void,
): IReadBackListener {
  const forwardValue = withChangeDetection(target, (event: unknown) => {
    explicitValueChangeHandlers.get(target)?.(event);
    if (isSymbioteEvent(event)) {
      if ('text' in event) return bridgeCallback(event.text);
      if ('value' in event) return bridgeCallback(event.value);
    }
    return bridgeCallback(event);
  });
  bridgedValueChangeHandlers.add(forwardValue);
  return forwardValue;
}

export class RendererEvents extends RendererStyling {
  // A node's flat props and Angular bindings share one lazy callback wrapper
  private readonly callbackWrappers = new WeakMap<
    ISymbioteNode,
    ICallbackWrapper
  >();

  wrapCallback(node: ISymbioteNode, name: string, value: unknown): unknown {
    if (!isWrappableCallback(name, value)) return value;
    let wrapper = this.callbackWrappers.get(node);
    if (wrapper === undefined) {
      wrapper = createCallbackWrapper(node);
      this.callbackWrappers.set(node, wrapper);
    }
    return wrapper(name, value);
  }

  recordValueHandler(node: ISymbioteNode, value: unknown): boolean {
    if (isReadBackListener(value) && !bridgedValueChangeHandlers.has(value)) {
      explicitValueChangeHandlers.set(node, value);
    } else {
      explicitValueChangeHandlers.delete(node);
    }
    const current = propOf(node, VALUE_CHANGE_PROP);
    return (
      isReadBackListener(current) && bridgedValueChangeHandlers.has(current)
    );
  }

  listen(
    target: unknown,
    eventName: string,
    callback: (event: unknown) => boolean | void,
  ): () => void {
    if (!isSymbioteNode(target)) return () => {};
    if (eventName === VALUE_CHANGE_EVENT) {
      // `[(value)]` needs the scalar. Keep any explicit handler, which takes the RN event
      const current = propOf(target, VALUE_CHANGE_PROP);
      if (
        isReadBackListener(current) &&
        !bridgedValueChangeHandlers.has(current)
      ) {
        explicitValueChangeHandlers.set(target, current);
      }
      routeProp(
        target,
        VALUE_CHANGE_PROP,
        composeValueChangeHandler(target, callback),
      );
      return () =>
        routeProp(
          target,
          VALUE_CHANGE_PROP,
          explicitValueChangeHandlers.get(target),
        );
    }
    // Refresh reads the controlled value before zoneless change detection would run
    const listener =
      eventName === REFRESH_EVENT
        ? withChangeDetection(target, callback)
        : callback;
    setEventListener(target, eventName, listener);
    return () => setEventListener(target, eventName, undefined);
  }
}
