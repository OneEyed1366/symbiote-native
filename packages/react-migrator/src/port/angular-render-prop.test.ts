// A render prop that hands back an element, and a helper that draws one, ported to Angular
import '@angular/compiler';
import '../slow-compile.fixture';
import {
  Component,
  computed,
  Injector,
  runInInjectionContext,
  signal,
} from '@angular/core';
import {
  mount,
  registerComposedComponent,
  unmount,
} from '@symbiote-native/angular';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { describe, expect, it } from 'vitest';
import { buildAngularPort } from '../angular/aot-build';
import { typecheckPort } from '../oracle/typecheck';
import { PORT_TARGET } from './port-package';
import { STATIC_CHILD_LABELS } from './component-children.fixture';
import { expectLazySelection, LAZY_PAGES } from './lazy-pages.fixture';
import { portSource, statusOf } from './rules-harness';

it.each(['direct', 'options'])(
  'mounts a keyed page only after selection in Angular (%s)',
  async mode => {
    const target = PORT_TARGET.angular;
    const app = `App${mode}`;
    const pager = `Pager${mode}`;
    const source = LAZY_PAGES['index.tsx']
      .replaceAll('Pager', pager)
      .replace('App', app);
    const hook = LAZY_PAGES['pages.tsx'];
    const files = {
      'pages.tsx':
        mode === 'direct'
          ? hook
          : hook.replace(
              'usePages(children: ReactNode)',
              'usePages({ children }: { children: ReactNode })',
            ),
      'screen.tsx':
        mode === 'direct'
          ? source
          : source.replace('usePages(children)', 'usePages({ children })'),
      'index.ts': "export * from './screen';",
    };
    const port = portSource(`angular-lazy-pages-${mode}`, files, target);
    expect(statusOf(port, pager)).toBe('ported');
    expect(statusOf(port, app)).toBe('ported');
    expect(typecheckPort(port.outDir, target)).toEqual([]);
    const aot = `${port.outDir}-aot`;
    buildAngularPort(port.outDir, [port.entryOut], aot);
    const barrel = await import(/* @vite-ignore */ `${aot}/index.js`);
    expect(barrel).not.toHaveProperty(pager);
    const App = barrel[app];
    const root = 90_922;
    await expectLazySelection(
      () => mount(root, App),
      () => unmount(root),
    );
  },
);

it('registers a static item whose render throws null', async () => {
  const port = portSource(
    'angular-static-data-item',
    STATIC_CHILD_LABELS,
    PORT_TARGET.angular,
  );
  expect(port.entries.filter(entry => entry.reason)).toEqual([]);
  const aot = `${port.outDir}-aot`;
  buildAngularPort(port.outDir, [port.entryOut], aot);
  const { App, Item } = await import(/* @vite-ignore */ `${aot}/index.js`);
  const direct = () =>
    runInInjectionContext(Injector.create({ providers: [] }), () =>
      new Item().ngOnInit(),
    );
  await expect(Promise.resolve().then(direct)).rejects.toBeNull();
  const root = 90_923;
  const live = createLiveTree(installRecordingFabric());
  mount(root, App);
  try {
    await new Promise(resolve => setTimeout(resolve, 0));
    const list = live.findLive(
      live.appRoot(),
      node => node.props.testID === 'list',
    );
    expect(list?.props.accessibilityLabel).toBe('a');
  } finally {
    unmount(root);
  }
});

const SOURCE = [
  "import type { ReactElement } from 'react';",
  "import { Text, View } from 'react-native';",
  'const defaultRenderLoading = () => (',
  '  <View>',
  '    <Text>loading</Text>',
  '  </View>',
  ');',
  'type IFrameProps = { isLoading: boolean; renderLoading?: () => ReactElement };',
  'export function Frame({ isLoading, renderLoading }: IFrameProps) {',
  '  let other: ReactElement | undefined;',
  '  if (isLoading) {',
  '    other = (renderLoading || defaultRenderLoading)();',
  '  }',
  '  return (',
  '    <View>',
  '      <View />',
  '      {other}',
  '    </View>',
  '  );',
  '}',
].join('\n');

const ported = portSource(
  'angular-render-prop',
  { 'index.tsx': SOURCE },
  PORT_TARGET.angular,
);

