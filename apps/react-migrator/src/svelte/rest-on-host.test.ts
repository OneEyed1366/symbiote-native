// A rest spread onto a primitive, ported to Svelte and read back from what is committed
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAttachmentKey } from 'svelte/attachments';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  hostInstance,
  mount,
  unmount,
} from '@symbiote-native/svelte/native-view-bridge';
import {
  createLiveTree,
  installRecordingFabric,
  payloadOf,
} from '@symbiote-native/test-utils';
import { viewNameOf } from '../../fixtures/safe-area-context/scenarios';
import { PORT_TARGET } from '../port/targets';
import { portSource, statusOf } from '../port/rules-harness';

const SOURCE = `
import * as React from 'react';
import { Text } from 'react-native';

export function RestLabel({ label, ...rest }) {
  return (
    <Text numberOfLines={1} aria-label="authored" {...rest}>
      {label}
    </Text>
  );
}

export function BareLabel({ label, ...rest }) {
  return <Text {...rest} />;
}

export const RefLabel = React.forwardRef(({ label, ...rest }, ref) => {
  return (
    <Text numberOfLines={1} aria-label="authored" {...rest} ref={ref}>
      {label}
    </Text>
  );
});
`;

const { outDir } = portSource(
  'svelte-rest-on-host',
  { 'index.tsx': SOURCE },
  PORT_TARGET.svelte,
);

const KEYED_SOURCE = `
import { Text } from 'react-native';

export function KeyedLabel({ id, ...rest }) {
  return <Text key={id} {...rest} />;
}
`;

describe('a key on a primitive that takes the rest props', () => {
  it('is refused, as on any other element', () => {
    const files = { 'index.tsx': KEYED_SOURCE };
    const keyed = portSource('svelte-keyed-host', files, PORT_TARGET.svelte);

    expect(statusOf(keyed, 'KeyedLabel')).toBe(
      'key outside a list has no Svelte attribute',
    );
  });
});

// A computed path, so a component loads after the port that writes it
async function ported(name: string) {
  const module = await import(
    /* @vite-ignore */ join(outDir, `${name}.svelte`)
  );
  return module.default;
}

const ROOT_TAG = 90_620;
const TEXT_VIEW = 'RCTText';
const fabric = installRecordingFabric();
const live = createLiveTree(fabric);

const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

// What the engine's responder negotiation asks the node the caller attached to
function asksForGesture(attached: unknown): unknown {
  const node = hostInstance(attached);
  if (node === undefined) throw new Error('the attachment got no host node');
  return node.listeners?.get('startShouldSetResponder')?.({
    type: 'startShouldSetResponder',
    target: node,
    currentTarget: node,
    nativeEvent: {},
    stopPropagation: () => {},
  });
}

function committedText(): object {
  const created = fabric.find(each => each.viewName === TEXT_VIEW);
  if (!created) throw new Error(`no ${TEXT_VIEW} was created`);
  return payloadOf(live.nodeOf(created.handle).handle);
}

beforeEach(() => fabric.reset());
afterEach(() => unmount(ROOT_TAG));

const parentFile = fileURLToPath(
  new URL('./fixtures/rest-parent.svelte', import.meta.url),
);

type IReplaceRest = (next: object) => void;

async function mountUnderParent(name: string, extra: object = {}) {
  const { default: parent } = await import(/* @vite-ignore */ parentFile);
  const hosts: unknown[] = [];
  const caller: { replace?: IReplaceRest } = {};
  mount(ROOT_TAG, parent, {
    Child: await ported(name),
    onHost: (host: unknown) => void hosts.push(host),
    expose: (replace: IReplaceRest) => void (caller.replace = replace),
    ...extra,
  });
  await tick();
  async function replaceRest(next: object): Promise<void> {
    caller.replace?.(next);
    await tick();
  }
  return { hosts, replaceRest };
}

describe.each(['RestLabel', 'RefLabel'])(
  '%s under a caller that changes the rest',
  name => {
    it('commits the changed style, then none once the caller drops the prop', async () => {
      const { replaceRest } = await mountUnderParent(name);
      expect(committedText()).toMatchObject({ opacity: 0.5 });

      await replaceRest({ style: { opacity: 0.25 } });
      expect(committedText()).toMatchObject({ opacity: 0.25 });

      await replaceRest({});
      expect(Reflect.get(committedText(), 'opacity') ?? null).toBeNull();
    });

    it("does not run the caller's attachment again when a rest prop changes", async () => {
      const { hosts, replaceRest } = await mountUnderParent(name);

      await replaceRest({ style: { opacity: 0.25 } });
      await replaceRest({});

      expect(hosts.map(viewNameOf)).toEqual([TEXT_VIEW]);
    });
  },
);

describe('a primitive with no children of its own, given them through the rest', () => {
  it('paints the content and commits no `children` prop', async () => {
    await mountUnderParent('BareLabel', { hasContent: true });

    expect(live.serialize(live.appRoot())).toContain('inner words');
    expect(committedText()).not.toHaveProperty('children');
  });
});

describe.each(['RestLabel', 'RefLabel'])(
  '%s, a primitive that takes the rest props',
  name => {
    async function mounted(props: object): Promise<void> {
      mount(ROOT_TAG, await ported(name), { label: 'hi', ...props });
      await tick();
    }

    it("paints a caller's object style", async () => {
      await mounted({ style: { opacity: 0.5 } });

      expect(committedText()).toMatchObject({ opacity: 0.5 });
    });

    it('lets a rest prop win over an attribute written before the spread, as JSX does', async () => {
      await mounted({ numberOfLines: 2 });

      expect(committedText()).toMatchObject({ numberOfLines: 2 });
    });

    it("runs a caller's attachment once, on the primitive", async () => {
      const hosts: unknown[] = [];

      await mounted({
        [createAttachmentKey()]: (host: unknown) => void hosts.push(host),
      });

      expect(hosts.map(viewNameOf)).toEqual([TEXT_VIEW]);
    });

    // The engine grants a gesture on `true`, and Svelte's spread wrapper returns nothing
    it("hands the engine what a caller's handler returns", async () => {
      const hosts: unknown[] = [];

      await mounted({
        onStartShouldSetResponder: () => true,
        [createAttachmentKey()]: (host: unknown) => void hosts.push(host),
      });

      expect(asksForGesture(hosts[0])).toBe(true);
    });

    it('keeps a hyphenated attribute written beside the spread', async () => {
      await mounted({});

      expect(committedText()).toMatchObject({ 'aria-label': 'authored' });
    });

    it('commits a caller prop that is named `on...` and is no handler', async () => {
      await mounted({ onTintHint: 'soft' });

      expect(committedText()).toMatchObject({ onTintHint: 'soft' });
    });
  },
);
