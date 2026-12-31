// Props handed on by a spread reach the element, those the component reads by name included
import { defineComponent, h, nextTick } from '@vue/runtime-core';
import type { Component } from '@vue/runtime-core';
import { afterEach, describe, expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/vue';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const HEAD = [
  "import { View } from 'react-native';",
  'export type IProps = { testID?: string; accessibilityLabel?: string; nativeID?: string };',
];
const BARE = [
  ...HEAD,
  'export function Box(props: IProps) {',
  '  return <View {...props} />;',
  '}',
];
const READ = [
  ...HEAD,
  'export function Box(props: IProps) {',
  '  const hint = `${props.accessibilityLabel} hint`;',
  '  return <View {...props} accessibilityHint={hint} />;',
  '}',
];
// A prop read by name and written again over the spread
const OVERRIDDEN = [
  ...HEAD,
  'export function Box(props: IProps) {',
  '  const label = `${props.accessibilityLabel}!`;',
  '  return <View {...props} accessibilityLabel={label} />;',
  '}',
];
// The object itself goes to a function, which no spread stands for
const PASSED = [
  ...HEAD,
  'export const idOf = (props: IProps) => props.testID;',
  'export function Box(props: IProps) {',
  '  return <View nativeID={idOf(props)} />;',
  '}',
];

// The caller's `nativeID` beats the one before the spread only when passed, which no name says
const EARLIER = [
  ...HEAD,
  'export function Box(props: IProps) {',
  '  const hint = `${props.nativeID} hint`;',
  '  return <View nativeID="own" {...props} accessibilityHint={hint} />;',
  '}',
];
const SHADOWED = [
  ...HEAD,
  'export function Box(props: IProps) {',
  '  const { testID } = props;',
  "  return <View>{['a'].map((testID) => <View key={testID} {...props} />)}</View>;",
  '}',
];
const DEFAULTED = [
  ...HEAD,
  'export function Box(props: IProps) {',
  "  const { testID = 'box' } = props;",
  '  return <View {...props} accessibilityHint={testID} />;',
  '}',
];

const REST_READ = [
  ...HEAD,
  'type IBoxProps = IProps & { suffix: string; onLayout?: () => void };',
  'export function Box({ suffix, ...props }: IBoxProps) {',
  '  return <View {...props} accessibilityHint={`${props.accessibilityLabel}${suffix}`} onLayout={() => props.onLayout?.()} />;',
  '}',
];

const BODY_REST = [
  ...HEAD,
  'type IBoxProps = IProps & { suffix: string; onLayout?: () => void };',
  'export function Box(props: IBoxProps) {',
  '  const { suffix, ...rest } = props;',
  '  const onLayout = () => props.onLayout?.();',
  '  return <View {...rest} accessibilityHint={`${props.accessibilityLabel}${suffix}`} onLayout={onLayout} />;',
  '}',
];
const REST_MUTATED = [
  ...HEAD,
  'export function Box(props: IProps) {',
  '  const { testID, ...rest } = props;',
  "  rest.nativeID = 'overwritten';",
  '  return <View {...rest} testID={testID} accessibilityHint={props.nativeID} />;',
  '}',
];

const RESPONDER_REST = [
  "import { View, type ViewProps } from 'react-native';",
  "import type { GestureResponderEvent } from 'react-native';",
  'export function Box({ ...props }: ViewProps) {',
  '  const onMove = (event: GestureResponderEvent) => props.onMoveShouldSetResponder?.(event) ?? false;',
  '  return <View {...props} onMoveShouldSetResponder={onMove} />;',
  '}',
].join('\n');

it.each([
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.svelte,
  PORT_TARGET.angular,
])('types a forwarded rest responder in %s', target => {
  const output = portSource(
    `rest-responder/${target}`,
    { 'index.tsx': RESPONDER_REST },
    target,
  );
  expect(statusOf(output, 'Box')).toBe('ported');
  expect(typecheckPort(output.outDir, target)).toEqual([]);
});

const ASSET_SOURCE_REST = [
  "import { Image, View, type ImageSourcePropType } from 'react-native';",
  'const resolveSource = (value: ImageSourcePropType) => Image.resolveAssetSource(value);',
  'type IProps = { source?: ImageSourcePropType; nativeID?: string };',
  'export function Box({ source, ...rest }: IProps) {',
  '  const resolved = resolveSource(source as ImageSourcePropType);',
  '  return <View {...rest} accessibilityLabel={String(resolved ?? rest.nativeID)} />;',
  '}',
].join('\n');

