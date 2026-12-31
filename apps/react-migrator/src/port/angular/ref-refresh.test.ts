import '@angular/compiler';
import '../../slow-compile.fixture';
import { Component, signal } from '@angular/core';
import { expect, it, vi } from 'vitest';
import {
  mount,
  registerComposedComponent,
  unmount,
} from '@symbiote-native/angular';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { buildAngularPort } from '../../angular/aot-build';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

const source = `
  import { useCallback, useEffect, useRef } from 'react';
  import { View } from 'react-native';
  type Props = {
    options?: string;
    onCapture?: (value?: string) => void;
    bind: (capture: () => void) => void;
  };
  export function Shot({ options, onCapture, bind }: Props) {
    const optionsRef = useRef(options);
    optionsRef.current = options;
    const handler = useRef(onCapture);
    handler.current = onCapture;
    const capture = useCallback(() => handler.current?.(optionsRef.current), []);
    useEffect(() => { bind(capture); }, []);
    return <View />;
  }
`;

it('a callback kept from mount reads the latest options and handler', async () => {
  const port = portSource(
    'angular-ref-refresh',
    { 'index.tsx': source },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'Shot')).toBe('ported');
  const dir = `${port.outDir}-aot`;
  buildAngularPort(port.outDir, ['index.ts'], dir);
  const { Shot } = await import(/* @vite-ignore */ `${dir}/index.js`);
  const first = vi.fn();
  const options = signal<string | undefined>('png');
  const handler = signal(first);
  const bind = vi.fn<(capture: () => void) => void>();
  @Component({
    selector: 'shot-app',
    standalone: true,
    imports: [Shot],
    template:
      '<Shot [options]="options()" [onCapture]="handler()" [bind]="bind" />',
  })
  class App {
    readonly options = options;
    readonly handler = handler;
    readonly bind = bind;
  }
  registerComposedComponent('shot-app');
  installRecordingFabric();
  const root = 90_801;
  const tick = () => new Promise(resolve => setTimeout(resolve, 0));
  mount(root, App);
  try {
    await tick();
    await tick();
    const next = vi.fn();
    const [[capture]] = bind.mock.calls;
    capture();
    expect(first).toHaveBeenCalledWith('png');
    options.set('jpg');
    handler.set(next);
    await tick();
    await tick();
    capture();
    expect(first).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith('jpg');
    options.set(undefined);
    await tick();
    await tick();
    capture();
    expect(next).toHaveBeenLastCalledWith(undefined);
  } finally {
    unmount(root);
  }
});
