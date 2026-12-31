// Reads Flow's type syntax as the TypeScript it stands for, so a Flow file ports as a TS one
import type { NodePath } from '@babel/traverse';
import type {
  File,
  Node,
  ObjectTypeProperty,
  TSType,
  TSTypeElement,
} from '@babel/types';
import { babelTypes as t, traverse } from './babel-runtime.ts';
import {
  asTs,
  asTsList,
  listType,
  objectType,
} from './flow-composite-types.ts';
import { entityName, typeParts } from './flow-type-parts.ts';
import { flowLocalVisitors } from './flow-any-spread.ts';
import { typeDateMutation } from './flow-date-fields.ts';
import { convertFlowImport } from './flow-imports.ts';
import { typeResultActions } from './flow-result-actions.ts';
import {
  typeBarePromise,
  typeOptionalBeforeRequired,
  typeReturnedPromise,
} from './flow-local-inference.ts';
import {
  restFunctionType,
  typePromiseExpando,
} from './flow-promise-expando.ts';
import { declareConstructorFields } from './flow-constructor-fields.ts';
import { extendNativeProps } from './flow-native-props.ts';

// Flow's `+`, a member only read
const COVARIANT = 'plus';

const KEYWORDS: Partial<Record<Node['type'], () => TSType>> = {
  AnyTypeAnnotation: t.tsAnyKeyword,
  MixedTypeAnnotation: t.tsUnknownKeyword,
  EmptyTypeAnnotation: t.tsNeverKeyword,
  BooleanTypeAnnotation: t.tsBooleanKeyword,
  NumberTypeAnnotation: t.tsNumberKeyword,
  StringTypeAnnotation: t.tsStringKeyword,
  VoidTypeAnnotation: t.tsVoidKeyword,
  NullLiteralTypeAnnotation: t.tsNullKeyword,
  SymbolTypeAnnotation: t.tsSymbolKeyword,
};

const keyOf = (type: TSType): TSType => t.tsTypeOperator(type, 'keyof');

// Flow's utility types that TypeScript builds from other types
const UTILITIES = new Map<
  string,
  (args: readonly TSType[]) => TSType | undefined
>([
  ['$Keys', ([first]) => first && keyOf(first)],
  [
    '$Values',
    ([first]) =>
      first && t.tsIndexedAccessType(first, keyOf(t.cloneNode(first))),
  ],
  ['$Exact', ([first]) => first],
  [
    '$ElementType',
    ([first, second]) =>
      first && second && t.tsIndexedAccessType(first, second),
  ],
  [
    '$Diff',
    ([first, second]) => {
      if (first === undefined || second === undefined) return undefined;
      // A removed member can name a type that only exists in the source framework
      const members = t.isTSTypeLiteral(second) ? second.members : null;
      const keys =
        members?.flatMap(member => {
          if (!t.isTSPropertySignature(member) || member.computed) return [];
          const key = t.isIdentifier(member.key)
            ? t.stringLiteral(member.key.name)
            : member.key;
          return t.isStringLiteral(key) || t.isNumericLiteral(key)
            ? [t.tsLiteralType(key)]
            : [];
        }) ?? [];
      let removed = keyOf(second);
      if (keys.length === members?.length) {
        removed = keys.length === 0 ? t.tsNeverKeyword() : t.tsUnionType(keys);
      }
      return t.tsTypeReference(
        t.identifier('Omit'),
        t.tsTypeParameterInstantiation([first, removed]),
      );
    },
  ],
  ['$FlowFixMe', () => t.tsAnyKeyword()],
  ['Stringish', () => t.tsStringKeyword()],
  [
    '$Call',
    ([first]) =>
      first &&
      t.tsTypeReference(
        t.identifier('ReturnType'),
        t.tsTypeParameterInstantiation([first]),
      ),
  ],
  ['Object', () => t.tsAnyKeyword()],
  [
    'Function',
    args =>
      args.length > 0
        ? undefined
        : restFunctionType(t.tsAnyKeyword(), t.tsAnyKeyword()),
  ],
  // `Class<T>` is whatever constructs a `T`, but a `HostComponent` is the component itself
  [
    'Class',
    ([first]) => {
      if (first === undefined) return undefined;
      if (
        t.isTSTypeReference(first) &&
        t.isIdentifier(first.typeName, { name: 'HostComponent' })
      ) {
        return first;
      }
      const args = t.restElement(t.identifier('args'));
      args.typeAnnotation = t.tsTypeAnnotation(t.tsArrayType(t.tsAnyKeyword()));
      return t.tsConstructorType(null, [args], t.tsTypeAnnotation(first));
    },
  ],
]);

// Flow's utility types that TypeScript spells as another generic
const RENAMED_GENERICS = new Map([
  ['$ReadOnly', 'Readonly'],
  ['$ReadOnlyArray', 'ReadonlyArray'],
  ['$Shape', 'Partial'],
  ['$NonMaybeType', 'NonNullable'],
]);

