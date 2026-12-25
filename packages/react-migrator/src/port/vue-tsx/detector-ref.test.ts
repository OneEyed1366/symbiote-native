import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join, normalize, sep } from 'node:path';
import { defineComponent, h, nextTick, ref } from '@vue/runtime-core';
import { getNativeTag } from '@symbiote-native/engine';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { mount, unmount } from '@symbiote-native/vue';
import ts from 'typescript';
import { afterAll, expect, it } from 'vitest';
import '../../slow-compile.fixture';
import { typecheckPort } from '../../oracle/typecheck';
import { portPackage, PORT_TARGET } from '../port-package';
import { statusOf } from '../rules-harness';

const targets = [PORT_TARGET.vueTsx, PORT_TARGET.vueSfc];
const packageRoot = join(import.meta.dirname, '../../..');
const portsRoot = join(packageRoot, '.ports');
mkdirSync(portsRoot, { recursive: true });
const scratch = mkdtempSync(join(portsRoot, 'detector-ref-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));
installRecordingFabric();

function detector(target: (typeof targets)[number], withHook: boolean) {
  const root = join(scratch, target, withHook ? 'resolved' : 'missing');
  const source = join(root, 'in');
  mkdirSync(source, { recursive: true });
  writeFileSync(
    join(source, 'index.tsx'),
    `
    import { Wrap, AnimatedWrap } from './Wrap';
    import { useViewRefHandler } from './useViewRefHandler';
    export function GestureDetector({ animated, label, capture }: {
      animated: boolean; label: string; capture: (node: unknown) => void;
    }) {
      const refHandler = useViewRefHandler(capture);
      if (animated) return <AnimatedWrap ref={refHandler} label={label} />;
      return <Wrap ref={refHandler} label={label} />;
    }
  `,
  );
  writeFileSync(
    join(source, 'Wrap.tsx'),
    `
    import { View } from 'react-native';
    export const Wrap = ({ label }: { label: string }) => <View testID={label} />;
    export const AnimatedWrap = ({ label }: { label: string }) => <View testID={label} />;
  `,
  );
  if (withHook)
    writeFileSync(
      join(source, 'useViewRefHandler.ts'),
      `
    import { useCallback } from 'react';
    export function useViewRefHandler(capture: (node: unknown) => void) {
      const refHandler = useCallback((node: unknown) => capture(node), [capture]);
      return refHandler;
    }
  `,
    );
  // Vitest matches the port transform by `/packages/react-migrator/.ports/.../<target>/`
  const output = join(root, 'out');
  return portPackage(source, output, target);
}

it.each(targets)(
  'attaches and releases each wrapper host once in %s',
  async target => {
    const result = detector(target, true);
    expect(statusOf(result, 'GestureDetector')).toBe('ported');
    expect(typecheckPort(result.outDir, target)).toEqual([]);
    const { GestureDetector } = await import(
      /* @vite-ignore */ `${result.outDir}/${result.entryOut}`
    );
    const animated = ref(false);
    const label = ref('first');
    const calls: unknown[] = [];
    const capture = (node: Parameters<typeof getNativeTag>[0] | null) => {
      if (node !== null) expect(getNativeTag(node)).toEqual(expect.any(Number));
      calls.push(node);
    };
    const render = () =>
      h(GestureDetector, {
        animated: animated.value,
        label: label.value,
        capture,
      });
    const root = 90_742;
    mount(root, defineComponent({ render }));
    try {
      await nextTick();
      expect(calls).toEqual([expect.any(Object)]);
      label.value = 'next';
      await nextTick();
      expect(calls).toHaveLength(1);
      animated.value = true;
      await nextTick();
      expect(calls).toEqual([expect.any(Object), null, expect.any(Object)]);
      expect(calls[2]).not.toBe(calls[0]);
    } finally {
      unmount(root);
    }
    expect(calls).toEqual([expect.any(Object), null, expect.any(Object), null]);
  },
);

it.each(targets)('reports a missing hook module in %s', target => {
  const result = detector(target, false);
  expect(typecheckPort(result.outDir, target)).toContainEqual(
    expect.stringContaining("Cannot find module './useViewRefHandler'"),
  );
});

it('keeps scratch files outside the package tsconfig include', () => {
  const tsconfigPath = join(packageRoot, 'tsconfig.json');
  const configFile = ts.readConfigFile(tsconfigPath, ts.sys.readFile);
  expect(configFile.error).toBeUndefined();
  detector(PORT_TARGET.vueTsx, true);
  const parsed = ts.parseJsonConfigFileContent(
    configFile.config,
    ts.sys,
    packageRoot,
  );
  expect(parsed.errors).toEqual([]);
  const inputs = parsed.fileNames.filter(file =>
    normalize(file).startsWith(scratch + sep),
  );
  expect(inputs).toEqual([]);
});
