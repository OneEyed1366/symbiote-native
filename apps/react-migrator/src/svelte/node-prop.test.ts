import { join } from 'node:path';
import { tick } from 'svelte';
import { expect, it } from 'vitest';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { mountSvelteComponent } from '../../scenarios/shared/mount-component-svelte.fixture';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

const done = `
  import type { ReactNode } from 'react';
  import { Text } from 'react-native';
  export function Done({ text }: { text?: ReactNode }) {
    return <Text>{text}</Text>;
  }
`;

const port = portSource(
  'svelte-node-prop',
  {
    'Done.tsx': done,
    'index.tsx': `
      import type { ReactNode } from 'react';
      import { Text, View } from 'react-native';
      import { Done } from './Done';
      export { Done } from './Done';

      type Props = { children?: ReactNode; doneText?: ReactNode };
      export function Toolbar({ children, doneText = 'Done' }: Props) {
        return <View>
          <Done />
          <Done text={doneText} />
          <Done text={0} />
          <Done text={false} />
          <Done text={null} />
          <Done text={children} />
        </View>;
      }

      export function App() {
        return <Toolbar><Text>Save</Text></Toolbar>;
      }
    `,
  },
  PORT_TARGET.svelte,
);

it('accepts zero, empty nodes and forwarded children as optional labels', () => {
  expect(statusOf(port, 'Done')).toBe('ported');
  expect(statusOf(port, 'Toolbar')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.svelte)).toEqual([]);
});

it('keeps the slot in scope when children is renamed during destructuring', () => {
  const renamed = portSource(
    'svelte-renamed-children',
    {
      'index.tsx': `
        import type { ReactNode } from 'react';
        import { Text } from 'react-native';
        export function Label({ children: content }: { children?: ReactNode }) {
          return <Text>{content}</Text>;
        }
      `,
    },
    PORT_TARGET.svelte,
  );
  expect(statusOf(renamed, 'Label')).toBe('ported');
  expect(typecheckPort(renamed.outDir, PORT_TARGET.svelte)).toEqual([]);
});

it('rejects a plain object as a label', () => {
  const invalid = portSource(
    'svelte-invalid-node-prop',
    {
      'Done.tsx': done,
      'Caller.tsx': `
        import { Done } from './Done';
        export function Caller() {
          return <Done text={{ caption: 'Close' }} />;
        }
      `,
      'index.ts': "export { Caller } from './Caller';",
    },
    PORT_TARGET.svelte,
  );
  expect(statusOf(invalid, 'Caller')).toBe('ported');
  expect(typecheckPort(invalid.outDir, PORT_TARGET.svelte)).toEqual([
    expect.stringMatching(/Caller\.svelte: .*caption/),
  ]);
});

const { App, Done } = await import(
  /* @vite-ignore */ join(port.outDir, port.entryOut)
);

function mountLabels(component: unknown, props: Record<string, unknown>) {
  const live = createLiveTree(installRecordingFabric());
  const mounted = mountSvelteComponent(90_963, component, props);
  const labels = () =>
    live
      .findAllLive(live.appRoot(), node => node.viewName === 'RCTRawText')
      .map(node => node.props.text);
  return { mounted, labels };
}

it('renders the default label, zero and forwarded JSX while omitting empty labels', async () => {
  const { mounted, labels } = mountLabels(App, {});
  try {
    await tick();
    expect(labels()).toEqual(['Done', '0', 'Save']);
  } finally {
    mounted.unmount();
  }
});

it('replaces a string label with zero, clears it and shows the next label', async () => {
  const { mounted, labels } = mountLabels(Done, { text: 'Close' });
  try {
    await tick();
    expect(labels()).toEqual(['Close']);
    mounted.setProps({ text: 0 });
    await tick();
    expect(labels()).toEqual(['0']);
    mounted.setProps({ text: false });
    await tick();
    expect(labels()).toEqual([]);
    mounted.setProps({ text: 'Save' });
    await tick();
    expect(labels()).toEqual(['Save']);
  } finally {
    mounted.unmount();
  }
});