const declareType = (node: Node): Node | null => {
  if (!t.isTypeAlias(node) && !t.isOpaqueType(node)) return null;
  const aliased = asTs(t.isTypeAlias(node) ? node.right : node.impltype);
  const generics = t.isTSTypeParameterDeclaration(node.typeParameters)
    ? node.typeParameters
    : null;
  return aliased && t.tsTypeAliasDeclaration(node.id, generics, aliased);
};

// Forms too long for a case of a switch, each read from the TypeScript its children became
const LONG_FORMS = new Map<string, (node: Node) => Node | null>([
  [
    'GenericTypeAnnotation',
    node => {
      if (!t.isGenericTypeAnnotation(node)) return null;
      const name = entityName(node.id);
      const args = asTsList(node.typeParameters?.params ?? []);
      if (name === null || args === null) return null;
      const renamed = t.isIdentifier(name)
        ? RENAMED_GENERICS.get(name.name)
        : undefined;
      const isReactNode =
        t.isTSQualifiedName(name) && name.right.name === 'Node';
      const reactNode = isReactNode
        ? t.tsQualifiedName(name.left, t.identifier('ReactNode'))
        : name;
      const target = renamed === undefined ? reactNode : t.identifier(renamed);
      const reference = t.tsTypeReference(
        target,
        args.length > 0 ? t.tsTypeParameterInstantiation(args) : null,
      );
      return (
        (t.isIdentifier(name) && UTILITIES.get(name.name)?.(args)) || reference
      );
    },
  ],
  ['TypeAlias', declareType],
  ['OpaqueType', declareType],
]);

// A function type and its parameters, kept apart from `typeParts` so each stays readable
function functionPart(node: Node, key: string | number | null): Node | null {
  switch (node.type) {
    // A parameter of a function type may have no name, which TypeScript asks for
    case 'FunctionTypeParam': {
      const type = asTs(node.typeAnnotation);
      if (type === null) return null;
      const id = t.identifier(
        node.name?.name ?? (key === 'rest' ? 'rest' : `arg${key}`),
      );
      id.typeAnnotation = t.tsTypeAnnotation(type);
      id.optional = node.optional;
      if (key !== 'rest') return id;
      const spread = t.restElement(t.identifier(id.name));
      spread.typeAnnotation = id.typeAnnotation;
      return spread;
    }
    case 'FunctionTypeAnnotation': {
      const returnType = asTs(node.returnType);
      const written = node.rest ? [...node.params, node.rest] : node.params;
      // The parameters are TypeScript's by now, though the type still says Flow's
      const parameters = written.filter(
        each => t.isIdentifier(each) || t.isRestElement(each),
      );
      if (returnType === null || parameters.length !== written.length)
        return null;
      const typeParameters = t.isTSTypeParameterDeclaration(node.typeParameters)
        ? node.typeParameters
        : null;
      return t.tsFunctionType(
        typeParameters,
        parameters,
        t.tsTypeAnnotation(returnType),
      );
    }
    default:
      return null;
  }
}

function propertyOf(node: ObjectTypeProperty): TSTypeElement | null {
  const value = asTs(node.value);
  if (value === null) return null;
  if (node.method && t.isTSFunctionType(value)) {
    const method = t.tsMethodSignature(
      node.key,
      value.typeParameters,
      value.parameters,
      value.typeAnnotation,
    );
    method.kind = 'method';
    method.optional = node.optional;
    return method;
  }
  const property = t.tsPropertySignature(node.key, t.tsTypeAnnotation(value));
  property.optional = node.optional;
  property.readonly = node.variance?.kind === COVARIANT;
  return property;
}

function memberOf(node: Node): TSTypeElement | null {
  switch (node.type) {
    case 'ObjectTypeIndexer': {
      const key = asTs(node.key);
      const value = asTs(node.value);
      if (key === null || value === null) return null;
      const id = t.identifier(node.id?.name ?? 'key');
      id.typeAnnotation = t.tsTypeAnnotation(key);
      const signature = t.tsIndexSignature([id], t.tsTypeAnnotation(value));
      signature.readonly = node.variance?.kind === COVARIANT;
      return signature;
    }
    case 'ObjectTypeCallProperty': {
      const value = asTs(node.value);
      const call = t.isTSFunctionType(value) ? value : null;
      return (
        call &&
        t.tsCallSignatureDeclaration(
          call.typeParameters,
          call.parameters,
          call.typeAnnotation,
        )
      );
    }
    case 'ObjectTypeProperty':
      return propertyOf(node);
    default:
      return null;
  }
}

