// Reads Flow's type syntax as the TypeScript it stands for, so a Flow file ports as a TS one
import type { NodePath } from '@babel/traverse';
import type {
  Expression,
  File,
  ImportDeclaration,
  Node,
  Statement,
  TSEntityName,
  TSFunctionType,
  TSType,
  TSTypeElement,
} from '@babel/types';
import { babelTypes as t, traverse } from './babel-runtime.ts';
import { typeDateMutation } from './flow-date-fields.ts';
import { typeResultActions } from './flow-result-actions.ts';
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

const asTs = (node: Node | null | undefined): TSType | null =>
  t.isTSType(node) ? node : null;

function asTsList(nodes: readonly Node[]): TSType[] | null {
  const types = nodes.filter(each => t.isTSType(each));
  return types.length === nodes.length ? types : null;
}

function entityName(node: Node): TSEntityName | null {
  return t.isIdentifier(node) || t.isTSQualifiedName(node) ? node : null;
}

// `: T` once Flow's wrapper became TypeScript's
const annotated = (node: Node | null | undefined): TSType | null =>
  t.isTSTypeAnnotation(node) ? node.typeAnnotation : null;

const functionOf = (node: Node | null | undefined): TSFunctionType | null =>
  t.isTSFunctionType(node) ? node : null;

// `<A, B>` once Flow's list became TypeScript's; absent is an empty list
function typeArguments(node: Node | null | undefined): TSType[] | null {
  if (node === null || node === undefined) return [];
  return t.isTSTypeParameterInstantiation(node) ? node.params : null;
}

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
      const args = typeArguments(node.typeParameters);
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
      const call = functionOf(node.value);
      return (
        call &&
        t.tsCallSignatureDeclaration(
          call.typeParameters,
          call.parameters,
          call.typeAnnotation,
        )
      );
    }
    case 'ObjectTypeProperty': {
      const value = asTs(node.value);
      if (value === null) return null;
      const fn = node.method ? functionOf(value) : null;
      if (fn !== null) {
        const method = t.tsMethodSignature(
          node.key,
          fn.typeParameters,
          fn.parameters,
          fn.typeAnnotation,
        );
        method.kind = 'method';
        method.optional = node.optional;
        return method;
      }
      const property = t.tsPropertySignature(
        node.key,
        t.tsTypeAnnotation(value),
      );
      property.optional = node.optional;
      property.readonly = node.variance?.kind === COVARIANT;
      return property;
    }
    default:
      return null;
  }
}

// `{ ...A, b: T }` is `A & { b: T }`, and the `...` that leaves an object open has no spelling.
// The members are TypeScript's by now, the spreads still Flow's
function objectType(node: Node): TSType | null {
  if (!t.isObjectTypeAnnotation(node)) return null;
  const written: Node[] = [
    ...node.properties,
    ...(node.indexers ?? []),
    ...(node.callProperties ?? []),
  ];
  written.sort((left, right) => (left.start ?? 0) - (right.start ?? 0));
  const spreads: TSType[] = [];
  const members: TSTypeElement[] = [];
  for (const each of written) {
    const spread = t.isObjectTypeSpreadProperty(each)
      ? asTs(each.argument)
      : null;
    if (spread === null && t.isTSTypeElement(each)) {
      members.push(each);
      continue;
    }
    if (spread === null) return null;
    spreads.push(spread);
  }
  const literal = t.tsTypeLiteral(members);
  return spreads.length === 0
    ? literal
    : t.tsIntersectionType([...spreads, literal]);
}

// `getEnforcing` throws for a missing module, so the `?Spec` upstream casts it to is wide
function castOf(expression: Expression, type: TSType): Node {
  const callee = t.isCallExpression(expression) ? expression.callee : null;
  const name = t.isMemberExpression(callee) ? callee.property : callee;
  if (
    !t.isIdentifier(name, { name: 'getEnforcing' }) ||
    !t.isTSUnionType(type)
  ) {
    return t.tsAsExpression(expression, type);
  }
  const present = type.types.filter(
    each => !t.isTSNullKeyword(each) && !t.isTSUndefinedKeyword(each),
  );
  const [only] = present;
  return t.tsAsExpression(
    expression,
    present.length === 1 && only ? only : t.tsUnionType(present),
  );
}

function typeParts(node: Node): Node | null {
  switch (node.type) {
    case 'TypeAnnotation': {
      const type = asTs(node.typeAnnotation);
      return type && t.tsTypeAnnotation(type);
    }
    case 'TypeParameterDeclaration': {
      const params = node.params.filter(each => t.isTSTypeParameter(each));
      return params.length === node.params.length
        ? t.tsTypeParameterDeclaration(params)
        : null;
    }
    case 'TypeParameter':
      return t.tsTypeParameter(
        annotated(node.bound),
        asTs(node.default),
        node.name,
      );
    case 'TypeParameterInstantiation': {
      const types = asTsList(node.params);
      return types && t.tsTypeParameterInstantiation(types);
    }
    case 'QualifiedTypeIdentifier': {
      const left = entityName(node.qualification);
      return left && t.tsQualifiedName(left, node.id);
    }
    case 'TypeCastExpression': {
      const type = annotated(node.typeAnnotation);
      return type && castOf(node.expression, type);
    }
    default:
      return null;
  }
}

