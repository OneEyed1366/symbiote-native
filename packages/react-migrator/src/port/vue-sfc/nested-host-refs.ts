import type { NodePath } from '@babel/traverse';
import type { BlockStatement } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { REACT_API } from '../react-shapes.ts';
import { hostNodeType } from '../react-types.ts';
import { hookNameOf } from './hooks.ts';
import type { IHookRules } from './hooks.ts';

export function isLocalRef(
  name: string,
  body: NodePath<BlockStatement>,
  rules: IHookRules,
): boolean {
  const declaration = body.scope.getBinding(name)?.path;
  if (!declaration?.isVariableDeclarator()) return false;
  const { init } = declaration.node;
  return (
    t.isCallExpression(init) && hookNameOf(init, rules) === REACT_API.useRef
  );
}

function isNativeHostRef(
  body: NodePath<BlockStatement>,
  rules: IHookRules,
  name: string | null,
): name is string {
  if (name === null || !isLocalRef(name, body, rules)) return false;
  const declaration = body.scope.getBinding(name)?.path;
  if (!declaration?.isVariableDeclarator()) return false;
  const { init } = declaration.node;
  if (!t.isCallExpression(init)) return false;
  const [current] = init.typeParameters?.params ?? [];
  const types = t.isTSUnionType(current) ? current.types : [current];
  return types.some(
    each =>
      t.isTSTypeLiteral(each) &&
      each.members.some(
        member =>
          t.isTSPropertySignature(member) &&
          t.isIdentifier(member.key, { name: 'handlerTag' }),
      ),
  );
}

export function nativeHostRefs(
  body: NodePath<BlockStatement>,
  rules: IHookRules,
  names: (string | null)[],
): ReadonlySet<string> {
  const found = new Set<string>();
  for (const name of names) {
    if (isNativeHostRef(body, rules, name)) found.add(name);
  }
  return found;
}

export function typeNestedHostRef(
  body: NodePath<BlockStatement>,
  rules: IHookRules,
  name: string | null,
): void {
  if (!isNativeHostRef(body, rules, name)) return;
  const declaration = body.scope.getBinding(name)?.path;
  if (!declaration?.isVariableDeclarator()) return;
  const { init } = declaration.node;
  if (!t.isCallExpression(init)) return;
  const [current] = init.typeParameters?.params ?? [];
  if (!current) return;
  init.typeParameters = t.tsTypeParameterInstantiation([
    t.tsIntersectionType([hostNodeType('@symbiote-native/vue'), current]),
  ]);
}
