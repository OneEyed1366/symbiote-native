import { expect, expectTypeOf, it } from 'vitest';
import { DeviceEventEmitter, NativeEventEmitter } from './native-events';
import {
  AccessibilityInfo,
  type IAccessibilityAnnouncementFinishedEvent,
} from './accessibility-info';

it('accepts a typed gesture listener and forwards its payload intact', () => {
  const seen: number[] = [];
  const receive = (event: { handlerTag: number } | { state: number }) => {
    if ('handlerTag' in event) seen.push(event.handlerTag);
  };
  const subscription = DeviceEventEmitter.addListener(
    'onGestureHandlerEvent',
    receive,
  );
  new NativeEventEmitter().emit('onGestureHandlerEvent', { handlerTag: 42 });
  subscription.remove();
  expect(seen).toEqual([42]);
});

it('leaves unannotated native payloads unknown', () => {
  const emitter = new NativeEventEmitter();
  const subscription = emitter.addListener('untyped', payload => {
    expectTypeOf(payload).toBeUnknown();
  });
  emitter.emit('untyped', true);
  subscription.remove();
});

it('infers the payload from the accessibility event name', () => {
  AccessibilityInfo.addEventListener('screenReaderChanged', enabled => {
    expectTypeOf(enabled).toEqualTypeOf<boolean>();
  }).remove();
  AccessibilityInfo.addEventListener('announcementFinished', event => {
    expectTypeOf(
      event,
    ).toEqualTypeOf<IAccessibilityAnnouncementFinishedEvent>();
  }).remove();
});
