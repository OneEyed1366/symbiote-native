import type { Binding, NodePath } from '@babel/traverse';
import type {
  ArrowFunctionExpression,
  ClassMethod,
  Expression,
  TSType,
  VariableDeclarator,
} from '@babel/types';
import { babelTypes as t, localInit } from './babel-runtime.ts';

// Flow defaults `Promise` to `unknown`, while TypeScript requires an argument
export function typeBarePromise(
  path: NodePath<import('@babel/types').GenericTypeAnnotation>,
): void {
  if (
    !t.isIdentifier(path.node.id, { name: 'Promise' }) ||
    path.node.typeParameters
  )
    return;
  if (path.scope.getBinding('Promise')) return;
  path.node.typeParameters = t.typeParameterInstantiation([
    t.mixedTypeAnnotation(),
  ]);
}

export function typeParameters(
  params: ArrowFunctionExpression['params'] | ClassMethod['params'],
): void {
  for (const param of params) {
    if (t.isIdentifier(param) && !param.typeAnnotation)
      param.typeAnnotation = t.tsTypeAnnotation(t.tsAnyKeyword());
  }
}

export function typeUnannotatedParameters(
  path: NodePath<ArrowFunctionExpression>,
  isUntypedImport?: (specifier: string) => boolean,
): void {
  const parent = path.parentPath;
  if (parent.isVariableDeclarator()) {
    if (t.isIdentifier(parent.node.id) && !parent.node.id.typeAnnotation)
      typeParameters(path.node.params);
    return;
  }
  if (!parent.isCallExpression()) return;
  const callee = parent.node.callee;
  const binding = t.isIdentifier(callee)
    ? path.scope.getBinding(callee.name)
    : undefined;
  if (binding?.path.isFunctionDeclaration()) {
    const param =
      binding.path.node.params[parent.node.arguments.indexOf(path.node)];
    if (t.isIdentifier(param) && !param.typeAnnotation) {
      typeParameters(path.node.params);
      return;
    }
  }
  if (isUntypedCallee(path, callee, isUntypedImport))
    typeParameters(path.node.params);
}

export function isAnyAnnotation(
  node: import('@babel/types').Node | null | undefined,
): boolean {
  if (t.isTSTypeAnnotation(node)) return t.isTSAnyKeyword(node.typeAnnotation);
  if (!t.isTypeAnnotation(node)) return false;
  const raw = node.typeAnnotation;
  const inner = t.isNullableTypeAnnotation(raw) ? raw.typeAnnotation : raw;
  if (t.isAnyTypeAnnotation(inner)) return true;
  return (
    t.isGenericTypeAnnotation(inner) &&
    t.isIdentifier(inner.id, { name: 'Object' }) &&
    !inner.typeParameters
  );
}

function isUntypedCallee(
  site: NodePath,
  callee: import('@babel/types').CallExpression['callee'],
  isUntypedImport?: (specifier: string) => boolean,
  visited = new Set<Binding>(),
): boolean {
  if (t.isMemberExpression(callee))
    return isUntypedCallee(site, callee.object, isUntypedImport, visited);
  if (t.isCallExpression(callee))
    return isUntypedCallee(site, callee.callee, isUntypedImport, visited);
  if (!t.isIdentifier(callee)) return false;
  const binding = site.scope.getBinding(callee.name);
  if (!binding || visited.has(binding)) return false;
  visited.add(binding);
  const declaration = binding.path.parentPath;
  if (declaration?.isImportDeclaration())
    return Boolean(isUntypedImport?.(declaration.node.source.value));
  if (isAnyAnnotation(binding.identifier.typeAnnotation)) return true;
  const initializer = localInit(site, callee.name, true);
  if (!initializer?.isExpression()) return false;
  return isUntypedCallee(
    binding.path,
    initializer.node,
    isUntypedImport,
    visited,
  );
}

function lookupIdentifierType(
  site: NodePath,
  name: string,
  isUntypedImport?: (specifier: string) => boolean,
  options: { allowArgs?: boolean; followLocal?: boolean } = {},
): TSType | null {
  const source = site.scope.getBinding(name)?.path.parentPath;
  if (source?.isImportDeclaration()) {
    if (isUntypedImport && !isUntypedImport(source.node.source.value))
      return null;
    return t.tsTypeQuery(t.identifier(name));
  }
  if (!options.followLocal) return null;
  const init = localInit(site, name, true);
  return init?.isExpression()
    ? lookupType(init, init.node, isUntypedImport, options)
    : null;
}

