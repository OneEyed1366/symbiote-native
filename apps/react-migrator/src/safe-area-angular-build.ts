// The generated Angular safe-area, built as an app builds it, for a test to import
import { URL, fileURLToPath } from 'node:url';
import { vi } from 'vitest';
import { buildAngularPort } from './angular/aot-build.ts';
import { PORT_TARGET, portPackage } from './port/port-package.ts';

const UPSTREAM = fileURLToPath(
  new URL(
    '../node_modules/react-native-safe-area-context/src',
    import.meta.url,
  ),
);
const MOCKED_VIEWS = ['SafeAreaProvider', 'SafeAreaView'] as const;
type IMockedView = (typeof MOCKED_VIEWS)[number];

// A codegen spec needs the TurboModule registry, which a headless run does not have
function mockSpec(built: string, view: IMockedView): void {
  vi.doMock(`${built}/specs/Native${view}.js`, () => ({
    default: `RNC${view}`,
  }));
}

// `name` keeps apart the folders of two test files, which Vitest runs at once
export function buildSafeAreaAngular(name: string): string {
  const ported = fileURLToPath(
    new URL(`../.ports/oracle/${name}/angular`, import.meta.url),
  );
  const built = `${ported}-aot`;
  portPackage(UPSTREAM, ported, PORT_TARGET.angular);
  // Throws on any `ngc` error, a template one included
  buildAngularPort(ported, ['index.ts'], built);
  for (const view of MOCKED_VIEWS) mockSpec(built, view);
  return built;
}
