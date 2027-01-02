// A port's `.svelte` files are type-checked too, their markup with the script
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
  return portSource(name, { 'index.tsx': BOX }, PORT_TARGET.svelte).outDir;
}

describe('the type check of a svelte port', () => {
  it('passes a component the port wrote', () => {
    expect(
      typecheckPort(ported('svelte-check-clean'), PORT_TARGET.svelte),
    ).toEqual([]);
  });

  it('reports malformed markup alongside type errors only in the entry graph', () => {
    const outDir = ported('svelte-check-entry');
    const malformed = '{label ?? <Text value={label} />}';
    writeFileSync(join(outDir, 'Broken.svelte'), malformed);
    writeFileSync(join(outDir, 'Unused.svelte'), malformed);
    writeFileSync(join(outDir, 'Box.svelte'), '{missingLabel}');
    writeFileSync(
      join(outDir, 'entry.ts'),
      "export { default as Broken } from './Broken.svelte'; import './Box.svelte';",
    );

    const errors = typecheckPort(
      outDir,
      PORT_TARGET.svelte,
      {},
      { entry: 'entry.ts' },
    ).join('\n');

    expect(errors).toContain('Broken.svelte: Unexpected token');
    expect(errors).toContain("Box.svelte: Cannot find name 'missingLabel'");
    expect(errors).not.toContain('Unused.svelte');
    expect(errors).not.toContain('entry.ts:');
  });

  it('names the component whose markup reads a name that nothing declares', () => {
    const outDir = ported('svelte-check-broken');
    const view = join(outDir, 'Box.svelte');
    writeFileSync(
      view,
      readFileSync(view, 'utf8').replace('{label}', '{labl}'),
    );

    const errors = typecheckPort(outDir, PORT_TARGET.svelte);

    expect(errors.join('\n')).toContain("Box.svelte: Cannot find name 'labl'");
  });
});
