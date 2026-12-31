// A render that parses in a `try` and draws a fallback in its `catch`, as `SvgXml` does
import { defineComponent, h, nextTick, ref } from '@vue/runtime-core';
import type { Component } from '@vue/runtime-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount, unmount } from '@symbiote-native/vue';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const SOURCE = [
  "import { useMemo } from 'react';",
  "import type { ReactNode } from 'react';",
  "import { Text } from 'react-native';",
  'function parse(source: string): string[] {',
  "  if (source === 'bad') throw new Error('not xml');",
  "  return source.split(',');",
  '}',
  'type IXmlProps = { xml: string | null; fallback?: ReactNode; onError?: (error: unknown) => void };',
  'export function Xml(props: IXmlProps) {',
  '  const { onError = () => undefined, xml, fallback } = props;',
  '  try {',
  '    const items = useMemo<string[] | null>(() => (xml !== null ? parse(xml) : null), [xml]);',
  "    return <Text>{items?.join('+')}</Text>;",
  '  } catch (error) {',
  '    onError(error);',
  '    return fallback ?? null;',
  '  }',
  '}',
].join('\n');

describe.each([
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.svelte,
  PORT_TARGET.solid,
])('a render with a try and a catch in a %s port', target => {
  it('is ported and passes tsc', () => {
    const ported = portSource(
      `caught-render-${target}`,
      { 'index.tsx': SOURCE },
      target,
    );

    expect(statusOf(ported, 'Xml')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });
});

const run = portSource(
  'caught-render-run',
  { 'index.tsx': SOURCE },
  PORT_TARGET.vueSfc,
);
const port: { Xml: Component } = await import(
  /* @vite-ignore */ `${run.outDir}/index.ts`
);
const fabric = installRecordingFabric();
const live = createLiveTree(fabric);
const ROOT_TAG = 90_813;

describe('a render with a try and a catch at run time', () => {
  afterEach(() => unmount(ROOT_TAG));

  it('draws the parse, then the fallback once it throws, and the parse again once it recovers', async () => {
    const onError = vi.fn();
    const xml = ref('a,b');
    const fallback = (): ReturnType<typeof h> =>
      h('text', null, 'fallback words');
    const render = () =>
      h(port.Xml, { xml: xml.value, fallback: fallback(), onError });
    mount(ROOT_TAG, defineComponent({ render }));
    await nextTick();
    const drawn = (): string => live.serialize(live.appRoot());

    expect(drawn()).toContain('a+b');
    expect(onError).not.toHaveBeenCalled();

    xml.value = 'bad';
    await nextTick();
    await nextTick();

    expect(onError).toHaveBeenCalledWith(new Error('not xml'));
    expect(drawn()).toContain('fallback words');

    xml.value = 'c';
    await nextTick();

    expect(drawn()).not.toContain('fallback words');
    expect(drawn()).toContain('c');
  });
});
