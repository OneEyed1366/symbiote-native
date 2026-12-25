import type { JSX } from 'solid-js';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/solid';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { portSource } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';
import { BUTTON_REST } from '../port/solid/button-rest.fixture';

const ROOT = 90_741;
const fabric = installRecordingFabric();
const port = portSource(
  'solid-button-rest-runtime',
  { 'index.tsx': BUTTON_REST },
  PORT_TARGET.solid,
);
const built: {
  Button: (props: {
    testID: string;
    capture: (props: object) => void;
    underlayColor?: string;
    delayLongPress?: number;
  }) => JSX.Element;
} = await import(/* @vite-ignore */ join(port.outDir, 'index.tsx'));
afterEach(() => unmount(ROOT));

it('forwards inherited defaults through each button without the excluded active opacity', async () => {
  let received: object | undefined;
  mount(ROOT, () =>
    built.Button({
      testID: 'button-rest',
      capture: value => {
        received = value;
      },
    }),
  );
  await new Promise(resolve => setTimeout(resolve, 0));
  const node = fabric
    .findAll(each => each.props.testID === 'button-rest')
    .at(-1);
  expect(node).toBeDefined();
  fabric.fireEvent(Object(node?.instanceHandle), 'topLayout', {});
  expect(received).toMatchObject({
    delayLongPress: 600,
    underlayColor: 'black',
  });
  expect(Object.keys(received ?? {})).not.toContain('activeOpacity');
});

it('forwards supplied values instead of defaults', async () => {
  let received: object | undefined;
  mount(ROOT, () =>
    built.Button({
      testID: 'button-rest',
      underlayColor: 'navy',
      delayLongPress: 250,
      capture: value => {
        received = value;
      },
    }),
  );
  await new Promise(resolve => setTimeout(resolve, 0));
  const node = fabric
    .findAll(each => each.props.testID === 'button-rest')
    .at(-1);
  expect(node).toBeDefined();
  fabric.fireEvent(Object(node?.instanceHandle), 'topLayout', {});
  expect(received).toMatchObject({
    delayLongPress: 250,
    underlayColor: 'navy',
  });
});
