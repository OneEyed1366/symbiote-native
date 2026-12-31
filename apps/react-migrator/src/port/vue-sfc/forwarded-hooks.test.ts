// A hook that hands back what another hook made keeps that call, and boxes only its own values
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import '../../slow-compile.fixture';
import { PORT_TARGET } from '../port-package';
import type { IPortTarget } from '../port-package';
import { portSource } from '../rules-harness';

const SOURCE = [
  "import { createPermissionHook } from 'expo';",
  "import { Platform } from 'react-native';",
  'const createRemindersHook = createPermissionHook({',
  '  getMethod: async () => null,',
  '  requestMethod: async () => null,',
  '});',
  'export function useReminders(options?: object): ReturnType<typeof createRemindersHook> {',
  "  if (Platform.OS !== 'ios') {",
  '    return [null, async () => null, async () => null];',
  '  }',
  '  return createRemindersHook(options);',
  '}',
].join('\n');

function ported(name: string, target: IPortTarget): string {
  const { outDir, entryOut } = portSource(name, { 'index.ts': SOURCE }, target);
  return readFileSync(join(outDir, entryOut), 'utf8');
}

// What each target wraps a value in that a caller reads over time
const BOX = {
  [PORT_TARGET.vueSfc]: 'computed(',
  [PORT_TARGET.solid]: 'createMemo(',
  [PORT_TARGET.svelte]: 'get current()',
  [PORT_TARGET.angular]: 'computed(',
};

// What the box of each target holds, which the value a caller reads is typed as
const VALUE_TYPE = {
  [PORT_TARGET.vueSfc]: 'ReturnType<typeof createRemindersHook>["value"]',
  [PORT_TARGET.solid]: 'ReturnType<ReturnType<typeof createRemindersHook>>',
  [PORT_TARGET.svelte]: 'ReturnType<typeof createRemindersHook>["current"]',
  [PORT_TARGET.angular]: 'ReturnType<ReturnType<typeof createRemindersHook>>',
};

describe.each([
  PORT_TARGET.vueSfc,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
  PORT_TARGET.angular,
])('a hook forwarding another hook in a %s port', target => {
  it('keeps its branch, so the other hook is called as it was', () => {
    const code = ported(`forward-${target}`, target);

    expect(code).toMatch(/function \w+Reminders\([^{]*\{\s*if \(Platform\.OS/);
    expect(code).toContain('return createRemindersHook(options);');
  });

  it('boxes the value it makes itself and not the forwarded call', () => {
    const code = ported(`forward-own-${target}`, target);

    expect(code).toContain(BOX[target]);
    expect(code).not.toMatch(
      /(computed|createMemo)\(\(\) => createRemindersHook/,
    );
  });

  it('leaves the declared type as the other hook already has it', () => {
    const code = ported(`forward-type-${target}`, target);

    expect(code).not.toMatch(
      /(ComputedRef|Accessor|Signal)<ReturnType<typeof createRemindersHook>>/,
    );
    expect(code).not.toContain(
      'current: ReturnType<typeof createRemindersHook>;',
    );
  });

  it('types the value it makes as what the other hook hands over', () => {
    const code = ported(`forward-value-${target}`, target);

    expect(code).toContain(VALUE_TYPE[target]);
  });
});
