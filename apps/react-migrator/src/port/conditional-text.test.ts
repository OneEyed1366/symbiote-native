// `{flag ? label : null}` and `{flag && label}` draw the text only while the flag holds
import { defineComponent, h, nextTick, ref } from '@vue/runtime-core';
import type { Component } from '@vue/runtime-core';
import { afterEach, describe, expect, it } from 'vitest';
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
  "import { Text } from 'react-native';",
  'export function Show({ label, flag }: { label?: string; flag: boolean }) {',
  '  return (',
  '    <Text>',
  '      {flag ? label : null}',
  '      {flag && label}',
  '    </Text>',
  '  );',
  '}',
].join('\n');

describe.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'a conditional text in a %s port',
  target => {
    it('is ported and passes tsc', () => {
      const ported = portSource(
        `conditional-text-${target}`,
        { 'index.tsx': SOURCE },
        target,
      );

      expect(statusOf(ported, 'Show')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });
  },
);

const run = portSource(
  'conditional-text-run',
  { 'index.tsx': SOURCE },
  PORT_TARGET.vueSfc,
);
const port: { Show: Component } = await import(
  /* @vite-ignore */ `${run.outDir}/index.ts`
);
const fabric = installRecordingFabric();
const live = createLiveTree(fabric);
const ROOT_TAG = 90_774;

describe('a conditional text at run time', () => {
  afterEach(() => unmount(ROOT_TAG));

  it('draws the text while the flag holds, and none once it does not', async () => {
    const flag = ref(false);
    mount(
      ROOT_TAG,
      defineComponent({
        render: () => h(port.Show, { label: 'shown words', flag: flag.value }),
      }),
    );
    await nextTick();

    expect(live.serialize(live.appRoot())).not.toContain('shown words');

    flag.value = true;
    await nextTick();

    expect(live.serialize(live.appRoot())).toContain('shown words');
  });
});
