import '@angular/compiler';
import { Component, signal } from '@angular/core';
import { mount, unmount } from '@symbiote-native/angular';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import '../../slow-compile.fixture';
import { buildAngularPort } from '../../angular/aot-build';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

it.each([
  'const start = onPress ? () => onPress() : undefined;',
  'const start = () => { if (!onPress) return; pending.push(() => onPress()); };',
])('narrows a callback across a conditional or early return: %s', start => {
  const port = portSource(
    `angular-guarded-press/${start.includes('pending') ? 'early' : 'conditional'}`,
    {
      'index.tsx': `
        import { View } from 'react-native';
        export const pending: Array<() => void> = [];
        export function PressTarget({ onPress }: { onPress?: (() => void) | null }) {
          ${start}
          return <View onLayout={start} />;
        }`,
    },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'PressTarget')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.angular)).toEqual([]);
});

it('keeps the checked listener for a pending press and reads the next one for a new press', async () => {
  const port = portSource(
    'angular-delayed-press',
    {
      'index.tsx': `
      import { View } from 'react-native';
      type Props = { onLongPress?: (() => void) | null };
      export const pending: Array<() => void> = [];
      export function Button({ onLongPress }: Props) {
        const start = () => {
          if (onLongPress) pending.push(() => onLongPress());
        };
        return <View testID="delayed" onLayout={start} />;
      }`,
    },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'Button')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.angular)).toEqual([]);
  const out = `${port.outDir}-aot`;
  buildAngularPort(port.outDir, ['index.ts'], out);
  const { Button, pending } = await import(
    /* @vite-ignore */ join(out, 'index.js')
  );
  const calls: string[] = [];
  const listener = signal<(() => void) | null>(() => {
    calls.push('first');
  });
  @Component({
    standalone: true,
    imports: [Button],
    template: '<Button [onLongPress]="listener()"></Button>',
  })
  class Host {
    readonly listener = listener;
  }
  const fabric = installRecordingFabric();
  const root = 91_863;
  mount(root, Host);
  try {
    await new Promise(resolve => setTimeout(resolve, 0));
    const node = fabric.find(item => item.props.testID === 'delayed');
    if (!node) throw new Error('Button did not mount');
    const press = () =>
      fabric.fireEvent(Object(node.instanceHandle), 'topLayout', {
        layout: { height: 10 },
      });
    press();
    listener.set(() => {
      calls.push('second');
    });
    await new Promise(resolve => setTimeout(resolve, 0));
    press();
    listener.set(null);
    await new Promise(resolve => setTimeout(resolve, 0));
    press();
    expect(pending).toHaveLength(2);
    for (const fire of pending) fire();
    expect(calls).toEqual(['first', 'second']);
  } finally {
    unmount(root);
  }
});
