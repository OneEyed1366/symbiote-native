import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

const TEXT_INPUT_STATE_SOURCE = [
  "import { TextInput, type ViewProps } from 'react-native';",
  'export function shouldClaim(event: { target: import("@symbiote-native/engine").ISymbioteNode }): boolean {',
  '  const focused = TextInput.State.currentlyFocusedInput();',
  '  if (focused != null && event.target !== focused) {',
  '    TextInput.State.blurTextInput(focused);',
  '    return true;',
  '  }',
  '  return event.target !== TextInput.State.currentlyFocusedInput();',
  '}',
  'export type IProps = ViewProps;',
].join('\n');

describe('TextInput.State lowering', () => {
  it.each([
    PORT_TARGET.react,
    PORT_TARGET.angular,
    PORT_TARGET.solid,
    PORT_TARGET.svelte,
    PORT_TARGET.vueSfc,
    PORT_TARGET.vueTsx,
  ] as const)(
    'rewrites TextInput.State to adapter TextInputState in %s',
    target => {
      const ported = portSource(
        `text-input-state/${target}`,
        { 'index.ts': TEXT_INPUT_STATE_SOURCE },
        target,
      );
      const emitted = readFileSync(join(ported.outDir, 'index.ts'), 'utf8');
      expect(emitted).toContain('TextInputState');
      expect(emitted).not.toContain('TextInput.State');
      expect(emitted).not.toContain("from 'react-native'");
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    },
  );
});
