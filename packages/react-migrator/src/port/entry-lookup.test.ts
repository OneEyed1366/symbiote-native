// Where a port starts when upstream's sources have no index file
import { describe, expect, it } from 'vitest';
import { PORT_STATUS } from './ledger';
import { portSource, statusOf } from './rules-harness';

const HOOK = "export function useThing(): string { return 'thing'; }";

// The harness hands `in/` to the port as the sources folder, the manifest sits one level above
const manifest = (fields: Record<string, string>): Record<string, string> => ({
  '../package.json': JSON.stringify(fields),
});

describe('entry of sources with no index file', () => {
  it('is the source that the built `main` file of the manifest stands for', () => {
    const ported = portSource('entry-main', {
      ...manifest({ main: 'build/Thing.js' }),
      'Thing.ts': HOOK,
    });

    expect(statusOf(ported, 'useThing')).toBe(PORT_STATUS.ported);
  });

  it('is read off `types` when the manifest has no `main`', () => {
    const ported = portSource('entry-types', {
      ...manifest({ types: 'build/Thing.d.ts' }),
      'Thing.ts': HOOK,
    });

    expect(statusOf(ported, 'useThing')).toBe(PORT_STATUS.ported);
  });

  it('keeps the folders between the build folder and the file', () => {
    const ported = portSource('entry-nested', {
      ...manifest({ main: 'build/deep/Thing.js' }),
      'deep/Thing.ts': HOOK,
      'Thing.ts': "export function useOther(): string { return 'other'; }",
    });

    expect(statusOf(ported, 'useThing')).toBe(PORT_STATUS.ported);
    expect(statusOf(ported, 'useOther')).toBeUndefined();
  });

  it('is refused with the path of a manifest that is no valid JSON', () => {
    const files = { '../package.json': '{ "main": ', 'Thing.ts': HOOK };

    expect(() => portSource('entry-broken', files)).toThrow(
      /^cannot read .*package\.json$/,
    );
  });

  it('is refused when the manifest names no source that exists', () => {
    const files = {
      ...manifest({ main: 'build/Missing.js' }),
      'Thing.ts': HOOK,
    };

    expect(() => portSource('entry-missing', files)).toThrow(
      /^no index file under /,
    );
  });
});
