// Module-level React API lowerings: contexts, effect-hook aliases, and native host ComponentRef
import { parse } from 'node:path';
import type { NodePath } from '@babel/traverse';
import type {
  Expression,
  Node,
  Program,
  Statement,
  TSTypeReference,
} from '@babel/types';
import {
  DEFAULT_EXPORT,
  babelTypes as t,
  importedNameOf,
  resolveModule,
} from '../source-graph.ts';
import type { IReadFile } from '../source-graph.ts';
import {
  exportTarget,
  importOf,
  isNativeCodegenCall,
  variableInitializer,
} from './native-views.ts';
import { COMPONENT_BASES } from './class-components.ts';
import {
  NAMESPACE,
  REACT_API,
  REACT_MODULE,
  isCreateContext,
  reactBindings,
  reactImportOf,
  unwrapCasts,
} from './react-shapes.ts';
import { hostNodeType } from './react-types.ts';
import { importedTypeName } from './open-types.ts';
import { EFFECT_HOOKS, PORT_RUNTIME } from './vue-sfc/hooks.ts';
import { REACT_NATIVE_MODULE } from './vue-sfc/sfc-imports.ts';
import type { IFileRun } from './vue-sfc/statement-forms.ts';

const BRIDGE_FACTORY = PORT_RUNTIME.contextBridge;
const SPEC_SOURCE = /NativeComponent(\.[jt]sx?)?$/;
const MAX_HOST_HOPS = 4;
const REF_NAMES = ['ComponentRef', 'ElementRef'] as const;
const HOST_REF_NAMES: ReadonlySet<string> = new Set<(typeof REF_NAMES)[number]>(
  REF_NAMES,
);
const EXTRA_CONTROLS = ['DrawerLayoutAndroid'] as const;
const EXTRA_NATIVE_CONTROLS: ReadonlySet<string> = new Set<
  (typeof EXTRA_CONTROLS)[number]
>(EXTRA_CONTROLS);
const HOST_COMPONENT_TYPE = 'HostComponent';

type IHostRefSource = {
  file: string;
  readFile: IReadFile;
};

// `createContext<T>(fallback)` becomes `createContextBridge<T>('Name', fallback)`
export function portContext(
  declaration: NodePath<Statement>,
  run: IFileRun,
): boolean {
  const declarator = declaration.isVariableDeclaration()
    ? declaration.node.declarations[0]
    : undefined;
  const isDefault = declaration.isExportDefaultDeclaration();
  const call = isDefault ? declaration.node.declaration : declarator?.init;
  if (!t.isCallExpression(call) || !isCreateContext(call, run.react))
    return false;
  const id = declarator?.id;
  if (!isDefault && !t.isIdentifier(id)) return false;
  const name = t.isIdentifier(id) ? id.name : parse(run.file).name;
  const [fallback] = call.arguments;
  call.callee = t.identifier(BRIDGE_FACTORY);
  call.arguments = [
    t.stringLiteral(name),
    t.isExpression(fallback) ? fallback : t.identifier('undefined'),
  ];
  if (!isDefault) run.contexts.add(name);
  run.runtime.add(BRIDGE_FACTORY);
  return true;
}

function isNamespaceEffect(
  value: Node,
  scope: NodePath<Statement>,
  react: Map<string, string>,
): boolean {
  if (!t.isMemberExpression(value) || value.computed) return false;
  if (!t.isIdentifier(value.object) || !t.isIdentifier(value.property))
    return false;
  return (
    reactImportOf(scope, value.object.name, react) === NAMESPACE &&
    EFFECT_HOOKS.has(value.property.name)
  );
}

function isEffectHookRef(
  node: Node,
  scope: NodePath<Statement>,
  react: Map<string, string>,
): boolean {
  const value = unwrapCasts(node);
  if (t.isConditionalExpression(value)) {
    return (
      isEffectHookRef(value.consequent, scope, react) &&
      isEffectHookRef(value.alternate, scope, react)
    );
  }
  if (isNamespaceEffect(value, scope, react)) return true;
  if (!t.isIdentifier(value)) return false;
  return EFFECT_HOOKS.has(reactImportOf(scope, value.name, react) ?? '');
}

