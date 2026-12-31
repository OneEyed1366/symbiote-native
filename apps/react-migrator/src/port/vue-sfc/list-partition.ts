import type { NodePath } from '@babel/traverse';
import type {
  Expression,
  Function as IFunction,
  JSXOpeningElement,
  Node,
  ObjectPattern,
  Statement,
  TSType,
} from '@babel/types';
import { babelTypes as t, findImportTarget } from '../../source-graph.ts';
import type { IReadFile } from '../../source-graph.ts';
import { unwrapCasts } from '../react-shapes.ts';
import { singleStatementOf } from './ref-ast.ts';
import { REACT_NATIVE_MODULE } from './sfc-imports.ts';
import { staticStringSet } from './static-string-set.ts';

const OBJECT_GLOBAL = 'Object';
const REF_FIELD = 'ref';

function omitKeepsData(type: TSType): boolean {
  if (t.isTSUnionType(type)) return type.types.every(omitKeepsData);
  if (!t.isTSLiteralType(type) || !t.isStringLiteral(type.literal))
    return false;
  return (
    type.literal.value === 'renderScrollComponent' ||
    type.literal.value === REF_FIELD
  );
}

function hasRequiredListProps(
  fn: NodePath<IFunction>,
  body: Statement[],
): boolean {
  const param = fn.node.params[0];
  if (!t.isIdentifier(param)) return false;
  const outer =
    t.isTSAsExpression(fn.parent) &&
    t.isTSFunctionType(fn.parent.typeAnnotation)
      ? fn.parent.typeAnnotation.parameters[0]
      : null;
  const outerAnnotation =
    outer && t.isIdentifier(outer) ? outer.typeAnnotation : null;
  const annotation = t.isTSTypeAnnotation(param.typeAnnotation)
    ? param.typeAnnotation
    : outerAnnotation;
  if (!t.isTSTypeAnnotation(annotation)) return false;
  const state = { required: false, unsafe: false };
  t.traverseFast(annotation.typeAnnotation, node => {
    if (!t.isTSTypeReference(node) || !t.isIdentifier(node.typeName)) return;
    const name = node.typeName.name;
    const imported = findImportTarget(body, name);
    if (
      imported?.module === REACT_NATIVE_MODULE &&
      imported.imported === 'FlatListProps'
    )
      state.required = true;
    if (name === 'Partial' || name === 'Pick') state.unsafe = true;
    if (name === 'Omit') {
      const params = node.typeParameters?.params ?? [];
      if (params.length !== 2 || !omitKeepsData(params[1])) state.unsafe = true;
    }
  });
  return state.required && !state.unsafe;
}

type IMethodCallParts = {
  object: string;
  method: string;
  args: Expression[];
};

function methodCallParts(node: Node): IMethodCallParts | null {
  if (!t.isCallExpression(node) || !t.isMemberExpression(node.callee))
    return null;
  const object = unwrapCasts(node.callee.object);
  const { property } = node.callee;
  if (!t.isIdentifier(object) || !t.isIdentifier(property)) return null;
  const args: Expression[] = [];
  for (const arg of node.arguments) {
    if (!t.isExpression(arg)) return null;
    args.push(arg);
  }
  return { object: object.name, method: property.name, args };
}

type IPartitionLoop = {
  key: string;
  value: string;
  test: Expression;
  alternate: Statement;
};

function partitionLoopHeader(
  statement: Statement,
  rest: string,
): IPartitionLoop | null {
  if (
    !t.isForOfStatement(statement) ||
    !t.isVariableDeclaration(statement.left)
  )
    return null;
  const decl = statement.left.declarations[0];
  if (!decl || !t.isArrayPattern(decl.id)) return null;
  const [key, value] = decl.id.elements;
  if (!t.isIdentifier(key) || !t.isIdentifier(value)) return null;
  const entries = methodCallParts(statement.right);
  if (entries?.object !== OBJECT_GLOBAL || entries.method !== 'entries')
    return null;
  if (!t.isIdentifier(entries.args[0], { name: rest })) return null;
  const branch = singleStatementOf(statement.body);
  const alternate = t.isIfStatement(branch) ? branch.alternate : null;
  if (!t.isIfStatement(branch) || !alternate) return null;
  return { key: key.name, value: value.name, test: branch.test, alternate };
}

