// Prints ported AST back to source, with or without its TypeScript syntax
import { createRequire } from 'node:module';
import type { GeneratorOptions } from '@babel/generator';
import type { NodePath } from '@babel/traverse';
import type {
  CallExpression,
  Expression,
  Node,
  ObjectProperty,
  Statement,
  TSType,
} from '@babel/types';
import { babelTypes as t, traverse } from '../source-graph.ts';
import { markOverrides } from './class-overrides.ts';

const generate: (node: Node, options?: GeneratorOptions) => { code: string } =
  createRequire(import.meta.url)('@babel/generator').default;

// A piece that may end up in a template or markup, where a line comment would swallow what follows
export const printCode = (node: Node, options?: GeneratorOptions): string =>
  generate(node, { ...options, comments: false }).code;

// A type directive changes what tsc accepts, and a license notice has to travel with its code
const TS_DIRECTIVE = /^[\s/*]*@ts-(?:ignore|expect-error)\b/;
const KEPT_COMMENT = new RegExp(`${TS_DIRECTIVE.source}|@license|@preserve`);
const shouldPrintComment = (comment: string): boolean =>
  KEPT_COMMENT.test(comment);

export function drawnElementType(): TSType {
  const member = (name: string, type: TSType, isOptional = false) => {
    const signature = t.tsPropertySignature(
      t.identifier(name),
      t.tsTypeAnnotation(type),
    );
    signature.optional = isOptional;
    return signature;
  };
  const type = t.tsUnionType([t.tsStringKeyword(), t.tsObjectKeyword()]);
  const props = t.tsObjectKeyword();
  return t.tsTypeLiteral([
    member('type', type),
    member('props', props),
    member('children', t.tsUnknownKeyword(), true),
  ]);
}

export function printModule(module: Node): string {
  if (!t.isFile(module)) return generate(module, { shouldPrintComment }).code;
  markOverrides(module);
  // A directive covers the next line only, so the lines of a file that has one stay where they were
  const comments = module.comments ?? [];
  const hasDirective = comments.some(comment =>
    TS_DIRECTIVE.test(comment.value),
  );
  return generate(module, { shouldPrintComment, retainLines: hasDirective })
    .code;
}

// A framework API called by name, noted so the file imports it
export function apiCall<TName extends string>(
  apis: Set<TName>,
  name: TName,
  args: CallExpression['arguments'],
): CallExpression {
  apis.add(name);
  return t.callExpression(t.identifier(name), args);
}

export function importedType(
  source: string,
  name: string,
  argument?: TSType,
): TSType {
  const params =
    argument === undefined ? null : t.tsTypeParameterInstantiation([argument]);
  return t.tsImportType(t.stringLiteral(source), t.identifier(name), params);
}

export function forwardedFields(
  own: TSType,
  source: string,
  name: string,
  excluded: string[],
) {
  const keys = t.tsTypeOperator(t.cloneNode(own));
  keys.operator = 'keyof';
  const omitted = [...new Set(excluded)].map(key =>
    t.tsLiteralType(t.stringLiteral(key)),
  );
  const rest = t.tsTypeReference(
    t.identifier('Exclude'),
    t.tsTypeParameterInstantiation([keys, t.tsUnionType(omitted)]),
  );
  const child = importedType(
    source,
    'ComponentProps',
    t.tsTypeQuery(t.identifier(name)),
  );
  const fields = t.tsTypeOperator(t.cloneNode(child));
  fields.operator = 'keyof';
  const shared = t.tsConditionalType(
    t.tsStringKeyword(),
    fields,
    t.tsNeverKeyword(),
    t.tsIntersectionType([rest, t.cloneNode(fields)]),
  );
  return t.tsTypeReference(
    t.identifier('Pick'),
    t.tsTypeParameterInstantiation([child, shared]),
  );
}

export function optionalPropType(name: string, type: TSType) {
  const member = t.tsPropertySignature(
    t.identifier(name),
    t.tsTypeAnnotation(type),
  );
  member.optional = true;
  return t.tsTypeLiteral([member]);
}

// `attrs` переносим отдельно, т.к. типы `class` и `style` в Vue шире нативных
export function restAttributes(name: string, attrs: Expression) {
  const rest = t.identifier(name);
  const args = t.tsTypeParameterInstantiation([
    t.tsStringKeyword(),
    t.tsUnknownKeyword(),
  ]);
  rest.typeAnnotation = t.tsTypeAnnotation(
    t.tsTypeReference(t.identifier('Record'), args),
  );
  return t.variableDeclaration('const', [t.variableDeclarator(rest, attrs)]);
}

// `{ name }`, the form a destructured setup context takes
export function shorthandProperty(name: string): ObjectProperty {
  const property = t.objectProperty(t.identifier(name), t.identifier(name));
  property.shorthand = true;
  return property;
}

const TYPE_FIELDS = [
  'typeAnnotation',
  'returnType',
  'typeParameters',
  'typeArguments',
] as const;
type ITypeField = (typeof TYPE_FIELDS)[number];

export const KEEP_TYPE_ARGUMENT = 'portedTypeArgument';

function unwrapTypeExpression(
  path: NodePath,
  carry: ITypeCarrier | undefined,
): void {
  const { node } = path;
  if (
    carry &&
    t.isTSAsExpression(node) &&
    canCarryType(node.typeAnnotation, carry)
  )
    return;
  const isWrapper =
    t.isTSAsExpression(node) ||
    t.isTSSatisfiesExpression(node) ||
    t.isTSNonNullExpression(node) ||
    t.isTSTypeAssertion(node);
  if (isWrapper) path.replaceWith(node.expression);
}

export function nonNullableField(props: string | TSType, prop: string): TSType {
  const member = t.tsIndexedAccessType(
    typeof props === 'string'
      ? t.tsTypeReference(t.identifier(props))
      : t.cloneNode(props),
    t.tsLiteralType(t.stringLiteral(prop)),
  );
  return t.tsTypeReference(
    t.identifier('NonNullable'),
    t.tsTypeParameterInstantiation([member]),
  );
}

export function handlerEventType(props: string | TSType, prop: string): TSType {
  const handler = nonNullableField(props, prop);
  const params = t.tsTypeReference(
    t.identifier('Parameters'),
    t.tsTypeParameterInstantiation([handler]),
  );
  return t.tsIndexedAccessType(params, t.tsLiteralType(t.numericLiteral(0)));
}

// The utility types a handler's `import()` type is wrapped in
const BUILT_IN_TYPES: ReadonlySet<string> = new Set([
  'Parameters',
  'NonNullable',
] as const satisfies readonly string[]);

// Says whether a script can name all of these types, and notes them for its import lines
export type ITypeCarrier = (names: string[]) => boolean;

function canCarryType(type: Node, carry: ITypeCarrier | undefined): boolean {
  const kinds = new Set<string>();
  const names: string[] = [];
  t.traverseFast(type, each => {
    if (t.isTSTypeQuery(each) && t.isTSImportType(each.exprName)) return;
    kinds.add(each.type);
    if (!t.isTSTypeReference(each)) return;
    let root = each.typeName;
    while (t.isTSQualifiedName(root)) root = root.left;
    if (t.isIdentifier(root)) names.push(root.name);
  });
  // `import()` names its own module; any other name needs a script that can import it
  const isOwn =
    kinds.has('TSImportType') && names.every(name => BUILT_IN_TYPES.has(name));
  return carry === undefined
    ? isOwn
    : !kinds.has('TSTypeQuery') && carry(names);
}

function dropTypeFields(path: NodePath, carry: ITypeCarrier | undefined): void {
  const { node } = path;
  // A cast still here is one that stays, its type with it
  if (t.isTSAsExpression(node)) return;
  for (const field of TYPE_FIELDS) {
    const key: ITypeField = field;
    if (!(key in node)) continue;
    const value = Reflect.get(node, key);
    const isAnnotation =
      key === 'typeAnnotation' && t.isTSTypeAnnotation(value);
    const keepsType =
      carry !== undefined && node.extra?.[KEEP_TYPE_ARGUMENT] === true;
    const isArgument = keepsType && t.isTSTypeParameterInstantiation(value);
    if ((isAnnotation || isArgument) && canCarryType(value, carry)) continue;
    Reflect.set(node, key, null);
  }
}

function stripInside(holder: Statement, carry?: ITypeCarrier): void {
  traverse(holder, {
    noScope: true,
    enter(path) {
      if (path.isTSTypeAnnotation() || path.isTSTypeParameterInstantiation()) {
        path.skip();
        return;
      }
      unwrapTypeExpression(path, carry);
      dropTypeFields(path, carry);
    },
  });
}

// Drops every annotation and cast, `as const` too: an SFC script carries no types yet
export function stripExpressionTypes(expression: Expression): Expression {
  const holder = t.expressionStatement(t.cloneNode(expression, true));
  stripInside(holder);
  return holder.expression;
}

export function stripStatementTypes(
  statement: Statement,
  carry?: ITypeCarrier,
): Statement {
  const holder = t.blockStatement([t.cloneNode(statement, true)]);
  stripInside(holder, carry);
  return holder.body[0] ?? statement;
}