function convert(node: Node, key: string | number | null): Node | null {
  if (t.isInterfaceDeclaration(node) && !node.typeParameters) {
    const body = asTs(node.body);
    if (!t.isTSTypeLiteral(body)) return null;
    const bases = node.extends ?? [];
    const parents = bases.flatMap(base =>
      t.isIdentifier(base.id) && !base.typeParameters
        ? [t.tsExpressionWithTypeArguments(base.id)]
        : [],
    );
    if (parents.length !== bases.length) return null;
    return t.tsInterfaceDeclaration(
      node.id,
      null,
      parents,
      t.tsInterfaceBody(body.members),
    );
  }
  const keyword = KEYWORDS[node.type];
  if (keyword) return keyword();
  return (
    LONG_FORMS.get(node.type)?.(node) ??
    listType(node) ??
    functionPart(node, key) ??
    objectType(node) ??
    memberOf(node) ??
    typeParts(node)
  );
}

const TYPE_IMPORT = 'type';

// Flow lets a value-imported constructor stand for its instance type
function valueImportedConstructor(
  path: NodePath,
  converted: Node,
): TSType | null {
  if (!t.isTSTypeReference(converted) || !t.isIdentifier(converted.typeName))
    return null;
  if (converted.typeParameters || path.scope.getBinding('InstanceType'))
    return null;
  const binding = path.scope.getBinding(converted.typeName.name);
  const declaration = binding?.path.parentPath;
  if (!declaration?.isImportDeclaration()) return null;
  if (declaration.node.importKind === TYPE_IMPORT) return null;
  if (
    t.isImportSpecifier(binding?.path.node) &&
    binding.path.node.importKind === TYPE_IMPORT
  )
    return null;
  const isInstantiated = binding?.referencePaths.some(
    ref =>
      ref.parentPath?.isNewExpression() &&
      ref.parentPath.node.callee === ref.node,
  );
  if (!isInstantiated) return null;
  return t.tsTypeReference(
    t.identifier('InstanceType'),
    t.tsTypeParameterInstantiation([
      t.tsTypeQuery(t.identifier(converted.typeName.name)),
    ]),
  );
}

// Keep call generics separate so the visitor handles one conversion at a time
function convertCallGenerics(node: Node): void {
  const isCall =
    t.isCallExpression(node) ||
    t.isNewExpression(node) ||
    t.isOptionalCallExpression(node);
  const generics: Node | undefined = isCall
    ? (node.typeArguments ?? undefined)
    : undefined;
  if (isCall && t.isTSTypeParameterInstantiation(generics)) {
    node.typeParameters = generics;
    node.typeArguments = null;
  }
}

export function convertFlowToTs(
  ast: File,
  isUntypedImport?: (specifier: string) => boolean,
): void {
  ast.program.extra = { ...ast.program.extra, fromFlow: true };
  const isFlowFile = ast.comments?.some(comment =>
    /@flow\b/.test(comment.value),
  );
  traverse(ast, {
    // Keep Flow-only inference separate from shared syntax conversion
    ...flowLocalVisitors(Boolean(isFlowFile), isUntypedImport),
    IfStatement: typeDateMutation,
    SwitchStatement: typeResultActions,
    ImportDeclaration: convertFlowImport,
    GenericTypeAnnotation: typeBarePromise,
    // Flow's `+name` on a class member is TypeScript's `readonly`
    ClassProperty({ node }) {
      if (node.variance?.kind !== COVARIANT) return;
      node.variance = null;
      node.readonly = true;
    },
    // A default makes a parameter optional on its own, and TypeScript refuses `?` beside it
    AssignmentPattern({ node }) {
      if (t.isIdentifier(node.left)) node.left.optional = false;
    },
    // Flow knows React Native's `global`, TypeScript only the `globalThis` behind it
    Identifier(path) {
      if (path.node.name !== 'global' || !path.isReferencedIdentifier()) return;
      if (path.scope.getBinding('global') !== undefined) return;
      const whole = t.callExpression(t.identifier('Object'), [
        t.identifier('globalThis'),
      ]);
      path.replaceWith(whole);
    },
    // Children first: a parent reads the TypeScript its children already are
    exit(path) {
      const { node } = path;
      if (isFlowFile && t.isClass(node)) declareConstructorFields(node);
      if (isFlowFile && t.isClassMethod(node)) {
        typeOptionalBeforeRequired(node);
        typeReturnedPromise(node);
      }
      // Flow keeps a call's generics in a field of their own, where no rule for TypeScript looks
      convertCallGenerics(node);
      const raw = convert(path.node, path.key);
      if (raw === null || path.key === null || path.container === null) return;
      const converted =
        (isFlowFile && valueImportedConstructor(path, raw)) || raw;
      const { start, end, loc } = path.node;
      t.inheritsComments(converted, path.node);
      Object.assign(converted, { start, end, loc });
      // Not `replaceWith`, which holds a Flow parent to a Flow child
      Reflect.set(path.container, path.key, converted);
    },
  });
  // Callback signatures need the converted parameter types from the first pass
  if (isFlowFile) traverse(ast, { VariableDeclarator: typePromiseExpando });
  extendNativeProps(ast.program);
}