function partitionTarget(
  statement: Statement,
  rest: string,
  file: string,
  readFile: IReadFile,
): string | null {
  const found = partitionLoopHeader(statement, rest);
  if (!found) return null;
  const membership = methodCallParts(found.test);
  if (
    !membership ||
    (membership.method !== 'includes' && membership.method !== 'has')
  )
    return null;
  if (!t.isIdentifier(membership.args[0], { name: found.key })) return null;
  const keys = staticStringSet(membership.object, file, readFile);
  if (!keys || keys.has('data')) return null;
  const fallback = singleStatementOf(found.alternate);
  if (
    !t.isExpressionStatement(fallback) ||
    !t.isAssignmentExpression(fallback.expression, { operator: '=' })
  )
    return null;
  const assign = fallback.expression;
  if (!t.isIdentifier(assign.right, { name: found.value })) return null;
  if (
    !t.isMemberExpression(assign.left, { computed: true }) ||
    !t.isIdentifier(assign.left.object)
  )
    return null;
  return t.isIdentifier(assign.left.property, { name: found.key })
    ? assign.left.object.name
    : null;
}

export function lowerListPartition(
  fn: NodePath<IFunction>,
  file: string,
  readFile: IReadFile,
): void {
  const body = fn.node.body;
  if (
    !t.isBlockStatement(body) ||
    !hasRequiredListProps(fn, readFile(file).program.body)
  )
    return;

  const patterns = body.body
    .flatMap(statement =>
      t.isVariableDeclaration(statement)
        ? statement.declarations.map(d => d.id)
        : [],
    )
    .filter(
      (id): id is ObjectPattern =>
        t.isObjectPattern(id) && t.isRestElement(id.properties.at(-1)),
    );
  const last = patterns.length === 1 ? patterns[0].properties.at(-1) : null;
  if (!t.isRestElement(last) || !t.isIdentifier(last.argument)) return;
  const rest = last.argument.name;

  const targets = body.body
    .map(statement => partitionTarget(statement, rest, file, readFile))
    .filter((name): name is string => name !== null);
  if (targets.length !== 1) return;
  const listName = targets[0];

  const spreads: { opening: JSXOpeningElement; index: number }[] = [];
  for (const statement of body.body) {
    t.traverseFast(statement, node => {
      if (!t.isJSXOpeningElement(node)) return;
      const index = node.attributes.findIndex(
        attr =>
          t.isJSXSpreadAttribute(attr) &&
          t.isIdentifier(attr.argument, { name: listName }),
      );
      if (index !== -1) spreads.push({ opening: node, index });
    });
  }
  if (spreads.length !== 1) return;

  const data = fn.scope.generateUidIdentifier('listData');
  const { opening, index } = spreads[0];
  opening.attributes.splice(
    index,
    0,
    t.jsxAttribute(
      t.jsxIdentifier('data'),
      t.jsxExpressionContainer(t.cloneNode(data)),
    ),
  );

  const restExpr = t.tsAsExpression(
    t.memberExpression(t.identifier(rest), t.identifier('data')),
    t.tsTypeOperator(t.tsArrayType(t.tsUnknownKeyword()), 'readonly'),
  );
  const binding = t.variableDeclaration('const', [
    t.variableDeclarator(t.cloneNode(data), restExpr),
  ]);
  const patternIndex = body.body.findIndex(
    statement =>
      t.isVariableDeclaration(statement) &&
      statement.declarations.some(d => d.id === patterns[0]),
  );
  body.body.splice(patternIndex + 1, 0, binding);
}
