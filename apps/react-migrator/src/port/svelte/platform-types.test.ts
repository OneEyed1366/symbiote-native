import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import '../../slow-compile.fixture';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource } from '../rules-harness';
import { PORT_TARGET } from '../targets';

describe('type checking Svelte packages with platform variants', () => {
  it('pins Android imports in platform components and their Android-only helpers', () => {
    const { outDir } = portSource(
      'svelte-android-import-context',
      {
        'index.ts': `
        export { default } from './Dialog';
        export { picker } from './picker';
      `,
        'Dialog.tsx': `import { Text } from 'react-native'; export default function Dialog() { return <Text />; }`,
        'Dialog.ios.tsx': `import { Text } from 'react-native'; export default function Dialog() { return <Text />; }`,
        'Dialog.android.tsx': `
        import { Text } from 'react-native';
        import { readPicker } from './helper';
        import { picker } from './picker';
        export default function Dialog() { return <Text>{picker.open(readPicker())}</Text>; }
      `,
        'helper.ts': `import { picker } from './picker'; export const readPicker = () => picker.open('date');`,
        'picker.ts': `export const picker = { open: () => '' };`,
        'picker.android.ts': `export const picker = { open: (mode: string) => mode };`,
      },
      PORT_TARGET.svelte,
    );
    const read = (name: string) => readFileSync(join(outDir, name), 'utf8');

    expect(read('Dialog.android.svelte')).toMatch(
      /from ['"]\.\/picker\.android['"]/,
    );
    expect(read('helper.ts')).toMatch(/from ['"]\.\/picker\.android['"]/);
    expect(read('index.ts')).toMatch(/from ['"]\.\/picker['"]/);
  });

  it('contextually types native props at the platform-neutral entry point', () => {
    const { outDir } = portSource(
      'svelte-platform-fallback',
      {
        'index.ts': "export { default } from './Viewer';",
        'Viewer.tsx': `
        import { Text } from 'react-native';
        import type { FunctionComponent } from 'react';
        const Viewer: FunctionComponent<{ source: string; onMessage: (message: string) => void }> =
          () => <Text>Unsupported</Text>;
        export default Viewer;
      `,
        'Viewer.ios.tsx': `
        import { Text } from 'react-native';
        export default function Viewer({ source }: {
          source: string; onMessage: (message: string) => void;
        }) { return <Text>{source}</Text>; }
      `,
      },
      PORT_TARGET.svelte,
    );
    writeFileSync(
      join(outDir, 'Screen.svelte'),
      `
      <script lang="ts">import Viewer from './index';</script>
      <Viewer source="hello" onMessage={message => { message.toUpperCase(); }} />
    `,
    );

    expect(typecheckPort(outDir, PORT_TARGET.svelte).join('\n')).toBe('');
  });
});
