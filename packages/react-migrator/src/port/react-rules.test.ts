// The general rules of a React port, and the import rule every JSX target shares
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PORT_STATUS } from './ledger';
import { PORT_TARGET } from './port-package';
import type { IPortTarget } from './port-package';
import { portSource, statusOf } from './rules-harness';

const SPEC = [
  "import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';",
  'export interface NativeProps { onPing?: (event: { nativeEvent: { value: string } }) => void }',
  "export default codegenNativeComponent<NativeProps>('RNCBox');",
].join('\n');

const BOXED = [
  "import * as React from 'react';",
  "import { Text } from 'react-native';",
  "import NativeBox from './specs/NativeBox';",
  'export function Boxed({ label }: { label: string }) {',
  '  return (',
  '    <NativeBox aria-label={label} collapsable onPing={event => event.nativeEvent.value}>',
  '      <Text>hello {label}</Text>',
  '    </NativeBox>',
  '  );',
  '}',
].join('\n');

function portedFile(name: string, files: Record<string, string>, target: IPortTarget): string {
  const { outDir } = portSource(name, files, target);
  return readFileSync(join(outDir, 'index.tsx'), 'utf8');
}

describe('a React port', () => {
  const port = (): string =>
    portedFile('react-boxed', { 'index.tsx': BOXED, 'specs/NativeBox.ts': SPEC }, PORT_TARGET.react);

  it('creates a native view by its name, after a bare import of its spec', () => {
    const code = port();

    expect(code).toMatch(/import '\.\/specs\/NativeBox';/);
    expect(code).toContain('const NativeBox = "RNCBox";');
    expect(code).toMatch(/createElement\(NativeBox, \{\s*"aria-label": label,\s*collapsable: true,/);
  });

  it('types an inline handler of that view off the props of its spec', () => {
    expect(port()).toMatch(/event: Parameters<NonNullable<_NativeBoxProps\["onPing"\]>>\[0\]/);
  });

  it('keeps the children as React reads them, a host primitive written as its tag', () => {
    const code = port();

    expect(code).toMatch(/<text>hello \{label\}<\/text>/);
    expect(code).not.toContain("from 'react-native';");
  });
});

const WITH_BAD = [
  BOXED,
  'export function Bad() {',
  '  return <NativeBox xml:lang="en" />;',
  '}',
].join('\n');

describe('a React port that meets a form it has no rule for', () => {
  const files = { 'index.tsx': WITH_BAD, 'specs/NativeBox.ts': SPEC };

  it('refuses that declaration alone, with the reason in the ledger', () => {
    const ported = portSource('react-refused', files, PORT_TARGET.react);

    expect(statusOf(ported, 'Bad')).toBe('namespaced JSX attribute');
    expect(statusOf(ported, 'Boxed')).toBe(PORT_STATUS.ported);
  });

  it('leaves the refused declaration out of the written module', () => {
    const code = portedFile('react-refused-code', files, PORT_TARGET.react);

    expect(code).toContain('export function Boxed');
    expect(code).not.toContain('Bad');
  });
});

const LABEL = 'export function Label() {\n  return <text>hi</text>;\n}';
const ROW = [
  "import { Label } from './Label';",
  'export function Row() {',
  '  return (',
  '    <view>',
  '      <Label />',
  '    </view>',
  '  );',
  '}',
].join('\n');

describe.each([PORT_TARGET.react, PORT_TARGET.solid, PORT_TARGET.vueTsx])('a %s port', target => {
  it('keeps the import of a component that only a JSX tag names', () => {
    const files = { 'index.tsx': ROW, 'Label.tsx': LABEL };

    const code = portedFile(`tag-import-${target}`, files, target);

    expect(code).toMatch(/import .*Label.* from ['"]\.\/Label/);
  });
});
