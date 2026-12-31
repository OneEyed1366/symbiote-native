// A Solid port runs nothing a render keeps behind its guard until the guard lets go
import type { JSX } from 'solid-js';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount, unmount } from '@symbiote-native/solid';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { portSource } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

// Both steps throw on the very input the guard keeps away from them
const SOURCE = [
  "import * as React from 'react';",
  "import { useState } from 'react';",
  "import { View } from 'react-native';",
  'export class Parsed extends React.Component<{ text?: string }> {',
  '  private renderParsed() {',
  "    const parsed = String(JSON.parse(this.props.text ?? ''));",
  '    return <View testID="parsed" accessibilityLabel={parsed} />;',
  '  }',
  '  render() {',
  '    if (!this.props.text) {',
  "      console.warn('no text');",
  '      return null;',
  '    }',
  '    return this.renderParsed();',
  '  }',
  '}',
  'export function Parent() {',
  '  const [text, setText] = useState<string>();',
  '  return (',
  '    <View testID="parent" onLayout={() => setText(\'7\')}>',
  '      <Parsed text={text} />',
  '    </View>',
  '  );',
  '}',
].join('\n');

const ROOT_TAG = 90_761;
const fabric = installRecordingFabric();
const ported = portSource(
  'guarded-solid-run',
  { 'index.tsx': SOURCE },
  PORT_TARGET.solid,
);
const port: { Parent: () => JSX.Element } = await import(
  /* @vite-ignore */ join(ported.outDir, 'index.tsx')
);
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));
const find = (testID: string) =>
  fabric.find(node => node.props.testID === testID);

describe('a guarded method in a solid port', () => {
  afterEach(() => unmount(ROOT_TAG));

  it('warns and draws nothing, then draws once the guard lets go', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mount(ROOT_TAG, port.Parent);
    await tick();

    expect(warn).toHaveBeenCalledWith('no text');
    expect(find('parsed')).toBeUndefined();

    fabric.fireEvent(Object(find('parent')?.instanceHandle), 'topLayout', {});
    await tick();

    expect(find('parsed')?.props.accessibilityLabel).toBe('7');
    warn.mockRestore();
  });
});
