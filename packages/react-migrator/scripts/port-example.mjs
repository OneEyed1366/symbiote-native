// node packages/react-migrator/scripts/port-example.mjs vue-tsx picker
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { portPackage } from '../src/port/port-package.ts';
import { PORT_TARGET } from '../src/port/targets.ts';
import { finishVectorIconPort } from '../src/port/vector-icon-emission.ts';

const sources = new Map([
  ['safe-area-context', ['react-native-safe-area-context', '5.11.1']],
  ['pager-view', ['react-native-pager-view', '10.0.3']],
  ['datetimepicker', ['@react-native-community/datetimepicker', '9.3.0']],
  ['picker', ['@react-native-picker/picker', '2.11.5', 'js']],
  ['lottie', ['lottie-react-native', '7.5.1']],
  ['webview', ['react-native-webview', '14.0.1']],
  ['svg', ['react-native-svg', '15.16.1']],
  ['icons', ['@react-native-vector-icons/common', '14.0.0']],
]);

const [example, selection] = parseArgs({ allowPositionals: true }).positionals;
const target = example?.replace(/^expo-/, '');
if (!Object.values(PORT_TARGET).includes(target)) throw new Error(`Unknown example ${example}`);
if (selection && !sources.has(selection)) throw new Error(`Unknown port ${selection}`);
const app = resolve(import.meta.dirname, '../../../examples', example);
const readManifest = createRequire(import.meta.url);
for (const [name, [dependency, version, folder = 'src']] of sources) {
  if (selection && selection !== name) continue;
  const installed = resolve(app, 'node_modules', dependency);
  // The published Pager View archive lacks its source tree
  const upstream = existsSync(resolve(installed, folder))
    ? installed : resolve(import.meta.dirname, '../.ports/up', name, name === 'pager-view' ? '.' : 'package');
  const manifest = readManifest(resolve(upstream, 'package.json'));
  if (manifest.name !== dependency || manifest.version !== version) {
    throw new Error(`Expected ${dependency}@${version} in ${upstream}`);
  }
  const output = resolve(app, 'scratch', 'generated', name);
  const { entries } = portPackage(resolve(upstream, folder), output, target);
  const refused = entries.filter(entry => entry.status === 'refused');
  if (refused.length) throw new Error(JSON.stringify(refused));
  if (name === 'icons') finishVectorIconPort(output);
  process.stdout.write(`${example}/${name} ${entries.length} ported\n`);
}
