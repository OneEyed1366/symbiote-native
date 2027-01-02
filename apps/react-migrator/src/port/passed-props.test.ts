// As an Android date picker hands its props to a validator and takes them apart in the body
import { h, ref } from '@vue/runtime-core';
import type { Component, VNode } from '@vue/runtime-core';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { mount, unmount } from '@symbiote-native/vue';
import { typecheckPort } from '../oracle/typecheck';
import '../slow-compile.fixture';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const FILES = {
  'index.tsx': [
    "import { useEffect } from 'react';",
    "import { View } from 'react-native';",
    'type IProps = { value: number; mode?: string; log: (line: string) => void };',
    'function check(given: IProps): void {',
    '  given.log(`check:${given.value}:${String(given.mode)}`);',
    '}',
    'export function Opener(props: IProps) {',
    '  check(props);',
    "  const { value, mode = 'date', log } = props;",
    '  useEffect(() => {',
    '    log(`open:${mode}:${value}`);',
    '  }, [log, mode, value]);',
    '  return <View />;',
    '}',
  ].join('\n'),
};

// As an SVG loader hands its props to the next component: `override || props`, `override={props}`
const AS_VALUE = {
  'index.tsx': [
    "import { View } from 'react-native';",
    'type IProps = { value: number; override?: object; tag?: string };',
    'function Leaf({ given }: { given: object }) {',
    '  return <View testID={JSON.stringify(given)} />;',
    '}',
    'export function Opener(props: IProps) {',
    "  const { value, override, tag = 'none' } = props;",
    '  return (',
    '    <View testID={`${tag}:${value}`}>',
    '      <Leaf given={override || props} />',
    '    </View>',
    '  );',
    '}',
  ].join('\n'),
};

describe.each([
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.svelte,
  PORT_TARGET.solid,
])('props handed on as a value, in %s', target => {
  it('ports and typechecks', () => {
    const ported = portSource(`passed-props-value/${target}`, AS_VALUE, target);

    expect(statusOf(ported, 'Opener')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });
});

const ROOT_TAG = 90_880;
const fabric = installRecordingFabric();
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

describe.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'props passed on, in %s',
  target => {
    it('reach the callee as the caller gave them, and the effect follows them', async () => {
      // vitest compiles Vue JSX only under a `vue-tsx` folder
      const ported = portSource(`passed-props/${target}`, FILES, target);
      expect(statusOf(ported, 'Opener')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
      const entry = target === PORT_TARGET.vueTsx ? 'index.tsx' : 'index.ts';
      const port: { Opener: Component } = await import(
        /* @vite-ignore */ join(ported.outDir, entry)
      );
      const lines: string[] = [];
      const log = (line: string): void => {
        lines.push(line);
      };
      const value = ref(1);
      fabric.reset();

      mount(ROOT_TAG, {
        render: (): VNode => h(port.Opener, { value: value.value, log }),
      });
      await tick();
      value.value = 2;
      await tick();
      unmount(ROOT_TAG);

      expect(lines).toContain('check:1:undefined');
      expect(lines).toContain('check:2:undefined');
      expect(lines).toContain('open:date:1');
      expect(lines).toContain('open:date:2');
    });
  },
);

describe.each([PORT_TARGET.svelte, PORT_TARGET.solid])(
  'props passed on, in %s',
  target => {
    it('ports and typechecks', () => {
      const ported = portSource(`passed-props/${target}`, FILES, target);

      expect(statusOf(ported, 'Opener')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });
  },
);