export function lookupType(
  site: NodePath,
  expression: Expression,
  isUntypedImport?: (specifier: string) => boolean,
  options: { allowArgs?: boolean; followLocal?: boolean } = {},
): TSType | null {
  if (t.isIdentifier(expression)) {
    return lookupIdentifierType(
      site,
      expression.name,
      isUntypedImport,
      options,
    );
  }
  if (
    t.isMemberExpression(expression) &&
    !expression.computed &&
    t.isIdentifier(expression.property)
  ) {
    const object = lookupType(
      site,
      expression.object,
      isUntypedImport,
      options,
    );
    const key = t.tsLiteralType(t.stringLiteral(expression.property.name));
    return object && t.tsIndexedAccessType(object, key);
  }
  if (!t.isCallExpression(expression) || !t.isExpression(expression.callee))
    return null;
  if (!options.allowArgs && expression.arguments.length) return null;
  const callee = lookupType(site, expression.callee, isUntypedImport, options);
  return (
    callee &&
    t.tsTypeReference(
      t.identifier('ReturnType'),
      t.tsTypeParameterInstantiation([callee]),
    )
  );
}

// TypeScript cannot infer a module variable from a write inside a function
export function typeNullableCache(
  path: NodePath<VariableDeclarator>,
  isUntypedImport: (specifier: string) => boolean,
): void {
  const { id, init } = path.node;
  if (!t.isNullLiteral(init) || !t.isIdentifier(id) || id.typeAnnotation)
    return;
  if (!path.scope.path.isProgram() || path.scope.getBinding('ReturnType'))
    return;
  const writes = path.scope.getBinding(id.name)?.constantViolations;
  if (writes?.length !== 1) return;
  const [write] = writes;
  if (
    !write.isAssignmentExpression({ operator: '=' }) ||
    !write.getFunctionParent()
  )
    return;
  const { left, right } = write.node;
  if (!t.isIdentifier(left, { name: id.name }) || !t.isCallExpression(right))
    return;
  const result = lookupType(write, right, isUntypedImport);
  if (result)
    id.typeAnnotation = t.tsTypeAnnotation(
      t.tsUnionType([result, t.tsNullKeyword()]),
    );
}

export function typeOptionalBeforeRequired(node: ClassMethod): void {
  let hasRequired = false;
  for (const param of [...node.params].reverse()) {
    if (!t.isIdentifier(param)) continue;
    if (
      !hasRequired &&
      !param.optional &&
      t.isTSTypeAnnotation(param.typeAnnotation)
    ) {
      const type = param.typeAnnotation.typeAnnotation;
      const acceptsUndefined =
        t.isTSUnionType(type) &&
        type.types.some(part => t.isTSUndefinedKeyword(part));
      if (acceptsUndefined) {
        param.optional = true;
        continue;
      }
    }
    if (!param.optional) {
      hasRequired = true;
      continue;
    }
    if (!hasRequired || !t.isTSTypeAnnotation(param.typeAnnotation)) continue;
    param.optional = false;
    param.typeAnnotation.typeAnnotation = t.tsUnionType([
      param.typeAnnotation.typeAnnotation,
      t.tsUndefinedKeyword(),
    ]);
  }
}

export function typeReturnedPromise(node: ClassMethod): void {
  if (!t.isTSTypeAnnotation(node.returnType)) return;
  const type = node.returnType.typeAnnotation;
  if (
    !t.isTSTypeReference(type) ||
    !t.isIdentifier(type.typeName, { name: 'Promise' })
  )
    return;
  const returned = [...node.body.body].reverse().find(t.isReturnStatement);
  if (!returned || !t.isIdentifier(returned.argument)) return;
  const name = returned.argument.name;
  const declaration = node.body.body
    .flatMap(statement =>
      t.isVariableDeclaration(statement) ? statement.declarations : [],
    )
    .find(item => t.isIdentifier(item.id, { name }) && !item.init);
  if (
    !declaration ||
    !t.isIdentifier(declaration.id) ||
    declaration.id.typeAnnotation
  )
    return;
  const isAssigned = node.body.body.some(statement => {
    if (
      !t.isExpressionStatement(statement) ||
      !t.isAssignmentExpression(statement.expression, { operator: '=' })
    )
      return false;
    const { left, right } = statement.expression;
    return (
      t.isIdentifier(left, { name }) &&
      t.isNewExpression(right) &&
      t.isIdentifier(right.callee, { name: 'Promise' })
    );
  });
  if (isAssigned)
    declaration.id.typeAnnotation = t.tsTypeAnnotation(t.cloneNode(type, true));
}

const CONSTRUCTOR: ClassMethod['kind'] = 'constructor';

export function typeConstructorParameters(path: NodePath<ClassMethod>): void {
  if (path.node.kind === CONSTRUCTOR) typeParameters(path.node.params);
}