function effectAliasWrapper(run: IFileRun): Expression {
  const effect = t.identifier('effect');
  effect.typeAnnotation = t.tsTypeAnnotation(
    t.tsFunctionType(null, [], t.tsTypeAnnotation(t.tsUnknownKeyword())),
  );
  const deps = t.identifier('deps');
  deps.optional = true;
  const readonlyDeps = t.tsTypeOperator(t.tsArrayType(t.tsUnknownKeyword()));
  readonlyDeps.operator = 'readonly';
  deps.typeAnnotation = t.tsTypeAnnotation(readonlyDeps);
  const dep = t.identifier('dependency');
  const mapped = t.callExpression(
    t.memberExpression(t.identifier('deps'), t.identifier('map')),
    [t.arrowFunctionExpression([dep], t.arrowFunctionExpression([], dep))],
  );
  const getters = t.conditionalExpression(
    t.binaryExpression('===', t.identifier('deps'), t.identifier('undefined')),
    t.identifier('undefined'),
    mapped,
  );
  const call = t.expressionStatement(
    t.callExpression(t.identifier(PORT_RUNTIME.effect), [
      t.identifier('effect'),
      getters,
    ]),
  );
  const boxed = run.reactivity.box(
    t.arrowFunctionExpression([], t.identifier('undefined')),
  );
  return t.arrowFunctionExpression(
    [effect, deps],
    t.blockStatement([call, t.returnStatement(boxed)]),
  );
}

// `const useX = cond ? React.useLayoutEffect : React.useEffect` lowers to `runEffect`
export function portEffectAlias(
  declaration: NodePath<Statement>,
  run: IFileRun,
): boolean {
  if (!declaration.isVariableDeclaration()) return false;
  const [declarator, ...others] = declaration.node.declarations;
  if (others.length > 0 || !t.isIdentifier(declarator?.id)) return false;
  const { init } = declarator;
  if (!init || !isEffectHookRef(init, declaration, run.react)) return false;
  const wrapper = effectAliasWrapper(run);
  const unwrapped = unwrapCasts(init);
  // Keep the condition read so locals like `isDOM`/`isReactNative` do not trip `noUnusedLocals`
  declarator.init = t.isConditionalExpression(unwrapped)
    ? t.sequenceExpression([unwrapped.test, wrapper])
    : wrapper;
  run.runtime.add(PORT_RUNTIME.effect);
  return true;
}

function followImportedHost(
  source: IHostRefSource,
  body: Statement[],
  local: string,
  hops: number,
): boolean {
  const imp = importOf(body, local);
  if (!imp) return false;
  if (SPEC_SOURCE.test(imp.source.value)) return true;
  const target = resolveModule(source.file, imp.source.value);
  const spec = imp.specifiers.find(each => each.local.name === local);
  if (target === null || spec === undefined) return false;
  return resolvesToNativeHost(
    { file: target, readFile: source.readFile },
    importedNameOf(spec),
    hops + 1,
  );
}

function exportedExpression(
  body: Statement[],
  name: string,
): Expression | null {
  const exported = exportTarget(body, name);
  if (exported === null) {
    return name === DEFAULT_EXPORT ? null : variableInitializer(body, name);
  }
  if ('expression' in exported) return exported.expression;
  return (
    variableInitializer(body, exported.local) ?? t.identifier(exported.local)
  );
}

function resolvesToNativeHost(
  source: IHostRefSource,
  name: string,
  hops = 0,
): boolean {
  if (hops > MAX_HOST_HOPS) return false;
  const body = source.readFile(source.file).program.body;
  const expr = exportedExpression(body, name);
  if (!expr) return false;
  if (t.isTSAsExpression(expr)) {
    const { typeAnnotation } = expr;
    if (
      t.isTSTypeReference(typeAnnotation) &&
      t.isIdentifier(typeAnnotation.typeName, { name: HOST_COMPONENT_TYPE })
    )
      return true;
  }
  const unwrapped = unwrapCasts(expr);
  if (isNativeCodegenCall(unwrapped)) return true;
  if (!t.isIdentifier(unwrapped)) return false;
  return followImportedHost(source, body, unwrapped.name, hops);
}

