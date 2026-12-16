// A local ref on a native element reaches the node, whose own methods the component then calls
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

// Angular renders only a native root yet, so a component of its own stays out of this table
const TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
];

const MEASURES_ITSELF = [
  "import * as React from 'react';",
  "import { Pressable, View } from 'react-native';",
  'export function Box() {',
  '  const boxRef = React.useRef<View>(null);',
  '  const report = (): void => {',
  '    boxRef.current?.measure((_x, _y, width) => {',
  '      console.warn(width);',
  '    });',
  '  };',
  '  return (',
  '    <Pressable onPress={report}>',
  '      <View ref={boxRef} />',
  '    </Pressable>',
  '  );',
  '}',
];

const REF_ON_A_COMPONENT = [
  "import * as React from 'react';",
  "import { View } from 'react-native';",
  "import { Inner } from './inner';",
  'export function Box() {',
  '  const innerRef = React.useRef(null);',
  '  return (',
  '    <View>',
  '      <Inner ref={innerRef} />',
  '    </View>',
  '  );',
  '}',
];

const INNER = [
  "import { View } from 'react-native';",
  'export function Inner() {',
  '  return <View />;',
  '}',
];

describe.each(TARGETS)('a ref on a native element in a %s port', target => {
  it('is carried and the call on it passes tsc', () => {
    const files = { 'index.tsx': MEASURES_ITSELF.join('\n') };
    const ported = portSource(`host-ref-measure-${target}`, files, target);

    expect(statusOf(ported, 'Box')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });

  it('keeps refusing a ref on a component, where the ref reaches an instance', () => {
    const files = {
      'index.tsx': REF_ON_A_COMPONENT.join('\n'),
      'inner.tsx': INNER.join('\n'),
    };
    const ported = portSource(`host-ref-component-${target}`, files, target);

    expect(statusOf(ported, 'Box')).toContain('ref');
  });
});

describe('a ref on a native element in a vue-sfc port', () => {
  it('hands the node to the ref box through a function ref', () => {
    const files = { 'index.tsx': MEASURES_ITSELF.join('\n') };
    const { outDir } = portSource(
      'host-ref-vue-shape',
      files,
      PORT_TARGET.vueSfc,
    );

    expect(readFileSync(join(outDir, 'Box.vue'), 'utf8')).toContain(':ref="');
  });
});
