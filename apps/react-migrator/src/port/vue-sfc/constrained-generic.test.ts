// A component with a constrained generic parameter still carries concrete body types
import { describe, expect, it } from 'vitest';
import '../../slow-compile.fixture';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource } from '../rules-harness';
import { PORT_TARGET } from '../targets';

const SOURCE = {
  'types.ts': 'export interface IItem { id: number; label: string; }',
  'index.tsx': [
    "import { useState } from 'react';",
    "import type { IItem } from './types';",
    'interface IBoxProps<TBase, TExt extends TBase> {',
    '  value: TExt;',
    '  label: string;',
    '}',
    'export function Box<TBase, TExt extends TBase>({ label }: IBoxProps<TBase, TExt>) {',
    '  const [items, setItems] = useState<Set<IItem>>(() => new Set());',
    '  const add = (item: IItem) => setItems(prev => new Set(prev).add(item));',
    '  const ids = Array.from(items).map(item => item.id);',
    '  return {',
    '    add,',
    '    ids,',
    '    label,',
    '  };',
    '}',
  ].join('\n'),
};

const TARGETS = [PORT_TARGET.vueSfc, PORT_TARGET.svelte];

describe.each(TARGETS)(
  'constrained generic component body types in %s',
  target => {
    it('keeps concrete state and callback types that do not reference the generic parameter', () => {
      const files = {
        ...SOURCE,
        'index.tsx': SOURCE['index.tsx'].replace(
          /return \{[\s\S]*?\};/,
          'return <text onPress={() => add({ id: ids.length, label })}>{ids.length}</text>;',
        ),
      };
      const ported = portSource(`constrained-generic-${target}`, files, target);

      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });

    it('keeps constrained generic parameter types on callbacks when the constraint is self-contained', () => {
      const files = {
        'types.ts':
          'export type ICallbacks<TA, TB extends TA> = { onEvent?: (e: TB) => void; onBase?: (e: TA) => void; };',
        'index.tsx': [
          "import { useCallback } from 'react';",
          "import type { ICallbacks } from './types';",
          'interface IHolderProps<TBase, TExt extends TBase> {',
          '  callbacks?: ICallbacks<TBase, TExt>;',
          '}',
          'export function Holder<TBase, TExt extends TBase>({ callbacks }: IHolderProps<TBase, TExt>) {',
          '  const makeHandler = useCallback(',
          '    (key: keyof ICallbacks<TBase, TExt>) => {',
          '      return (event: TExt) => {',
          '        const fn = callbacks?.[key];',
          '        if (typeof fn === "function") fn(event);',
          '      };',
          '    },',
          '    [callbacks],',
          '  );',
          '  return <view onLayout={() => makeHandler("onEvent")} />;',
          '}',
        ].join('\n'),
      };
      const ported = portSource(
        `constrained-generic-callback-${target}`,
        files,
        target,
      );

      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });
  },
);
