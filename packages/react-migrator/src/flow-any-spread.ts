import type { NodePath } from '@babel/traverse';
import type { CallExpression, Expression, TSEntityName } from '@babel/types';
import { babelTypes as t } from './babel-runtime.ts';
import {
  typeConstructorParameters,
  typeNullableCache,
  typeUnannotatedParameters,
} from './flow-local-inference.ts';
import { refineFlowObject } from './flow-object-refinement.ts';
import { typeFlowObjectKeys } from './flow-object-keys.ts';
import { typeFlowArray } from './flow-array-inference.ts';
import { typeFlowDictionary } from './flow-object-dictionary.ts';
import { typeCapturedReject } from './flow-promise-reject.ts';
import { typeObjectKeysReduceAccumulator } from './flow-reduce-accumulator.ts';

export function flowLocalVisitors(
  isFlowFile: boolean,
  isUntypedImport?: (specifier: string) => boolean,
) {
  return {
    ArrowFunctionExpression(
      path: NodePath<import('@babel/types').ArrowFunctionExpression>,
    ) {
      if (isFlowFile) typeUnannotatedParameters(path, isUntypedImport);
    },
    ClassMethod(path: NodePath<import('@babel/types').ClassMethod>) {
      if (isFlowFile) typeConstructorParameters(path);
    },
    CallExpression(path: NodePath<CallExpression>) {
      if (!isFlowFile) return;
      typeAnySpread(path);
      typeObjectKeysReduceAccumulator(path);
    },
    MemberExpression(path: NodePath<import('@babel/types').MemberExpression>) {
      if (isFlowFile) refineFlowObject(path);
    },
    VariableDeclarator(
      path: NodePath<import('@babel/types').VariableDeclarator>,
    ) {
      if (!isFlowFile) return;
      typeFlowArray(path);
      typeFlowDictionary(path);
      typeCapturedReject(path);
      if (isUntypedImport) typeNullableCache(path, isUntypedImport);
    },
    ForOfStatement(path: NodePath<import('@babel/types').ForOfStatement>) {
      if (isFlowFile) typeFlowObjectKeys(path);
    },
  };
}

function entityOf(node: Expression): TSEntityName | null {
  if (t.isIdentifier(node)) return t.identifier(node.name);
  if (
    !t.isMemberExpression(node) ||
    node.computed ||
    !t.isIdentifier(node.property)
  )
    return null;
  if (!t.isExpression(node.object)) return null;
  const parent = entityOf(node.object);
  return parent && t.tsQualifiedName(parent, t.identifier(node.property.name));
}

function typeAnySpread(path: NodePath<CallExpression>): void {
  const args = path.node.arguments;
  const spread = args.at(-1);
  if (!t.isSpreadElement(spread) || !t.isIdentifier(spread.argument)) return;
  if (args.slice(0, -1).some(t.isSpreadElement)) return;
  const binding = path.scope.getBinding(spread.argument.name);
  if (!binding?.path.isRestElement()) return;
  const annotation = binding.path.node.typeAnnotation;
  if (
    !t.isTSTypeAnnotation(annotation) ||
    !t.isTSAnyKeyword(annotation.typeAnnotation)
  )
    return;
  const callee = path.node.callee;
  if (!t.isExpression(callee)) return;
  const entity = entityOf(callee);
  if (!entity || path.scope.getBinding('Parameters')) return;
  const params = t.tsTypeReference(
    t.identifier('Parameters'),
    t.tsTypeParameterInstantiation([t.tsTypeQuery(entity)]),
  );
  const remaining = t.tsTypeParameter(null, null, 'Remaining');
  const pattern = t.tsTupleType([
    ...args.slice(0, -1).map(() => t.tsOptionalType(t.tsUnknownKeyword())),
    t.tsRestType(t.tsInferType(remaining)),
  ]);
  const keys = t.tsTypeOperator(
    t.tsTypeReference(t.identifier('Remaining')),
    'keyof',
  );
  const values = t.tsMappedType(
    t.tsTypeParameter(keys, null, 'Key'),
    t.tsAnyKeyword(),
  );
  const tail = t.tsConditionalType(params, pattern, values, t.tsNeverKeyword());
  spread.argument = t.tsAsExpression(spread.argument, tail);
}
