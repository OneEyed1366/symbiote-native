import { expect, it } from 'vitest';
import '../slow-compile.fixture';
import { buildAngularPort } from '../angular/aot-build';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';
import { castNativeRef } from './cast-native-ref.fixture';

it('keeps a native view used by a fallback factory outside the Angular template', () => {
  const port = portSource(
    'angular-native-fallback',
    {
      ...castNativeRef(),
      'Host.ts': `import Button from './NativeButton';
      const Host = Button;
      export default Host;`,
      'index.tsx': `import Host from './Host';
      export function Detector({ label }: { label: string }) {
        return <Host label={label} />;
      }
      declare function wrap(view: typeof Host): unknown;
      export const fallback = wrap(Host);`,
    },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'Detector')).toBe('ported');
  buildAngularPort(port.outDir, ['index.ts'], `${port.outDir}-aot`);
});
