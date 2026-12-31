import '@angular/compiler';
import '../slow-compile.fixture';
import { expect, it } from 'vitest';
import * as angular from '@symbiote-native/angular';
import * as svelte from '@symbiote-native/svelte/native-view-bridge';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { buildAngularPort } from '../angular/aot-build';
import { portSource, statusOf } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

const source = `
import { useMemo, useRef } from 'react';
import { View } from 'react-native';
export const calls: string[] = [];
export function Shot() {
  const ready = useRef<(() => void) | null>(null);
  const pending = useMemo(() => new Promise<void>(resolve => {
    calls.push('created');
    ready.current = resolve;
  }), []);
  const layout = () => {
    ready.current?.();
    pending.then(() => calls.push('captured'));
  };
  return <View testID="shot" onLayout={layout} />;
}`;
const fabric = installRecordingFabric();
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
for (const target of [PORT_TARGET.svelte, PORT_TARGET.angular]) {
  it(`resolves the first layout before capture reads the promise in ${target}`, async () => {
    const port = portSource(
      `layout-promise-${target}`,
      { 'index.tsx': source },
      target,
    );
    expect(statusOf(port, 'Shot')).toBe('ported');
    let entry = `${port.outDir}/${port.entryOut}`;
    if (target === PORT_TARGET.angular) {
      const dir = `${port.outDir}-aot`;
      buildAngularPort(port.outDir, ['index.ts'], dir);
      entry = `${dir}/index.js`;
    }
    const { Shot, calls } = await import(/* @vite-ignore */ entry);
    const root = 90_815;
    const adapter = target === PORT_TARGET.angular ? angular : svelte;
    fabric.reset();
    adapter.mount(root, Shot);
    try {
      await tick();
      const view = fabric.find(node => node.props.testID === 'shot');
      expect(view).toBeDefined();
      expect(calls).toEqual(['created']);
      fabric.fireEvent(Object(view?.instanceHandle), 'topLayout', {});
      await tick();
      expect(calls).toEqual(['created', 'captured']);
    } finally {
      adapter.unmount(root);
    }
  });
}
