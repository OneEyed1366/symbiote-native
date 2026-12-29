import type { NodePath } from '@babel/traverse';
import type {
  CallExpression,
  CatchClause,
  Expression,
  NewExpression,
  TSEntityName,
  VariableDeclarator,
} from '@babel/types';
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
    VariableDeclarator(path: NodePath<VariableDeclarator>) {
      if (!isFlowFile) return;
      typeFlowArray(path);
      typeFlowDictionary(path);
      typeCapturedReject(path);
      typeConditionalTupleSpread(path);
      if (isUntypedImport) typeNullableCache(path, isUntypedImport);
    },
    CatchClause(path: NodePath<CatchClause>) {
      if (isFlowFile) typeCatchClause(path);
    },
    NewExpression(path: NodePath<NewExpression>) {
      if (isFlowFile) typeUnresolvedPromise(path);
    },
    ForOfStatement(path: NodePath<import('@babel/types').ForOfStatement>) {
      if (isFlowFile) typeFlowObjectKeys(path);
    },
  };
}

function asConst(expr: Expression): Expression {
  if (t.isTSAsExpression(expr)) return expr;
  return t.tsAsExpression(expr, t.tsTypeReference(t.identifier('const')));
}

function isSpreadOf(
  branch: Expression,
  name: string,
): branch is import('@babel/types').ArrayExpression {
  return (
    t.isArrayExpression(branch) &&
    branch.elements.some(
      el => t.isSpreadElement(el) && t.isIdentifier(el.argument, { name }),
    )
  );
}

// Preserves tuple types when a conditional picks between a const array and a spread extension
function typeConditionalTupleSpread(path: NodePath<VariableDeclarator>): void {
  const { id, init } = path.node;
  if (!t.isIdentifier(id) || id.typeAnnotation) return;
  if (!t.isConditionalExpression(init)) return;
  const pairs: [Expression, Expression][] = [
    [init.consequent, init.alternate],
    [init.alternate, init.consequent],
  ];
  const pair = pairs.find(
    (
      entry,
    ): entry is [
      import('@babel/types').Identifier,
      import('@babel/types').ArrayExpression,
    ] => t.isIdentifier(entry[0]) && isSpreadOf(entry[1], entry[0].name),
  );
  if (!pair) return;
  const [base, spread] = pair;
  const binding = path.scope.getBinding(base.name);
  if (!binding?.constant || !binding.path.isVariableDeclarator()) return;
  const baseInit = binding.path.node.init;
  if (!t.isArrayExpression(baseInit) && !t.isTSAsExpression(baseInit)) return;
  const extra = spread.elements.slice(1);
  if (!extra.every(el => t.isIdentifier(el))) return;
  if (t.isArrayExpression(baseInit)) binding.path.node.init = asConst(baseInit);
  id.typeAnnotation = t.tsTypeAnnotation(
    t.tsTypeOperator(
      t.tsTupleType([
        t.tsRestType(t.tsTypeQuery(t.identifier(base.name))),
        ...extra.map(el => t.tsOptionalType(t.tsTypeQuery(el))),
      ]),
      'readonly',
    ),
  );
}

function typeCatchClause(path: NodePath<CatchClause>): void {
  const param = path.node.param;
  if (t.isIdentifier(param) && !param.typeAnnotation)
    param.typeAnnotation = t.tsTypeAnnotation(t.tsAnyKeyword());
}

function typeUnresolvedPromise(path: NodePath<NewExpression>): void {
  const { node } = path;
  if (!t.isIdentifier(node.callee, { name: 'Promise' })) return;
  if (node.typeParameters || node.typeArguments) return;
  const executor = path.get('arguments.0');
  if (
    Array.isArray(executor) ||
    (!executor.isArrowFunctionExpression() && !executor.isFunctionExpression())
  )
    return;
  const resolve = executor.node.params[0];
  if (!t.isIdentifier(resolve)) return;
  const binding = executor.scope.getBinding(resolve.name);
  if (binding && binding.referencePaths.length === 0)
    node.typeParameters = t.tsTypeParameterInstantiation([t.tsNeverKeyword()]);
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
