// A package asks `isDefaultPrevented` after its caller's handler ran, as a web view does on error
import { beforeEach, describe, expect, it } from 'vitest';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import {
  appendChild,
  createElement,
  routeProp,
  type ISymbioteEvent,
} from '../index';
import { installEventHandler } from './index';

const fabric = installRecordingFabric();
installEventHandler();

const parent = createElement('RCTView');
const child = createElement('RCTView');
appendChild(parent, child);

const press = (): void => {
  fabric.fireEvent(child, 'topTouchStart');
  fabric.fireEvent(child, 'topTouchEnd');
};

const stateOf = (event: ISymbioteEvent): string =>
  event.isDefaultPrevented() ? 'off' : 'on';

it('keeps a responder event after release and starts the next grant unpersisted', () => {
  const grants: ISymbioteEvent[] = [];
  routeProp(child, 'onStartShouldSetResponder', () => true);
  routeProp(child, 'onResponderGrant', (event: ISymbioteEvent) => {
    expect(event.isPersistent()).toBe(false);
    event.persist();
    grants.push(event);
  });
  try {
    for (const timestamp of [1_000, 2_000]) {
      fabric.fireEvent(child, 'topTouchStart', { timestamp });
      fabric.fireEvent(child, 'topTouchEnd');
    }
    expect(
      grants.map(event => [event.isPersistent(), event.nativeEvent.timestamp]),
    ).toEqual([
      [true, 1_000],
      [true, 2_000],
    ]);
  } finally {
    routeProp(child, 'onStartShouldSetResponder', undefined);
    routeProp(child, 'onResponderGrant', undefined);
  }
});

it('shares persistence across bubble listeners but isolates a direct event', () => {
  const seen: boolean[] = [];
  routeProp(child, 'onPress', (event: ISymbioteEvent) => event.persist());
  routeProp(parent, 'onPress', (event: ISymbioteEvent) =>
    seen.push(event.isPersistent()),
  );
  routeProp(child, 'onLayout', (event: ISymbioteEvent) => {
    seen.push(event.isPersistent());
    event.persist();
    seen.push(event.isPersistent());
  });
  press();
  fabric.fireEvent(child, 'topLayout', {
    layout: { x: 0, y: 0, width: 1, height: 1 },
  });
  expect(seen).toEqual([true, false, true]);
});

describe('preventDefault', () => {
  const read: string[] = [];
  beforeEach(() => {
    read.length = 0;
    routeProp(parent, 'onPress', (event: ISymbioteEvent) =>
      read.push(stateOf(event)),
    );
  });

  it('is read by every later listener of the same dispatch', () => {
    routeProp(child, 'onPress', (event: ISymbioteEvent) =>
      event.preventDefault(),
    );
    press();

    expect(read).toEqual(['off']);
  });

  it('does not reach the next dispatch', () => {
    routeProp(child, 'onPress', (event: ISymbioteEvent) => {
      read.push(stateOf(event));
      event.preventDefault();
    });
    press();
    press();

    expect(read).toEqual(['on', 'off', 'on', 'off']);
  });

  it('is kept on a direct event too', () => {
    routeProp(child, 'onLayout', (event: ISymbioteEvent) => {
      read.push(stateOf(event));
      event.preventDefault();
      read.push(stateOf(event));
    });
    fabric.fireEvent(child, 'topLayout', {
      layout: { x: 0, y: 0, width: 1, height: 1 },
    });

    expect(read).toEqual(['on', 'off']);
  });
});
