import type { Binding, NodePath, Scope } from '@babel/traverse';
import type { CallExpression, Program, TSType } from '@babel/types';
import { ENGINE } from '../oracle/runtime-mock.ts';
import {
  babelTypes as t,
  importedNameOf,
  resolveModule,
} from '../source-graph.ts';
import { hostTag, lowerNativeTagValues } from './native-tag-values.ts';
import { keepBareImport, nativeSpecOf } from './native-views.ts';
import { unwrapCasts } from './react-shapes.ts';
import { projectScrollFactory } from './svelte/refresh-factory.ts';
import { PORT_TARGET } from './targets.ts';
import {
  REACT_NATIVE_MODULE,
  type IPackageState,
} from './vue-sfc/sfc-imports.ts';

// Проверяем импорт, т.к. локальные `Image` и `Animated` могут скрывать имена из RN
function isNativeMethod(
  path: NodePath<CallExpression>,
  owner: string,
  method: string,
): boolean {
  const { callee, arguments: args } = path.node;
  return (
    args.length === 1 &&
    t.isMemberExpression(callee, { computed: false }) &&
    t.isIdentifier(callee.property, { name: method }) &&
    t.isIdentifier(callee.object) &&
    isNativeImport(path.scope, callee.object.name, owner)
  );
}

function spreadsNumericAsset(path: NodePath<CallExpression>): boolean {
  const [source] = path.node.arguments;
  const variable = path.parentPath;
  if (
    !t.isIdentifier(source) ||
    !variable.isVariableDeclarator() ||
    !t.isIdentifier(variable.node.id)
  )
    return false;
  const parameter = path.scope.getBinding(source.name)?.path.node;
  if (
    !t.isIdentifier(parameter) ||
    !t.isTSTypeAnnotation(parameter.typeAnnotation)
  )
    return false;
  if (!t.isTSNumberKeyword(parameter.typeAnnotation.typeAnnotation))
    return false;
  const binding = variable.scope.getBinding(variable.node.id.name);
  if (!binding?.constant || !binding.referenced) return false;
  const refs = binding.referencePaths;
  if (
    !refs.every(
      ref =>
        ref.parentPath?.isSpreadElement() &&
        ref.parentPath.parentPath.isObjectExpression(),
    )
  )
    return false;
  if (refs.some(needsAssetUri)) return true;
  for (const ref of refs)
    ref.replaceWith(
      t.logicalExpression(
        '??',
        t.cloneNode(variable.node.id),
        t.objectExpression([]),
      ),
    );
  return false;
}

function needsAssetUri(ref: NodePath): boolean {
  const result = ref.parentPath?.parentPath;
  if (!result?.isObjectExpression() || !result.parentPath.isReturnStatement())
    return false;
  if (
    result.node.properties.some(
      prop =>
        t.isObjectProperty(prop) && t.isIdentifier(prop.key, { name: 'uri' }),
    )
  )
    return false;
  const fn = result.getFunctionParent();
  const annotation = fn?.node.returnType;
  if (
    t.isTSTypeAnnotation(annotation) &&
    t.isTSTypeLiteral(annotation.typeAnnotation)
  ) {
    return annotation.typeAnnotation.members.some(
      member =>
        t.isTSPropertySignature(member) &&
        !member.optional &&
        t.isIdentifier(member.key, { name: 'uri' }),
    );
  }
  const declaration = fn?.parentPath;
  if (
    !declaration?.isVariableDeclarator() ||
    !t.isIdentifier(declaration.node.id)
  )
    return false;
  const binding = declaration.scope.getBinding(declaration.node.id.name);
  return (
    binding?.referencePaths.some(site => {
      const call = site.parentPath;
      if (!call?.isCallExpression() || call.node.callee !== site.node)
        return false;
      const target = call.parentPath;
      if (!target.isVariableDeclarator()) return false;
      const { id } = target.node;
      return (
        t.isObjectPattern(id) &&
        id.properties.some(
          prop =>
            t.isObjectProperty(prop) &&
            t.isIdentifier(prop.key, { name: 'uri' }),
        )
      );
    }) ?? false
  );
}

function acceptsUnknownSource(read: NodePath): boolean {
  const parent = read.parentPath;
  if (!parent) return false;
  if (
    parent.isUnaryExpression({ operator: 'typeof' }) ||
    parent.isTSAsExpression()
  )
    return true;
  if (parent.isCallExpression()) {
    return (
      t.matchesPattern(parent.node.callee, 'JSON.stringify') &&
      !read.scope.getBinding('JSON') &&
      read.key === 0
    );
  }
  return guardedByType(read, 'string');
}

