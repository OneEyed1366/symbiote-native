// A module split by platform keeps every one of its files, so Metro picks as it does upstream
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { filesUnder } from '../source-graph';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

const box = (label: string): string =>
  [
    "import { Text } from 'react-native';",
    `export default function Box() { return <Text>${label}</Text>; }`,
  ].join('\n');

it('includes a local native module required inside a callback', () => {
  const port = portSource(
    'lazy-native',
    {
      'index.ts':
        "export const play = () => require('./Sound').default.play();",
      'Sound.ts': 'export default { play() {} };',
    },
    PORT_TARGET.vueTsx,
  );
  expect(filesUnder(port.outDir)).toContain(join(port.outDir, 'Sound.ts'));
});

const SPLIT = {
  'index.ts': "export { default } from './Box';",
  'Box.tsx': box('not supported here'),
  'Box.ios.tsx': box('drawn on ios'),
  'Box.android.tsx': box('drawn on android'),
};

it('parses the platform version when the adapter supports numeric and string versions', () => {
  const target = PORT_TARGET.vueTsx;
  const ported = portSource(
    'platform-version',
    {
      'index.ts': "export { version } from './display';",
      'display.ios.ts': [
        "import { Platform as NativePlatform } from 'react-native';",
        'export const version = () => parseInt(NativePlatform.Version, 10);',
      ].join('\n'),
    },
    target,
  );

  expect(typecheckPort(ported.outDir, target)).toEqual([]);
});

const written = (outDir: string): string =>
  filesUnder(outDir)
    .map(file => readFileSync(file, 'utf8'))
    .join('\n');

// A package may ship the two platform files with no plain one beside them
const PAIR_ONLY = {
  'index.ts': "export { default } from './Wheel';",
  'Wheel.ios.tsx': box('wheel on ios'),
  'Wheel.android.tsx': box('wheel on android'),
};

// Angular draws only a native view so far, so its case below reads the report instead
const TARGETS = Object.values(PORT_TARGET).filter(
  each => each !== PORT_TARGET.angular,
);

// A package written in plain JS keeps its files as they are on the React target
const JS_PAIR = {
  'index.js': "export { default } from './Wheel';",
  'Wheel.ios.js': 'export default function Wheel() { return null; }',
  'Wheel.android.js': 'export default function Wheel() { return null; }',
};

describe('a JS pair with no plain file in a react port', () => {
  it('gets a plain file tsc can follow to the platform one', () => {
    const ported = portSource(
      'platform-pair-js-react',
      JS_PAIR,
      PORT_TARGET.react,
    );

    expect(typecheckPort(ported.outDir, PORT_TARGET.react)).toEqual([]);
  });
});

describe('a platform-split module in an angular port', () => {
  it('reaches each of the three files, so none goes unreported', () => {
    const ported = portSource(
      'platform-split-angular',
      SPLIT,
      PORT_TARGET.angular,
    );

    const files = ported.entries.map(entry => entry.file);

    expect(files).toHaveLength(Object.keys(SPLIT).length - 1);
  });
});

describe.each(TARGETS)('a platform-split module in a %s port', target => {
  it('keeps the iOS, the Android and the plain body, each type-checked', () => {
    const ported = portSource(`platform-split-${target}`, SPLIT, target);

    const code = written(ported.outDir);

    expect(code).toContain('drawn on ios');
    expect(code).toContain('drawn on android');
    expect(code).toContain('not supported here');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });

  it('leaves the importer on the plain name, for Metro to pick the file', () => {
    const ported = portSource(`platform-split-entry-${target}`, SPLIT, target);

    const entry = readFileSync(join(ported.outDir, ported.entryOut), 'utf8');

    expect(entry).toMatch(/from ['"]\.\/Box['"]/);
    expect(filesUnder(ported.outDir).join('\n')).toMatch(/Box\.ios\.tsx?$/m);
  });

  it('ports both files of a pair that has no plain one', () => {
    const ported = portSource(`platform-pair-${target}`, PAIR_ONLY, target);

    const code = written(ported.outDir);

    expect(code).toContain('wheel on ios');
    expect(code).toContain('wheel on android');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });
});
