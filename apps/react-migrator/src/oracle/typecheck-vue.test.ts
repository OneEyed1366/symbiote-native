// A port's `.vue` files are type-checked too, their template with the script
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { portSource } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';
import { typecheckPort } from './typecheck';

const BOX = [
  "import { Text } from 'react-native';",
  'export function Box({ label }: { label: string }) {',
  '  return <Text>{label}</Text>;',
  '}',
].join('\n');

function ported(name: string): string {
  return portSource(name, { 'index.tsx': BOX }, PORT_TARGET.vueSfc).outDir;
}

const QUOTES = [
  "import { Text } from 'react-native';",
  'export function Box({ label }: { label?: string }) {',
  '  return <Text accessibilityLabel={label ?? "it\'s"}>{label}</Text>;',
  '}',
].join('\n');

describe('the type check of a vue-sfc port', () => {
  it('passes a bound value that holds both quote marks', () => {
    const { outDir } = portSource(
      'vue-check-quotes',
      { 'index.tsx': QUOTES },
      PORT_TARGET.vueSfc,
    );

    expect(typecheckPort(outDir, PORT_TARGET.vueSfc)).toEqual([]);
  });

  it('passes a component the port wrote', () => {
    expect(
      typecheckPort(ported('vue-check-clean'), PORT_TARGET.vueSfc),
    ).toEqual([]);
  });

  it('names the component whose template reads a name that nothing declares', () => {
    const outDir = ported('vue-check-broken');
    const view = join(outDir, 'Box.vue');
    writeFileSync(
      view,
      readFileSync(view, 'utf8').replace('{{ label }}', '{{ labl }}'),
    );

    const errors = typecheckPort(outDir, PORT_TARGET.vueSfc);

    expect(errors.join('\n')).toContain(
      "Box.vue: Property 'labl' does not exist",
    );
  });
});