describe('a render prop that hands back an element, in an angular port', () => {
  it('ports the helper that draws and the component that holds its result', () => {
    expect(statusOf(ported, 'defaultRenderLoading')).toBe('ported');
    expect(statusOf(ported, 'Frame')).toBe('ported');
  });

  it('passes tsc', () => {
    expect(typecheckPort(ported.outDir, PORT_TARGET.angular)).toEqual([]);
  });
});

// As `SvgXml` / `SvgUri`: an early return of a fallback value lowers to a guarded fragment child
const GUARDED_FALLBACK = [
  "import type { ReactNode } from 'react';",
  "import { View } from 'react-native';",
  'type IBoxProps = { isBroken: boolean; fallback?: ReactNode };',
  'export function Box({ isBroken, fallback }: IBoxProps) {',
  '  if (isBroken) return fallback ?? null;',
  '  return <View testID="ok" />;',
  '}',
].join('\n');

it.each([
  ['NestedPages', '<View {...props}>{pages}</View>'],
  ['AttributePages', '<View {...props} children={pages} />'],
  ['InputPages', '<View {...props} children={pages} />'],
])(
  'draws keyed pages in %s and preserves an existing page',
  async (name, markup) => {
    const isInput = name === 'InputPages';
    const source = isInput
      ? `
    import { Children, type ReactNode, useState } from 'react';
    import type { ViewProps } from 'react-native';
    type IOptions = { children: ReactNode };
    export function usePages({ children }: IOptions) {
      const [limit, setLimit] = useState(2);
      const items = Children.toArray(children);
      return {
        pages: items.map((item, index) => index < limit ? item : <View testID="placeholder" />),
        showAll: () => setLimit(items.length),
      };
    }
    export function InputPages({ ...props }: ViewProps) {
      const { pages } = usePages({ children: props.children });
      return ${markup};
    }
  `
      : `
    import type { ReactElement } from 'react';
    type IProps = { renderPages: () => ReactElement[]; collapsable?: boolean };
    export function ${name}({ renderPages, ...props }: IProps) {
      const pages = renderPages();
      return ${markup};
    }
  `;
    const result = portSource(
      `angular-render-${name}`,
      {
        'index.tsx': `
    import { View } from 'react-native';
    export const drawPage = (key: string, testID: string) => <View key={key} testID={testID} />;
    ${source}
  `,
      },
      PORT_TARGET.angular,
    );
    expect(statusOf(result, name)).toBe('ported');
    expect(typecheckPort(result.outDir, PORT_TARGET.angular)).toEqual([]);
    const aotDir = `${result.outDir}-aot`;
    buildAngularPort(result.outDir, [result.entryOut], aotDir);
    const { [name]: PageList, drawPage } = await import(
      /* @vite-ignore */ `${aotDir}/index.js`
    );
    const first = drawPage('first', 'first-page');
    const visible = signal([first]);
    const fabric = installRecordingFabric();
    const live = createLiveTree(fabric);

    const selector = `render-pages-${name.toLowerCase()}`;
    const binding = isInput ? 'children' : 'renderPages';
    @Component({
      selector,
      imports: [PageList],
      template: `<${name} [${binding}]="pages()" />`,
    })
    class App {
      readonly pages = computed(() => {
        const shown = visible();
        return isInput ? shown : () => shown;
      });
    }

    registerComposedComponent(selector);
    const rootTag = 90_708;
    const settle = () => new Promise(resolve => setTimeout(resolve, 0));
    mount(rootTag, App);
    try {
      await settle();
      const shownPages = () =>
        live.findAllLive(
          live.appRoot(),
          node => typeof node.props.testID === 'string',
        );
      const [before] = shownPages();
      expect(shownPages().map(node => node.props.testID)).toEqual([
        'first-page',
      ]);
      const last = drawPage('last', 'last-page');
      visible.set([last, first]);
      await settle();
      expect(shownPages().map(node => node.props.testID)).toEqual([
        'last-page',
        'first-page',
      ]);
      expect(shownPages()[1]?.handle).toBe(before?.handle);
    } finally {
      unmount(rootTag);
    }
  },
);

const guarded = portSource(
  'angular-guarded-fallback',
  { 'index.tsx': GUARDED_FALLBACK },
  PORT_TARGET.angular,
);

describe('a guarded fallback value in an angular fragment', () => {
  it('is ported and passes tsc', () => {
    expect(statusOf(guarded, 'Box')).toBe('ported');
    expect(typecheckPort(guarded.outDir, PORT_TARGET.angular)).toEqual([]);
  });
});
