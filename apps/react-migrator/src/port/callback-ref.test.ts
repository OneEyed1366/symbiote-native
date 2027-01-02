// A function given as the `ref` of a native view is called with its node, once for each
import { defineComponent, h, nextTick, ref } from '@vue/runtime-core';
import type { Component } from '@vue/runtime-core';
import { describe, expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/vue';
import { getNativeTag } from '@symbiote-native/engine';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const BOX = [
  "import { View } from 'react-native';",
  'export const calls: string[] = [];',
  'export const Box = (props: { label?: string }) => {',
  '  function capture(node: unknown) {',
  "    calls.push(node === null ? 'gone' : 'here');",
  '  }',
  '  return <View ref={capture} accessibilityLabel={props.label} />;',
  '};',
  // A parameter typed by React's view is the engine node in a port, and may be given `null`
  'export const Typed = () => {',
  '  function hold(node: View) {',
  '    node.measure(() => {});',
  '  }',
  '  return <View ref={hold} />;',
  '};',
].join('\n');

const TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
];

describe.each(TARGETS)(
  'a callback ref on a native view, in a %s port',
  target => {
    it('is ported and passes tsc', () => {
      const ported = portSource(
        `callback-ref-${target}`,
        { 'index.tsx': BOX },
        target,
      );

      expect(statusOf(ported, 'Box')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });
  },
);

// The shape lottie has: a bound method keeps the node of a native view in a field
const SPEC = [
  "import type { HostComponent, ViewProps } from 'react-native';",
  "import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';",
  "export default codegenNativeComponent<ViewProps>('Held') as HostComponent<ViewProps>;",
].join('\n');

const HELD = [
  "import * as React from 'react';",
  "import NativeHeld from './HeldNativeComponent';",
  'export class Held extends React.Component<{ label?: string }> {',
  '  node: React.ElementRef<typeof NativeHeld> | null = null;',
  '  constructor(props: { label?: string }) {',
  '    super(props);',
  '    this.capture = this.capture.bind(this);',
  '  }',
  '  private capture(node: React.ElementRef<typeof NativeHeld>) {',
  '    if (node === null) return;',
  '    this.node = node;',
  '  }',
  '  render() {',
  '    return <NativeHeld ref={this.capture} accessibilityLabel={this.props.label} />;',
  '  }',
  '}',
].join('\n');

describe.each(TARGETS)(
  'a method of a class given as a ref, in a %s port',
  target => {
    it('is ported and passes tsc', () => {
      const files = { 'index.tsx': HELD, 'HeldNativeComponent.ts': SPEC };
      const ported = portSource(`method-ref-${target}`, files, target);

      expect(statusOf(ported, 'Held')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });
  },
);

const ROOT_TAG = 90_740;
const run = portSource(
  'callback-ref-run',
  { 'index.tsx': BOX },
  PORT_TARGET.vueSfc,
);
const port: { Box: Component; calls: string[] } = await import(
  /* @vite-ignore */ `${run.outDir}/index.ts`
);
installRecordingFabric();

describe('a callback ref on a native view, at run time', () => {
  it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
    'receives a committed host in %s',
    async target => {
      const result = portSource(
        `committed-ref/${target}`,
        {
          'index.tsx': `
      import { View } from 'react-native';
      export function Playback({ start }: { start: (node: unknown) => void }) {
        function capture(node: View) { start(node); }
        return <View ref={capture} />;
      }
    `,
        },
        target,
      );
      const { Playback } = await import(
        /* @vite-ignore */ `${result.outDir}/${result.entryOut}`
      );
      const tags: unknown[] = [];
      const start = (node: Parameters<typeof getNativeTag>[0]) =>
        tags.push(getNativeTag(node));
      mount(
        ROOT_TAG,
        defineComponent({ render: () => h(Playback, { start }) }),
      );
      try {
        await nextTick();
        expect(tags).toEqual([expect.any(Number)]);
      } finally {
        unmount(ROOT_TAG);
      }
    },
  );

  it('is called when the node appears and goes, not on a redraw between', async () => {
    const label = ref('a');
    const render = () => h(port.Box, { label: label.value });
    mount(ROOT_TAG, defineComponent({ render }));
    await nextTick();
    label.value = 'b';
    await nextTick();
    unmount(ROOT_TAG);
    await nextTick();

    expect(port.calls).toEqual(['here', 'gone']);
  });
});
