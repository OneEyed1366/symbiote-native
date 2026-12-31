import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import '../../slow-compile.fixture';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource } from '../rules-harness';
import { PORT_TARGET } from '../targets';

const hookSource = `
  import { useCallback } from 'react';
  type IValue = { value: number };
  type IOptions = {
    scroll: IValue;
    contentOffsetY?: IValue;
  };
  const IS_FABRIC = true;
  export function useExtraContentPadding(options: IOptions) {
    const { scroll, contentOffsetY } = options;
    const scrollToTarget = useCallback(
      (target: number) => {
        "worklet";
        scroll.value = target;
        if (contentOffsetY && IS_FABRIC) {
          contentOffsetY.value = target;
        }
      },
      [scroll, contentOffsetY],
    );
    return { scrollToTarget };
  }
`;

const callerSource = `
  import { useState } from 'react';
  import { useExtraContentPadding } from './useExtraContentPadding';
  export function useCaller(offset?: { value: number }) {
    const [scroll] = useState({ value: 0 });
    return useExtraContentPadding({ scroll, contentOffsetY: offset });
  }
`;

it.each([PORT_TARGET.angular, PORT_TARGET.solid, PORT_TARGET.vueSfc])(
  'snapshots a destructured reactive hook option read twice in a worklet callback in %s',
  target => {
    const port = portSource(
      `hook-read-snapshot-${target}`,
      {
        'useExtraContentPadding.ts': hookSource,
        'index.ts': callerSource,
      },
      target,
    );

    expect(typecheckPort(port.outDir, target)).toEqual([]);
    const code = readFileSync(
      join(port.outDir, 'useExtraContentPadding.ts'),
      'utf8',
    );
    expect(code).toMatch(
      /scrollToTarget\s*=\s*\(target:\s*number\)\s*=>\s*\{\s*"worklet";\s*const\s+(_\w+)\s*=\s*contentOffsetY(?:\(\)|\.value);/,
    );
    const snapshot = code.match(
      /const\s+(_\w+)\s*=\s*contentOffsetY(?:\(\)|\.value);/,
    )?.[1];
    expect(snapshot).toBeTruthy();
    expect(code).toContain(`if (${snapshot} && IS_FABRIC)`);
    expect(code).toContain(`${snapshot}.value = target`);
    expect(code).not.toMatch(/if\s*\(contentOffsetY\(\)\s*&&\s*IS_FABRIC\)/);
  },
);

it.each([PORT_TARGET.angular, PORT_TARGET.solid])(
  'does not snapshot a reactive local read only once inside a callback in %s',
  target => {
    const port = portSource(
      `hook-read-single-${target}`,
      {
        'useSingle.ts': `
          import { useCallback } from 'react';
          export function useSingle(options: { contentOffsetY?: { value: number } }) {
            const { contentOffsetY } = options;
            const read = useCallback(() => contentOffsetY?.value ?? 0, [contentOffsetY]);
            return { read };
          }
        `,
        'index.ts': `
          import { useSingle } from './useSingle';
          export function useCaller(offset?: { value: number }) {
            return useSingle({ contentOffsetY: offset });
          }
        `,
      },
      target,
    );

    expect(typecheckPort(port.outDir, target)).toEqual([]);
    const code = readFileSync(join(port.outDir, 'useSingle.ts'), 'utf8');
    expect(code).not.toMatch(/const\s+_contentOffsetY/);
  },
);
