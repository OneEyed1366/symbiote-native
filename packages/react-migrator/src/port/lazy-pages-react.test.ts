import { join } from 'node:path';
import { createElement } from 'react';
import type { FunctionComponent } from 'react';
import { expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/react';
import { typecheckPort } from '../oracle/typecheck';
import '../slow-compile.fixture';
import { expectLazySelection, LAZY_PAGES } from './lazy-pages.fixture';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

it('mounts a page with cloned style only after selection', async () => {
  const target = PORT_TARGET.react;
  const ported = portSource('react-lazy-pages', LAZY_PAGES, target);
  expect(statusOf(ported, 'usePages')).toBe('ported');
  expect(typecheckPort(ported.outDir, target)).toEqual([]);
  const { App }: { App: FunctionComponent } = await import(
    /* @vite-ignore */ join(ported.outDir, 'index.tsx')
  );
  const rootTag = 90_826;
  await expectLazySelection(
    () => mount(rootTag, createElement(App)),
    () => unmount(rootTag),
  );
});
