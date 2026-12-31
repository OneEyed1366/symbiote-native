// A ported local ref holds the host instance once the component is up, through Metro's SFC compile
import { defineComponent, h, nextTick } from '@vue/runtime-core';
import type { Component } from '@vue/runtime-core';
import { afterEach, describe, expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/vue';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import '../slow-compile.fixture';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

const BOX = [
  "import * as React from 'react';",
  "import { View } from 'react-native';",
  'export function Box({ onReady }: { onReady: (kind: string) => void }) {',
  '  const boxRef = React.useRef<View>(null);',
  '  React.useEffect(() => {',
  '    onReady(typeof boxRef.current?.measure);',
  '  }, [onReady]);',
  '  return <View ref={boxRef} />;',
  '}',
].join('\n');

const ROOT_TAG = 90_618;
const { outDir } = portSource(
  'host-ref-runtime',
  { 'index.tsx': BOX },
  PORT_TARGET.vueSfc,
);
const port: { Box: Component } = await import(
  /* @vite-ignore */ `${outDir}/index.ts`
);
installRecordingFabric();

afterEach(() => unmount(ROOT_TAG));

describe('a local ref of a vue-sfc port, at run time', () => {
  it('holds a node with the host methods by the time effects run', async () => {
    const seen: string[] = [];
    const onReady = (kind: string): void => void seen.push(kind);

    mount(
      ROOT_TAG,
      defineComponent({ render: () => h(port.Box, { onReady }) }),
    );
    await nextTick();

    expect(seen).toEqual(['function']);
  });
});
