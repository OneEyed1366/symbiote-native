import type { NodePath } from '@babel/traverse';
import type { CallExpression, Expression, Statement } from '@babel/types';
import type { ISymbioteNode } from '@symbiote-native/engine';
import { babelTypes as t } from '../../source-graph.ts';
import { PORT_RUNTIME, effectArguments } from './hooks.ts';
import type { IHookRules } from './hooks.ts';

export const NODE_METHODS = [
  'measure',
  'measureInWindow',
  'measureLayout',
  'setNativeProps',
  'focus',
  'blur',
] as const satisfies readonly (keyof ISymbioteNode)[];

type IAttachedHandle = {
  factory: Expression;
  call: CallExpression;
  name: string;
  keys: string[];
  usesDerivedExports?: boolean;
};

// The factory extends the actual native node after commit, and each export reads that node
export function mountedHandleStatements(
  site: NodePath<Statement>,
  { factory, call, name, keys, usesDerivedExports }: IAttachedHandle,
  rules: IHookRules,
) {
  const read = site.scope.generateUidIdentifier('readHandle');
  const mount = t.callExpression(t.identifier(PORT_RUNTIME.mountHandle), [
    factory,
    ...call.arguments.slice(2, 3),
  ]);
  mount.arguments = effectArguments(mount);
  rules.runtime.add(PORT_RUNTIME.mountHandle);
  const setup = [
    t.variableDeclaration('const', [t.variableDeclarator(read, mount)]),
  ];
  const named = new Map<string, string>();
  const member = (key: string) =>
    t.callExpression(t.cloneNode(read), [t.stringLiteral(key)]);
  if (usesDerivedExports) {
    for (const key of keys) {
      const local = site.scope.generateUidIdentifier(key);
      const value = rules.reactivity.derive(
        t.arrowFunctionExpression([], member(key)),
      );
      setup.push(
        t.variableDeclaration('const', [t.variableDeclarator(local, value)]),
      );
      named.set(key, local.name);
    }
  } else {
    const getters = keys.map(key =>
      t.objectMethod(
        'get',
        t.stringLiteral(key),
        [],
        t.blockStatement([t.returnStatement(member(key))]),
      ),
    );
    setup.push(
      t.variableDeclaration('const', [
        t.variableDeclarator(t.identifier(name), t.objectExpression(getters)),
      ]),
    );
  }
  return { setup, named };
}
