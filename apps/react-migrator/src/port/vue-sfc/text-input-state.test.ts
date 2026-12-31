import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { portSource } from '../rules-harness';
import { PORT_TARGET } from '../targets';

const COMPONENT_SOURCE = [
  "import React from 'react';",
  "import { TextInput, View } from 'react-native';",
  'export function ScrollViewResponderProvider(props: { children?: React.ReactNode }) {',
  '  const onStart = () => {',
  '    const focused = TextInput.State.currentlyFocusedInput();',
  '    if (focused != null) {',
  '      TextInput.State.blurTextInput(focused);',
  '    }',
  '  };',
  '  return <View onTouchStart={onStart}>{props.children}</View>;',
  '}',
].join('\n');

describe('TextInput.State in SFC components', () => {
  it.each([
    [
      PORT_TARGET.vueSfc,
      'ScrollViewResponderProvider.vue',
      '@symbiote-native/vue',
    ],
    [
      PORT_TARGET.svelte,
      'ScrollViewResponderProvider.svelte',
      '@symbiote-native/svelte',
    ],
  ] as const)(
    'emits adapter TextInputState import without refusing in %s',
    (target, filename, adapter) => {
      const ported = portSource(
        `text-input-state-sfc-${target}`,
        {
          'index.ts':
            "export { ScrollViewResponderProvider } from './ScrollViewResponderProvider';",
          'ScrollViewResponderProvider.tsx': COMPONENT_SOURCE,
        },
        target,
      );
      const emitted = readFileSync(join(ported.outDir, filename), 'utf8');
      expect(emitted).toContain(`from '${adapter}'`);
      expect(emitted).toContain('TextInputState');
      expect(emitted).not.toContain('TextInput.State');
      expect(emitted).not.toContain('renders a React component');
    },
  );
});
