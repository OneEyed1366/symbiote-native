// Prints ported AST back to source, with or without its TypeScript syntax
import { createRequire } from 'node:module';
import ts from 'typescript';
import type { GeneratorOptions } from '@babel/generator';
import type { NodePath } from '@babel/traverse';
import type {
  CallExpression,
  Expression,
  File,
  MemberExpression,
  Node,
  ObjectProperty,
  OptionalMemberExpression,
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

export function neverRestArgs() {
  const args = t.restElement(t.identifier('args'));
  args.typeAnnotation = t.tsTypeAnnotation(t.tsArrayType(t.tsNeverKeyword()));
  return args;
}

// A type directive changes what tsc accepts, and a license notice has to travel with its code
const TS_DIRECTIVE = /^[\s/*]*@ts-(?:ignore|expect-error)\b/;
const KEPT_COMMENT = new RegExp(`${TS_DIRECTIVE.source}|@license|@preserve`);
const shouldPrintComment = (comment: string): boolean =>
  comment.startsWith('*') || KEPT_COMMENT.test(comment);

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

function joinBrokenMemberDot(
  path: NodePath<MemberExpression | OptionalMemberExpression>,
): void {
  if (path.node.computed) return;
  const obj = path.node.object.loc;
  const prop = path.node.property.loc;
  if (obj && prop && prop.start.line > obj.end.line) {
    path.node.property.loc = undefined;
  }
}

export function printModule(module: Node): string {
  if (!t.isFile(module)) return generate(module, { shouldPrintComment }).code;
  markOverrides(module);
  // A directive covers the next line only, so the lines of a file that has one stay where they were
  const comments = module.comments ?? [];
  const hasDirective = comments.some(comment =>
    TS_DIRECTIVE.test(comment.value),
  );
  // `retainLines` can split `.` and the next-line property, breaking TS parsing
  if (hasDirective) {
    traverse(module, {
      MemberExpression: joinBrokenMemberDot,
      OptionalMemberExpression: joinBrokenMemberDot,
    });
  }
  return generate(module, { shouldPrintComment, retainLines: hasDirective })
    .code;
}

export function printJavaScript(module: Node): string {
  return ts
    .transpileModule(printModule(module), {
      compilerOptions: {
        target: ts.ScriptTarget.ESNext,
        module: ts.ModuleKind.ESNext,
        verbatimModuleSyntax: true,
      },
    })
    .outputText.trimEnd();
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
export function attrsType(valueType: TSType = t.tsUnknownKeyword()): TSType {
  const args = t.tsTypeParameterInstantiation([t.tsStringKeyword(), valueType]);
  return t.tsTypeReference(t.identifier('Record'), args);
}

export function restAttributes(name: string, attrs: Expression) {
  const rest = t.identifier(name);
  rest.typeAnnotation = t.tsTypeAnnotation(attrsType());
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
export const KEEP_LOCAL_TYPE_QUERY = 'portedLocalTypeQuery';
export const KEEP_RETURN_TYPE = 'portedReturnType';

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

// Global runtime values safe to reference via `typeof` after moving into an SFC script
const GLOBAL_TYPE_QUERIES: ReadonlySet<string> = new Set([
  'setTimeout',
  'setInterval',
  'clearTimeout',
  'clearInterval',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'queueMicrotask',
] as const satisfies readonly string[]);

function canCarryType(type: Node, carry: ITypeCarrier | undefined): boolean {
  const kinds = new Set<string>();
  const names: string[] = [];
  t.traverseFast(type, each => {
    if (
      t.isTSTypeQuery(each) &&
      (each.extra?.[KEEP_LOCAL_TYPE_QUERY] === true ||
        t.isTSImportType(each.exprName) ||
        (t.isIdentifier(each.exprName) &&
          GLOBAL_TYPE_QUERIES.has(each.exprName.name)))
    ) {
      return;
    }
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

function isKeptTypeField(
  node: Node,
  key: ITypeField,
  value: Node | null | undefined,
  carry: ITypeCarrier | undefined,
): boolean {
  if (key === 'typeAnnotation') {
    return t.isTSTypeAnnotation(value) && canCarryType(value, carry);
  }
  if (carry === undefined) return false;
  if (key === 'returnType') {
    return (
      t.isTSTypeAnnotation(value) &&
      (t.isTSDeclareFunction(node) ||
        t.isTSTypePredicate(value.typeAnnotation) ||
        value.extra?.[KEEP_RETURN_TYPE] === true) &&
      canCarryType(value, carry)
    );
  }
  return (
    node.extra?.[KEEP_TYPE_ARGUMENT] === true &&
    t.isTSTypeParameterInstantiation(value) &&
    canCarryType(value, carry)
  );
}

function dropTypeFields(path: NodePath, carry: ITypeCarrier | undefined): void {
  const { node } = path;
  // A cast still here is one that stays, its type with it
  if (t.isTSAsExpression(node)) return;
  for (const field of TYPE_FIELDS) {
    const key: ITypeField = field;
    if (!(key in node)) continue;
    const value = Reflect.get(node, key);
    if (isKeptTypeField(node, key, value, carry)) continue;
    Reflect.set(node, key, null);
  }
}

export function markLocalTypeQueries(
  node: Node,
  names: ReadonlySet<string>,
): void {
  t.traverseFast(node, each => {
    if (
      t.isTSTypeQuery(each) &&
      t.isIdentifier(each.exprName) &&
      names.has(each.exprName.name)
    ) {
      each.extra = { ...each.extra, [KEEP_LOCAL_TYPE_QUERY]: true };
    }
  });
}

function paramIdentifiers(node: Node): string[] {
  if (!t.isFunction(node)) return [];
  return node.params.flatMap(param => {
    if (t.isIdentifier(param)) return [param.name];
    if (t.isAssignmentPattern(param) && t.isIdentifier(param.left))
      return [param.left.name];
    return [];
  });
}

function stripInside(holder: Statement, carry?: ITypeCarrier): void {
  const localParams = new Set<string>();
  const paramStack: string[][] = [];
  const pushParams = (node: Node) => {
    const added = paramIdentifiers(node).filter(name => !localParams.has(name));
    if (added.length === 0) return;
    for (const name of added) localParams.add(name);
    paramStack.push(added);
  };
  const popParams = (node: Node) => {
    if (paramIdentifiers(node).length === 0) return;
    const fresh = paramStack.pop();
    if (!fresh) return;
    for (const name of fresh) localParams.delete(name);
  };
  traverse(holder, {
    noScope: true,
    enter(path) {
      // `as` stores its type directly without a `TSTypeAnnotation` wrapper
      if (
        path.key === 'typeAnnotation' ||
        path.key === 'returnType' ||
        path.isTSTypeParameterInstantiation()
      ) {
        path.skip();
        return;
      }
      if (t.isTSAsExpression(path.node) && localParams.size > 0) {
        markLocalTypeQueries(path.node.typeAnnotation, localParams);
      }
      unwrapTypeExpression(path, carry);
      dropTypeFields(path, carry);
      pushParams(path.node);
    },
    exit(path) {
      popParams(path.node);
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
