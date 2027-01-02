import { existsSync } from 'node:fs';
import type { NodePath } from '@babel/traverse';
import type { Identifier } from '@babel/types';
import {
  babelTypes as t,
  plainTwinOf,
  type IReadFile,
} from '../../source-graph.ts';
import { exportTarget } from '../native-views.ts';
import { isFunctionValue, isHookName } from '../react-shapes.ts';

export type IHookSource = { file: string; readFile: IReadFile };

// Metro loads the native hook while TypeScript reads its plain fallback
export function hookFallback(
  declaration: NodePath,
  id: Identifier,
  alias: Identifier,
  source: IHookSource,
) {
  if (!id.typeAnnotation || isHookName(alias.name)) return null;
  const binding = declaration.scope.getBinding(alias.name);
  if (!binding?.constant || !binding.path.isVariableDeclarator()) return null;
  const fallback = binding.path.node.init;
  if (!t.isArrowFunctionExpression(fallback) || fallback.params.length)
    return null;
  const native = source.file.replace(/\.ts$/, '.native.ts');
  if (!existsSync(native) || plainTwinOf(native) !== source.file) return null;
  const target = exportTarget(source.readFile(native).program.body, id.name);
  if (!target || !('expression' in target)) return null;
  const implementation = target.expression;
  if (!isFunctionValue(implementation)) return null;
  if (!implementation.params.every(param => t.isIdentifier(param))) return null;
  const params = implementation.params.map(() =>
    declaration.scope.generateUidIdentifier('input'),
  );
  return t.arrowFunctionExpression(
    params,
    t.callExpression(t.cloneNode(alias), []),
  );
}
