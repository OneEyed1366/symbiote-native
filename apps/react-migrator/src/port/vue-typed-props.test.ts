// A vue-sfc port declares props by the source's own type, where that changes nothing at run time
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineComponent, h, nextTick } from '@vue/runtime-core';
import type { Component } from '@vue/runtime-core';
import { afterEach, describe, expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/vue';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

const CARD = [
  "import { Text } from 'react-native';",
  'type IProps = { title: string; count?: number };',
  'export function Card({ title, count = 1 }: IProps) {',
  '  return <Text>{title.repeat(count)}</Text>;',
  '}',
].join('\n');

const WRONG_CALLER = [
  '<script setup lang="ts">',
  "import Card from './Card.vue';",
  '</script>',
  '<template><Card :title="1" /></template>',
].join('\n');

const REST = [
  "import { View } from 'react-native';",
  'type IProps = { title: string; testID?: string };',
  'export function Card({ title, ...rest }: IProps) {',
  '  return <View accessibilityLabel={title} {...rest} />;',
  '}',
].join('\n');

const FLAG = [
  "import * as React from 'react';",
  "import { View } from 'react-native';",
  'type IProps = { flag?: boolean; onReady: (seen: string) => void };',
  'export function Probe({ flag, onReady }: IProps) {',
  '  React.useEffect(() => {',
  '    onReady(String(flag));',
  '  }, [flag, onReady]);',
  '  return <View />;',
  '}',
].join('\n');

const ROOT_TAG = 90_619;

function ported(name: string, source: string) {
  const { outDir } = portSource(
    name,
    { 'index.tsx': source },
    PORT_TARGET.vueSfc,
  );
  return {
    outDir,
    read: (file: string) => readFileSync(join(outDir, file), 'utf8'),
  };
}

const flagPort = ported('vue-props-flag', FLAG);
const flag: { Probe: Component } = await import(
  /* @vite-ignore */ `${flagPort.outDir}/index.ts`
);
installRecordingFabric();

afterEach(() => unmount(ROOT_TAG));

describe('the props type of a component, in a vue-sfc port', () => {
  it('types `defineProps`, so the port passes the type check', () => {
    const port = ported('vue-props-typed', CARD);

    expect(port.read('Card.vue')).toContain('defineProps<IProps>()');
    expect(typecheckPort(port.outDir, PORT_TARGET.vueSfc)).toEqual([]);
  });

  it('refuses a caller that passes the wrong value', () => {
    const port = ported('vue-props-caller', CARD);
    writeFileSync(join(port.outDir, 'Caller.vue'), WRONG_CALLER);

    expect(typecheckPort(port.outDir, PORT_TARGET.vueSfc)).toEqual([
      "Caller.vue: Type 'number' is not assignable to type 'string'.",
    ]);
  });

  // Declared by type, `testID` would stop falling through to the root with the rest
  it('stays a list of names where the component passes the rest on, and still type-checks', () => {
    const port = ported('vue-props-rest', REST);

    expect(port.read('Card.vue')).toContain('defineProps(["title"])');
    expect(typecheckPort(port.outDir, PORT_TARGET.vueSfc)).toEqual([]);
  });

  it('leaves an absent boolean undefined, as React does', async () => {
    const seen: string[] = [];
    const onReady = (value: string): void => void seen.push(value);

    mount(
      ROOT_TAG,
      defineComponent({ render: () => h(flag.Probe, { onReady }) }),
    );
    await nextTick();

    expect(flagPort.read('Probe.vue')).toContain('defineProps<IProps>()');
    expect(seen).toEqual(['undefined']);
  });
});
