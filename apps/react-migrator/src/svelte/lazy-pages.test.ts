import { join } from 'node:path';
import { mount, unmount } from '@symbiote-native/svelte/native-view-bridge';
import { expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { expectLazySelection, LAZY_PAGES } from '../port/lazy-pages.fixture';
import { portSource, statusOf } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

it('mounts a keyed page only after selection in Svelte', async () => {
  const target = PORT_TARGET.svelte;
  const port = portSource('svelte-lazy-pages', LAZY_PAGES, target);
  expect(statusOf(port, 'App')).toBe('ported');
  expect(typecheckPort(port.outDir, target)).toEqual([]);
  const { App } = await import(
    /* @vite-ignore */ join(port.outDir, port.entryOut)
  );
  const root = 90_921;
  await expectLazySelection(
    () => mount(root, App),
    () => unmount(root),
  );
});
