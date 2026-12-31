import { join } from 'node:path';
import { h } from '@vue/runtime-core';
import type { Component } from '@vue/runtime-core';
import { expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/vue';
import { typecheckPort } from '../oracle/typecheck';
import '../slow-compile.fixture';
import { expectLazySelection, LAZY_PAGES } from './lazy-pages.fixture';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  '%s mounts a page with cloned style only after selection',
  async target => {
    const ported = portSource(`lazy-pages-vue/${target}`, LAZY_PAGES, target);
    expect(statusOf(ported, 'usePages')).toBe('ported');
    expect(typecheckPort(ported.outDir, target).join('\n')).toBe('');
    const entry = target === PORT_TARGET.vueTsx ? 'index.tsx' : ported.entryOut;
    const { App }: { App: Component } = await import(
      /* @vite-ignore */ join(ported.outDir, entry)
    );
    const rootTag = 90_827;
    await expectLazySelection(
      () => mount(rootTag, { render: () => h(App) }),
      () => unmount(rootTag),
    );
  },
);
