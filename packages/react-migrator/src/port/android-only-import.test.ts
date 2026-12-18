// As `picker.android.js` of datetimepicker: `./datepicker` there is a file only Android has
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

const SOURCE = {
  'index.ts': "export { run } from './main';",
  'main.ios.ts': "export const run = (): string => 'ios';",
  'main.android.ts': [
    "import { open } from './dialog';",
    'export const run = (): string => open();',
  ].join('\n'),
  'dialog.android.ts': "export const open = (): string => 'android';",
};

describe.each([PORT_TARGET.vueSfc, PORT_TARGET.solid])(
  'an Android-only import, in %s',
  target => {
    it('is ported from the Android file that makes it', () => {
      const ported = portSource(`android-only-${target}`, SOURCE, target);

      expect(existsSync(join(ported.outDir, 'dialog.android.ts'))).toBe(true);
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });
  },
);
