// A component a file exports as its default is still the default of the port, and its user finds it
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

// Angular is left out: it renders only a native root yet, a `<View />` component included
const TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
];

const NATIVE = "import { View } from 'react-native';";
const BODY = ['  return <View />;', '}'];

const FORMS: [string, string[]][] = [
  [
    'a function declared as the default',
    [NATIVE, 'export default function Box() {', ...BODY],
  ],
  [
    'a declaration exported as the default afterwards',
    [NATIVE, 'function Box() {', ...BODY, 'export default Box;'],
  ],
  [
    'a named export that is also the default',
    [NATIVE, 'export function Box() {', ...BODY, 'export default Box;'],
  ],
];

const USER = [
  "import { View } from 'react-native';",
  "import Box from './Box';",
  'export function Screen() {',
  '  return (',
  '    <View>',
  '      <Box />',
  '    </View>',
  '  );',
  '}',
];

// A component that draws nothing has no native root to refuse on, so Angular ports it as well
const DRAWS_NOTHING = [
  "import * as React from 'react';",
  'export default function Box(): null {',
  '  React.useEffect(() => {}, []);',
  '  return null;',
  '}',
];

describe('a default export that draws nothing', () => {
  it('is ported to Angular', () => {
    const files = { 'index.tsx': DRAWS_NOTHING.join('\n') };
    const ported = portSource(
      'default-export-angular',
      files,
      PORT_TARGET.angular,
    );

    expect(statusOf(ported, 'Box')).toBe('ported');
  });
});

describe.each(FORMS)('%s', (_title, lines) => {
  it.each(TARGETS)('is ported to %s with its user and passes tsc', target => {
    const files = { 'Box.tsx': lines.join('\n'), 'index.tsx': USER.join('\n') };
    const ported = portSource(`default-export-${target}`, files, target);

    expect(statusOf(ported, 'Box')).toBe('ported');
    expect(statusOf(ported, 'Screen')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });
});
