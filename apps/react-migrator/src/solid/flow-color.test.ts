import { join } from 'node:path';
import { expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

it('infers the processed color payload passed to a Flow callback factory', async () => {
  const port = portSource(
    'flow-color-table',
    {
      'types.js': `// @flow
      export type Props = { primary?: { label?: string, tint?: string }, theme?: string, token: string };
    `,
      'factory.js': `// @flow
      import type { Props } from './types';
      import { processColor } from 'react-native';
      type Processed = { title: string, tint: $Call<typeof processColor> };
      type Input = { buttons: { ok: Processed }, theme: Props['theme'], token: Props['token'] };
      type Send = (Input) => mixed;
      export function create(theme: Props['theme']): Send {
        return ({ buttons }: Input) => theme ? buttons : null;
      }
    `,
      'index.js': `// @flow
      import type { Props } from './types';
      import { processColor as color } from 'react-native';
      import { create } from './factory';
      export function send(props: Props) {
        const { primary, theme: token } = props;
        const publish = create(token);
        const buttons = { ok: { ...primary, tint: color(primary?.tint) } };
        return publish({ buttons, token: props.token });
      }
    `,
    },
    PORT_TARGET.solid,
  );
  expect(typecheckPort(port.outDir, PORT_TARGET.solid)).toEqual([]);
  const { send } = await import(
    /* @vite-ignore */ join(port.outDir, port.entryOut)
  );
  expect(
    send({ token: 'id', theme: 'dark', primary: { label: 'OK' } }),
  ).toEqual({ ok: { label: 'OK', tint: undefined } });
  expect(send({ token: 'id', primary: { label: 'OK' } })).toBeNull();
});
