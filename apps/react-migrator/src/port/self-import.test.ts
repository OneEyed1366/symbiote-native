import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

it.each(Object.values(PORT_TARGET))(
  'uses the port’s own public types for an internal package import on %s',
  target => {
    const port = portSource(
      `self-types-${target}`,
      {
        'package.json': JSON.stringify({
          name: 'native-scroll-example',
          source: 'index.ts',
        }),
        'index.ts': `export type { ViewProps as Props } from './types'; export { notify } from './nested/notify';`,
        'types.ts': `import type { ViewProps } from 'react-native'; export type { ViewProps };`,
        'nested/notify.ts': `
      import type { Props } from 'native-scroll-example';
      import type { LayoutChangeEvent } from 'react-native';
      export function notify(props: Props, event: LayoutChangeEvent) { props.onLayout?.(event); }`,
      },
      target,
    );
    expect(typecheckPort(port.outDir, target)).toEqual([]);
    expect(
      readFileSync(join(port.outDir, 'nested/notify.ts'), 'utf8'),
    ).toContain('../index');
  },
);
