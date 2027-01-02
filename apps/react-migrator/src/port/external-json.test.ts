import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { PORT_TARGET, portPackage } from './port-package';

const TMP_PARENT = join(import.meta.dirname, '../../.tmp');
const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

describe('external relative JSON imports', () => {
  it.each(Object.values(PORT_TARGET))(
    'copies parent JSON into the port and rewrites its import in %s',
    target => {
      mkdirSync(TMP_PARENT, { recursive: true });
      const root = mkdtempSync(join(TMP_PARENT, 'migrator-ext-json-'));
      dirs.push(root);
      const src = join(root, 'src');
      const jsonDir = join(root, 'nitrogen/generated/shared/json');
      const out = join(root, `out-${target}`);
      mkdirSync(src, { recursive: true });
      mkdirSync(jsonDir, { recursive: true });
      writeFileSync(
        join(jsonDir, 'SampleConfig.json'),
        JSON.stringify({ uiViewClassName: 'SampleView' }),
      );
      writeFileSync(
        join(src, 'index.ts'),
        "import config from '../nitrogen/generated/shared/json/SampleConfig.json';\nexport const viewName: string = config.uiViewClassName;\n",
      );

      const report = portPackage(src, out, target);
      const entry = readFileSync(join(out, report.entryOut), 'utf8');
      expect(entry).not.toContain('../nitrogen/');
      expect(
        typecheckPort(out, target, {}, { entry: report.entryOut }),
      ).toEqual([]);
    },
  );
});
