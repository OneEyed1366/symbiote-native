import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { expect, it } from 'vitest';
import '../../slow-compile.fixture';
import { typecheckPort } from '../../oracle/typecheck';
import { portPackage } from '../port-package';
import { PORT_TARGET } from '../targets';

it.each(['ios', 'android'] as const)(
  'ports the upstream scroll refresh control types on %s',
  platform => {
    const require = createRequire(import.meta.url);
    const upstream = join(
      dirname(require.resolve('react-native-gesture-handler/package.json')),
      'src',
    );
    const out = join(
      process.cwd(),
      'packages/react-migrator/.ports/rules/solid-gesture-refresh',
      platform,
    );
    portPackage(upstream, out, PORT_TARGET.solid);
    const diagnostics = typecheckPort(out, PORT_TARGET.solid, undefined, {
      platform,
    });
    expect(
      diagnostics.filter(
        error =>
          error.includes('components/GestureComponents.tsx') &&
          (error.includes('refreshControl') ||
            error.includes('IElement | IHostElement')),
      ),
    ).toEqual([]);
  },
  300_000,
);
