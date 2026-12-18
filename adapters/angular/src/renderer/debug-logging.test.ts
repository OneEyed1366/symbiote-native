// `dlog` cannot guard its arguments. The call site keeps message construction behind `isDebug()`
import '@angular/compiler';
import { CUSTOM_ELEMENTS_SCHEMA, Component } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { installRecordingFabric } from '@symbiote-native/test-utils';

import { mount, unmount } from '../render';

const ROOT_TAG = 941;
const fabric = installRecordingFabric();
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

@Component({
  selector: 'debug-log-host',
  standalone: true,
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `<view testID="probe"><text>hi</text></view>`,
})
class DebugLogHost {}

async function rendererLines(debugOn: boolean): Promise<string[]> {
  globalThis.__SYMBIOTE_DEBUG__ = debugOn;
  const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
  try {
    fabric.reset();
    mount(ROOT_TAG, DebugLogHost);
    await tick();
    return spy.mock.calls
      .map(call => String(call[0]))
      .filter(line => line.includes('Angular renderer'));
  } finally {
    spy.mockRestore();
    unmount(ROOT_TAG);
    globalThis.__SYMBIOTE_DEBUG__ = false;
  }
}

beforeEach(() => fabric.reset());
afterEach(() => {
  globalThis.__SYMBIOTE_DEBUG__ = false;
});

// Inspect source because a runtime probe cannot detect eager arguments when `dlog` is silent
function ungatedDlogLines(source: string): number[] {
  const gated: [number, number][] = [];
  const opener = /if \(isDebug\(\)\) \{/g;
  for (let hit = opener.exec(source); hit !== null; hit = opener.exec(source)) {
    let depth = 0;
    let index = hit.index + hit[0].length - 1;
    for (; index < source.length; index += 1) {
      if (source[index] === '{') depth += 1;
      else if (source[index] === '}') depth -= 1;
      if (depth === 0) break;
    }
    gated.push([hit.index, index]);
  }

  const ungated: number[] = [];
  const call = /\bdlog\(/g;
  for (let hit = call.exec(source); hit !== null; hit = call.exec(source)) {
    const isInsideGate = gated.some(
      ([start, end]) => hit.index > start && hit.index < end,
    );
    if (!isInsideGate)
      ungated.push(source.slice(0, hit.index).split('\n').length);
  }
  return ungated;
}

describe('renderer diagnostics', () => {
  it('builds no log message unless DEBUG is on', () => {
    for (const file of [
      './index.ts',
      './tree.ts',
      './styling.ts',
      './events.ts',
    ]) {
      const source = readFileSync(new URL(file, import.meta.url), 'utf8');
      expect(ungatedDlogLines(source), file).toEqual([]);
    }
  });

  it('still logs appendChild under DEBUG', async () => {
    const lines = await rendererLines(true);
    expect(lines.some(line => line.includes('appendChild'))).toBe(true);
  });

  it('says nothing with DEBUG off', async () => {
    expect(await rendererLines(false)).toEqual([]);
  });
});