function guardedByType(read: NodePath, type: 'string' | 'number'): boolean {
  if (!read.isIdentifier()) return false;
  const branch = read.findParent(path => path.key === 'consequent')?.parentPath;
  if (
    !branch?.isIfStatement() ||
    branch.getFunctionParent() !== read.getFunctionParent()
  )
    return false;
  const check = t.binaryExpression(
    '===',
    t.unaryExpression('typeof', read.node),
    t.stringLiteral(type),
  );
  return (
    t.isNodesEquivalent(branch.node.test, check) &&
    branch.scope.getBinding(read.node.name) ===
      read.scope.getBinding(read.node.name)
  );
}

// Тип `number` известен только внутри ветки, сам парсер принимает и другие источники
function typeGuardedSource(call: NodePath<CallExpression>): void {
  const [source] = call.node.arguments;
  if (!t.isIdentifier(source)) return;
  const binding = call.scope.getBinding(source.name);
  if (!binding?.constant || !binding.path.isIdentifier()) return;
  const parameter = binding.path.node;
  const fn = call.getFunctionParent();
  if (
    parameter.typeAnnotation ||
    !fn?.isFunctionDeclaration() ||
    !fn.node.params.includes(parameter)
  )
    return;
  const [argument] = call.get('arguments');
  if (!argument || !guardedByType(argument, 'number')) return;
  if (
    binding.referencePaths.every(
      read => read.node === source || acceptsUnknownSource(read),
    )
  ) {
    parameter.typeAnnotation = t.tsTypeAnnotation(t.tsUnknownKeyword());
  }
}

// Adapter `resolveAssetSource` returns `unknown`; RN's asset result carries a string `uri`
function typeAssetResolution(path: NodePath<CallExpression>): void {
  if (path.parentPath.isTSAsExpression()) return;
  const uri = t.tsPropertySignature(
    t.identifier('uri'),
    t.tsTypeAnnotation(t.tsStringKeyword()),
  );
  const type: TSType = t.tsUnionType([
    t.tsTypeLiteral([uri]),
    t.tsNullKeyword(),
    t.tsUndefinedKeyword(),
  ]);
  path.replaceWith(t.tsAsExpression(t.cloneNode(path.node), type));
  path.skip();
}

export function lowerImageAssets(program: NodePath<Program>): void {
  const resolver = program.scope.generateUidIdentifier('requireImageAsset');
  let used = false;
  program.traverse({
    CallExpression(path) {
      if (!isNativeMethod(path, 'Image', 'resolveAssetSource')) return;
      const parent = path.parentPath;
      const readsUri =
        parent.isMemberExpression({ computed: false }) &&
        t.isIdentifier(parent.node.property, { name: 'uri' });
      if (!readsUri && !spreadsNumericAsset(path)) {
        typeAssetResolution(path);
        return;
      }
      if (readsUri) typeGuardedSource(path);
      path.node.callee = t.cloneNode(resolver);
      path.node.arguments.push(t.stringLiteral(readsUri ? 'uri' : 'spread'));
      used = true;
    },
  });
  if (!used) return;
  const specifier = t.importSpecifier(
    resolver,
    t.identifier('requireImageAsset'),
  );
  program.unshiftContainer(
    'body',
    t.importDeclaration([specifier], t.stringLiteral(ENGINE)),
  );
}

function isHostFactory(
  scope: Scope,
  name: string,
  file: string,
  state: IPackageState,
): boolean {
  const factory = scope.getBinding(name)?.path;
  if (!factory?.isImportDefaultSpecifier()) return false;
  const declaration = factory.parentPath.node;
  if (!t.isImportDeclaration(declaration)) return false;
  const target = resolveModule(file, declaration.source.value);
  return (
    target !== null && state.exportsOf.get(target)?.forwardsDefaultHost === true
  );
}