// Types written out of their own contents: a literal, or a list of types
function listType(node: Node): TSType | null {
  switch (node.type) {
    case 'StringLiteralTypeAnnotation':
      return t.tsLiteralType(t.stringLiteral(node.value));
    case 'BooleanLiteralTypeAnnotation':
      return t.tsLiteralType(t.booleanLiteral(node.value));
    case 'NumberLiteralTypeAnnotation': {
      const magnitude = t.numericLiteral(Math.abs(node.value));
      return t.tsLiteralType(
        node.value < 0 ? t.unaryExpression('-', magnitude) : magnitude,
      );
    }
    case 'TupleTypeAnnotation': {
      const types = asTsList(node.types);
      return types && t.tsTupleType(types);
    }
    case 'UnionTypeAnnotation': {
      const types = asTsList(node.types);
      return types && t.tsUnionType(types);
    }
    case 'IntersectionTypeAnnotation': {
      const types = asTsList(node.types);
      return types && t.tsIntersectionType(types);
    }
    default:
      return null;
  }
}

function wrappingType(node: Node): TSType | null {
  switch (node.type) {
    case 'NullableTypeAnnotation': {
      const type = asTs(node.typeAnnotation);
      return (
        type && t.tsUnionType([type, t.tsNullKeyword(), t.tsUndefinedKeyword()])
      );
    }
    case 'ArrayTypeAnnotation': {
      const element = asTs(node.elementType);
      return element && t.tsArrayType(element);
    }
    case 'TypeofTypeAnnotation': {
      const argument = asTs(node.argument);
      return t.isTSTypeReference(argument)
        ? t.tsTypeQuery(argument.typeName)
        : null;
    }
    case 'IndexedAccessType':
    case 'OptionalIndexedAccessType': {
      const object = asTs(node.objectType);
      const index = asTs(node.indexType);
      return object && index && t.tsIndexedAccessType(object, index);
    }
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
    wrappingType(node) ??
    listType(node) ??
    functionPart(node, key) ??
    objectType(node) ??
    memberOf(node) ??
    typeParts(node)
  );
}

// Types the TypeScript declarations of a module name differently than its Flow ones
const RENAMED_IMPORTS = new Map([
  ['react', new Map([['Node', 'ReactNode']])],
  [
    'react-native/Libraries/Types/CoreEventTypes',
    new Map([['SyntheticEvent', 'NativeSyntheticEvent']]),
  ],
]);

// Flow's style prop types, which TypeScript builds: `StyleProp<ViewStyle>`. The bare name is
// how a file of the old module system imports them
const STYLE_SHEETS: ReadonlySet<string> = new Set([
  'react-native/Libraries/StyleSheet/StyleSheet',
  'StyleSheet',
]);
const STYLE_PROPS = new Map([
  ['ViewStyleProp', 'ViewStyle'],
  ['TextStyleProp', 'TextStyle'],
  ['ImageStyleProp', 'ImageStyle'],
]);

const TYPES_ONLY: ImportDeclaration['importKind'] = 'type';

const fromReactNative = (name: string, args: TSType[] | null = null): TSType =>
  t.tsImportType(
    t.stringLiteral('react-native'),
    t.identifier(name),
    args && t.tsTypeParameterInstantiation(args),
  );

function declareStyleProps(path: NodePath<ImportDeclaration>): void {
  const aliases: Statement[] = [];
  const kept = path.node.specifiers.filter(specifier => {
    const imported = t.isImportSpecifier(specifier) ? specifier.imported : null;
    const style = t.isIdentifier(imported)
      ? STYLE_PROPS.get(imported.name)
      : undefined;
    if (style === undefined) return true;
    const type = fromReactNative('StyleProp', [fromReactNative(style)]);
    aliases.push(
      t.tsTypeAliasDeclaration(t.identifier(specifier.local.name), null, type),
    );
    return false;
  });
  path.node.specifiers = kept;
  // TypeScript has the other types at the root, where a port finds its own twin of each
  if (path.node.importKind === TYPES_ONLY)
    path.node.source = t.stringLiteral('react-native');
  path.insertAfter(aliases);
  if (kept.length === 0) path.remove();
}

export function convertFlowToTs(ast: File): void {
  ast.program.extra = { ...ast.program.extra, fromFlow: true };
  traverse(ast, {
    IfStatement: typeDateMutation,
    SwitchStatement: typeResultActions,
    ImportDeclaration(path) {
      const source = path.node.source.value;
      if (STYLE_SHEETS.has(source)) declareStyleProps(path);
      const renamed = RENAMED_IMPORTS.get(source);
      for (const specifier of renamed ? path.node.specifiers : []) {
        if (
          !t.isImportSpecifier(specifier) ||
          !t.isIdentifier(specifier.imported)
        )
          continue;
        const name = renamed?.get(specifier.imported.name);
        if (name !== undefined) specifier.imported = t.identifier(name);
      }
    },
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
      // Flow keeps a call's generics in a field of their own, where no rule for TypeScript looks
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
      const converted = convert(path.node, path.key);
      if (converted === null || path.key === null || path.container === null)
        return;
      const { start, end, loc } = path.node;
      t.inheritsComments(converted, path.node);
      Object.assign(converted, { start, end, loc });
      // Not `replaceWith`, which holds a Flow parent to a Flow child
      Reflect.set(path.container, path.key, converted);
    },
  });
  extendNativeProps(ast.program);
}