it('accepts an omitted source in a Svelte asset resolver wrapper', () => {
  const ported = portSource(
    'rest-asset-resolver-svelte',
    { 'index.tsx': ASSET_SOURCE_REST },
    PORT_TARGET.svelte,
  );
  expect(statusOf(ported, 'Box')).toBe('ported');
  expect(typecheckPort(ported.outDir, PORT_TARGET.svelte)).toEqual([]);
});

it('accepts an omitted source in a ported asset resolver wrapper', async () => {
  const ported = portSource(
    'rest-asset-resolver',
    { 'index.tsx': ASSET_SOURCE_REST },
    PORT_TARGET.vueSfc,
  );
  expect(statusOf(ported, 'Box')).toBe('ported');
  expect(typecheckPort(ported.outDir, PORT_TARGET.vueSfc)).toEqual([]);
  const { Box }: { Box: Component } = await import(
    /* @vite-ignore */ `${ported.outDir}/index.ts`
  );
  host.reset();
  mount(
    ROOT_TAG,
    defineComponent({ render: () => h(Box, { nativeID: 'fallback' }) }),
  );
  try {
    await nextTick();
    const view = host.find(node => node.props.nativeID === 'fallback');
    expect(view?.props.accessibilityLabel).toBe('fallback');
  } finally {
    unmount(ROOT_TAG);
  }
});

const TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
];

describe.each(TARGETS)('props spread onto the root, in a %s port', target => {
  it.each([
    ['bare', BARE],
    ['read', READ],
    ['overridden', OVERRIDDEN],
    ['body-rest', BODY_REST],
  ])('is ported where they are %s, and passes tsc', (label, source) => {
    const files = { 'index.tsx': source.join('\n') };
    const ported = portSource(`whole-${label}-${target}`, files, target);

    expect(statusOf(ported, 'Box')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });

  it.each([
    ['passed', PASSED],
    ['rest-mutated', REST_MUTATED],
    ['earlier', EARLIER],
    ['shadowed', SHADOWED],
    ['defaulted', DEFAULTED],
  ])('is still refused where they are %s', (label, source) => {
    const files = { 'index.tsx': source.join('\n') };
    const ported = portSource(`whole-${label}-${target}`, files, target);

    expect(statusOf(ported, 'Box')).toContain('props taken whole');
  });
});

const ROOT_TAG = 90_640;
const files = { 'index.tsx': READ.join('\n') };
const run = portSource('whole-read-run', files, PORT_TARGET.vueSfc);
const port: { Box: Component } = await import(
  /* @vite-ignore */ `${run.outDir}/index.ts`
);
const host = installRecordingFabric();

describe('props spread onto the root, at run time', () => {
  afterEach(() => unmount(ROOT_TAG));

  it.each([
    [PORT_TARGET.vueSfc, 'parameter', REST_READ],
    [PORT_TARGET.vueTsx, 'parameter', REST_READ],
    [PORT_TARGET.vueSfc, 'body', BODY_REST],
    [PORT_TARGET.vueTsx, 'body', BODY_REST],
  ] as const)(
    'reads and forwards a rest prop in %s from the %s',
    async (target, location, lines) => {
      const source = { 'index.tsx': lines.join('\n') };
      const ported = portSource(
        `rest-read/${location}/${target}`,
        source,
        target,
      );
      const entry = target === PORT_TARGET.vueTsx ? 'index.tsx' : 'index.ts';
      const { Box }: { Box: Component } = await import(
        /* @vite-ignore */ `${ported.outDir}/${entry}`
      );
      host.reset();
      const events: string[] = [];
      mount(
        ROOT_TAG,
        defineComponent({
          render: () =>
            h(Box, {
              testID: 'rest-box',
              accessibilityLabel: 'Page',
              suffix: ' ready',
              onLayout: () => events.push('layout'),
            }),
        }),
      );
      await nextTick();
      const view = host.find(node => node.props.testID === 'rest-box');
      expect(view?.props).toMatchObject({
        accessibilityLabel: 'Page',
        accessibilityHint: 'Page ready',
      });
      host.fireEvent(Object(view?.instanceHandle), 'topLayout', {});
      expect(events).toEqual(['layout']);
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    },
  );

  it('reach the native view, the one read by name too', async () => {
    const given = {
      testID: 'box',
      accessibilityLabel: 'Label',
      nativeID: 'native',
    };

    mount(ROOT_TAG, defineComponent({ render: () => h(port.Box, given) }));
    await nextTick();

    const view = host.find(node => node.props.testID === 'box');
    expect(view?.props).toMatchObject({
      ...given,
      accessibilityHint: 'Label hint',
    });
  });
});