function isExtraHostRefTarget(
  local: string,
  program: Program,
  source?: IHostRefSource,
): boolean {
  const imp = importOf(program.body, local);
  const spec = imp?.specifiers.find(each => each.local.name === local);
  if (!imp || !spec) return false;
  const imported = importedNameOf(spec);
  if (imp.source.value === REACT_NATIVE_MODULE)
    return EXTRA_NATIVE_CONTROLS.has(imported);
  if (!source) return false;
  const target = resolveModule(source.file, imp.source.value);
  return (
    target !== null &&
    resolvesToNativeHost({ file: target, readFile: source.readFile }, imported)
  );
}

function hostRefKind(
  path: NodePath<TSTypeReference>,
  react: Map<string, string>,
): string | undefined {
  const { typeName } = path.node;
  if (t.isTSQualifiedName(typeName) && t.isIdentifier(typeName.left)) {
    return reactImportOf(path, typeName.left.name, react) === NAMESPACE
      ? typeName.right.name
      : undefined;
  }
  return t.isIdentifier(typeName)
    ? reactImportOf(path, typeName.name, react)
    : undefined;
}

// Retypes `ComponentRef<typeof X>` for RN controls & cast native-component wrappers
export function retypeNativeHostRefs(
  statement: NodePath<Statement>,
  run: IFileRun,
  source?: IHostRefSource,
): void {
  const react = reactBindings(run.program, true);
  const program = run.program.node;
  statement.traverse({
    TSTypeReference(path) {
      const refKind = hostRefKind(path, react);
      if (!refKind || !HOST_REF_NAMES.has(refKind)) return;
      const [arg] = path.node.typeParameters?.params ?? [];
      if (!t.isTSTypeQuery(arg) || !t.isIdentifier(arg.exprName)) return;
      const local = arg.exprName.name;
      const binding = path.scope.getBinding(local);
      if (binding && binding.scope !== path.scope.getProgramParent()) return;
      if (!isExtraHostRefTarget(local, program, source)) return;
      path.replaceWith(hostNodeType(run.reactivity.hostAdapter));
    },
  });
}

// `useRef<ScrollView>` and `ComponentRef<typeof ScrollView>` refer to the same host
export function retypeScrollCells(
  statement: NodePath<Statement>,
  run: IFileRun,
): void {
  statement.traverse({
    CallExpression(path) {
      const types = path.get('typeParameters');
      if (!types.isTSTypeParameterInstantiation()) return;
      const [cell] = types.get('params');
      if (!cell?.isTSTypeReference()) return;
      if (importedTypeName(cell, REACT_NATIVE_MODULE) !== 'ScrollView') return;
      if (!path.get('callee').referencesImport(REACT_MODULE, REACT_API.useRef))
        return;
      cell.replaceWith(hostNodeType(run.reactivity.hostAdapter));
    },
  });
}

// A web host can receive a React instance from another renderer
export function isWebInstanceCheck(
  path: NodePath,
  imported: string,
  file: string,
): boolean {
  if (!/\.web\.[jt]sx?$/.test(file)) return false;
  let ctor = path;
  if (imported === NAMESPACE) {
    const member = path.parentPath;
    if (
      !member?.isMemberExpression({ computed: false }) ||
      member.node.object !== path.node
    )
      return false;
    const { property } = member.node;
    if (!t.isIdentifier(property) || !COMPONENT_BASES.has(property.name))
      return false;
    ctor = member;
  } else if (!COMPONENT_BASES.has(imported)) return false;
  const test = ctor.parentPath;
  return (
    test?.isBinaryExpression({ operator: 'instanceof' }) === true &&
    test.node.right === ctor.node
  );
}