function lowerWrappedHost(
  binding: Binding,
  file: string,
  state: IPackageState,
): void {
  const { path } = binding;
  if (!binding.constant || !path.isVariableDeclarator()) return;
  const { init } = path.node;
  if (!t.isCallExpression(init) || !t.isIdentifier(init.callee)) return;
  if (!isHostFactory(path.scope, init.callee.name, file, state)) return;
  const [host] = init.arguments;
  if (!t.isExpression(host)) return;
  const original = unwrapCasts(host);
  if (!t.isIdentifier(original)) return;
  const native = nativeSpecOf(file, original.name, state.readFile);
  const tag = hostTag(host, path.scope, state) ?? native?.viewName;
  if (!tag) return;
  init.arguments[0] = t.stringLiteral(tag);
  projectScrollFactory(init, tag, file, state);
  path.node.extra = { ...path.node.extra, forwardsHost: true };
  if (!native) return;
  // Registration survives pruning when the last component value becomes a tag
  const program = path.scope.getProgramParent();
  program.crawl();
  if (
    program.path.isProgram() &&
    !program.getBinding(original.name)?.referenced
  )
    keepBareImport(program.path, original.name);
}

function isExportedComponent(
  file: string,
  binding: NodePath,
  source: string,
  state: IPackageState,
): boolean {
  if (!binding.isImportSpecifier()) return false;
  const target = resolveModule(file, source);
  const exported = target && state.exportsOf.get(target);
  const name = importedNameOf(binding.node);
  return (
    !!exported &&
    (exported.components.includes(name) ||
      exported.componentValues?.includes(name) === true)
  );
}

function isSvelteAnimatedTarget(
  path: NodePath<CallExpression>,
  name: string,
  context: {
    program: NodePath<Program>;
    file: string;
    state: IPackageState;
    localComponents?: ReadonlySet<string>;
  },
): boolean {
  const { program, file, state, localComponents } = context;
  const resolved = path.scope.getBinding(name);
  if (
    localComponents?.has(name) &&
    (!resolved || resolved.scope === program.scope)
  )
    return true;
  const binding = resolved?.path;
  const declaration = binding?.parentPath?.node;
  if (!binding || !t.isImportDeclaration(declaration)) return false;
  if (binding.isImportDefaultSpecifier()) {
    return (
      declaration.source.value.endsWith(state.sfcExtension) ||
      nativeSpecOf(file, name, state.readFile) !== null
    );
  }
  return isExportedComponent(file, binding, declaration.source.value, state);
}

export function lowerAnimatedImports(
  program: NodePath<Program>,
  file: string,
  state: IPackageState,
  localComponents?: ReadonlySet<string>,
): void {
  lowerNativeTagValues(program, state);
  const forwardsVueHost =
    state.target === PORT_TARGET.vueSfc || state.target === PORT_TARGET.vueTsx;
  const forwardsCompiledHost =
    state.target === PORT_TARGET.solid || state.target === PORT_TARGET.svelte;
  if (forwardsVueHost || forwardsCompiledHost) {
    for (const binding of Object.values(program.scope.bindings))
      lowerWrappedHost(binding, file, state);
  }
  if (state.target !== PORT_TARGET.svelte) return;
  const context = { program, file, state, localComponents };
  program.traverse({
    CallExpression(path) {
      if (!isNativeMethod(path, 'Animated', 'createAnimatedComponent')) return;
      const [component] = path.node.arguments;
      if (!t.isIdentifier(component)) return;
      if (!isSvelteAnimatedTarget(path, component.name, context)) return;
      // В Svelte движок привязывает анимируемые значения прямо к нативному узлу
      path.replaceWith(component);
    },
  });
}

export function isNativeImport(
  scope: Scope,
  local: string,
  imported: string,
): boolean {
  const binding = scope.getBinding(local)?.path;
  const declaration = binding?.parentPath?.node;
  return (
    binding?.isImportSpecifier() === true &&
    importedNameOf(binding.node) === imported &&
    t.isImportDeclaration(declaration) &&
    declaration.source.value === REACT_NATIVE_MODULE
  );
}

export function stringifyPlatformVersion(program: NodePath<Program>): void {
  program.traverse({
    CallExpression({ node, scope }) {
      if (
        !t.isIdentifier(node.callee, { name: 'parseInt' }) ||
        scope.getBinding('parseInt')
      )
        return;
      const [version] = node.arguments;
      if (!t.isMemberExpression(version, { computed: false })) return;
      const { object, property } = version;
      if (
        !t.isIdentifier(property, { name: 'Version' }) ||
        !t.isIdentifier(object)
      )
        return;
      if (
        !isNativeImport(scope, object.name, 'Platform') ||
        scope.getBinding('String')
      )
        return;
      node.arguments[0] = t.callExpression(t.identifier('String'), [version]);
    },
  });
}
