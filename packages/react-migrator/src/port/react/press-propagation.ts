import type { NodePath } from '@babel/traverse';
import type {
  File,
  Function as BabelFunction,
  JSXOpeningElement,
  ObjectPattern,
  Program,
  TSType,
  TSTypeReference,
} from '@babel/types';
import {
  DEFAULT_EXPORT,
  babelTypes as t,
  importedNameOf,
  parseFile,
  resolveModule,
  someNode,
  traverse,
} from '../../source-graph.ts';
import type { IReadFile } from '../../source-graph.ts';
import { importOf } from '../native-views.ts';
import type { IPackageState } from '../vue-sfc/package-state.ts';
import {
  componentExportNames,
  exportKey,
  resolveReexportKey,
} from './press-exports.ts';
import {
  GESTURE_EVENT_NAME,
  PRESS_PROP,
  isHostPressTarget,
  replaceGestureEvent,
  retargetTypeAliasMember,
} from './press-handler.ts';

const REACT_FC_WRAPPER_NAMES = [
  'FC',
  'FunctionComponent',
  'PropsWithChildren',
] as const;
type IReactFcWrapper = (typeof REACT_FC_WRAPPER_NAMES)[number];
const PROPS_WRAPPER_NAMES = [
  'Omit',
  'Pick',
  'Partial',
  'Readonly',
  ...REACT_FC_WRAPPER_NAMES,
] as const;
type IPropsWrapper = (typeof PROPS_WRAPPER_NAMES)[number];
const PROPS_WRAPPERS: ReadonlySet<string> = new Set<IPropsWrapper>(
  PROPS_WRAPPER_NAMES,
);
const REACT_FC_WRAPPERS: ReadonlySet<string> = new Set<IReactFcWrapper>(
  REACT_FC_WRAPPER_NAMES,
);

type IPressContext = {
  fn: NodePath<BabelFunction>;
  file: string;
  program: NodePath<Program>;
  programs: ReadonlyMap<string, NodePath<Program>>;
  retargetedExports: Set<string>;
  tags: ReadonlySet<string>;
  readFile: IPackageState['readFile'];
  localToProp: ReadonlyMap<string, string>;
  propsRefs: readonly NodePath<TSTypeReference>[];
};

function defaultTargetName(
  binding: NonNullable<ReturnType<NodePath['scope']['getBinding']>>,
  localName: string,
): string | null {
  if (!binding.path.isObjectPattern()) return null;
  for (const prop of binding.path.node.properties) {
    if (!t.isObjectProperty(prop) || !t.isAssignmentPattern(prop.value))
      continue;
    if (
      t.isIdentifier(prop.value.left, { name: localName }) &&
      t.isIdentifier(prop.value.right)
    )
      return prop.value.right.name;
  }
  return null;
}

function resolvedBindingOf(opening: NodePath<JSXOpeningElement>) {
  const { name } = opening.node;
  if (!t.isJSXIdentifier(name)) return null;
  const initial = opening.scope.getBinding(name.name);
  if (!initial) return null;
  const fallback = defaultTargetName(initial, name.name);
  return fallback ? (opening.scope.getBinding(fallback) ?? null) : initial;
}

function hasPressTargetRef(
  opening: NodePath<JSXOpeningElement>,
  ctx: Pick<IPressContext, 'file' | 'retargetedExports' | 'tags' | 'readFile'>,
): boolean {
  if (isHostPressTarget(opening, ctx.tags)) return true;
  const spec = resolvedBindingOf(opening)?.path;
  if (!spec?.isImportDefaultSpecifier() && !spec?.isImportSpecifier())
    return false;
  const decl = spec.parentPath;
  if (!decl.isImportDeclaration()) return false;
  const resolved = resolveModule(ctx.file, decl.node.source.value);
  if (!resolved) return false;
  const imported = spec.isImportDefaultSpecifier()
    ? DEFAULT_EXPORT
    : importedNameOf(spec.node);
  const key = resolveReexportKey(resolved, imported, ctx.readFile);
  return key !== null && ctx.retargetedExports.has(key);
}

function isWrapperType(typeName: TSTypeReference['typeName']): boolean {
  if (t.isIdentifier(typeName)) return PROPS_WRAPPERS.has(typeName.name);
  if (!t.isTSQualifiedName(typeName) || !t.isIdentifier(typeName.right))
    return false;
  return REACT_FC_WRAPPERS.has(typeName.right.name);
}

function collectTypeNames(
  node: TSType | null | undefined,
  program: NodePath<Program>,
  out: NodePath<TSTypeReference>[],
): void {
  if (!node) return;
  if (t.isTSIntersectionType(node)) {
    for (const each of node.types) collectTypeNames(each, program, out);
    return;
  }
  if (!t.isTSTypeReference(node)) return;
  const firstParam = node.typeParameters?.params[0];
  if (isWrapperType(node.typeName) && firstParam) {
    collectTypeNames(firstParam, program, out);
    return;
  }
  program.traverse({
    TSTypeReference(path) {
      if (path.node !== node) return;
      out.push(path);
      path.stop();
    },
  });
}

function propsPatternOf(fn: NodePath<BabelFunction>): ObjectPattern | null {
  const [first] = fn.node.params;
  if (t.isObjectPattern(first)) return first;
  if (!t.isIdentifier(first) || !t.isBlockStatement(fn.node.body)) return null;
  for (const stmt of fn.node.body.body) {
    if (!t.isVariableDeclaration(stmt)) continue;
    for (const decl of stmt.declarations) {
      if (
        t.isObjectPattern(decl.id) &&
        t.isIdentifier(decl.init, { name: first.name })
      )
        return decl.id;
    }
  }
  return null;
}

function componentPropsRefs(
  fn: NodePath<BabelFunction>,
  program: NodePath<Program>,
): NodePath<TSTypeReference>[] {
  const [first] = fn.node.params;
  if (!first || (!t.isObjectPattern(first) && !t.isIdentifier(first)))
    return [];
  const out: NodePath<TSTypeReference>[] = [];
  if (t.isTSTypeAnnotation(first.typeAnnotation)) {
    collectTypeNames(first.typeAnnotation.typeAnnotation, program, out);
    return out;
  }
  const parent = fn.parentPath;
  if (!parent.isVariableDeclarator() || !t.isIdentifier(parent.node.id))
    return out;
  const annotation = parent.node.id.typeAnnotation;
  if (t.isTSTypeAnnotation(annotation))
    collectTypeNames(annotation.typeAnnotation, program, out);
  return out;
}

function propKeyByLocal(pattern: ObjectPattern): Map<string, string> {
  const keys = new Map<string, string>();
  for (const prop of pattern.properties) {
    if (!t.isObjectProperty(prop) || !t.isIdentifier(prop.key)) continue;
    const value = t.isAssignmentPattern(prop.value)
      ? prop.value.left
      : prop.value;
    if (t.isIdentifier(value)) keys.set(value.name, prop.key.name);
  }
  return keys;
}

function unwrapCallback(fnPath: NodePath): NodePath<BabelFunction> | null {
  if (fnPath.isArrowFunctionExpression() || fnPath.isFunctionExpression())
    return fnPath;
  if (!fnPath.isCallExpression()) return null;
  const { callee } = fnPath.node;
  const isUseCallback =
    t.isIdentifier(callee, { name: 'useCallback' }) ||
    (t.isMemberExpression(callee) &&
      t.isIdentifier(callee.property, { name: 'useCallback' }));
  if (!isUseCallback) return null;
  const arg = fnPath.get('arguments')[0];
  if (arg?.isArrowFunctionExpression() || arg?.isFunctionExpression())
    return arg;
  return null;
}

function hasLocalAlias(program: NodePath<Program>, name: string): boolean {
  return program.node.body.some(stmt => {
    const decl = t.isExportNamedDeclaration(stmt) ? stmt.declaration : stmt;
    return t.isTSTypeAliasDeclaration(decl) && decl.id.name === name;
  });
}

function importedAliasTarget(
  program: NodePath<Program>,
  file: string,
  localName: string,
  programs: ReadonlyMap<string, NodePath<Program>>,
): { target: NodePath<Program>; aliasName: string } | null {
  const decl = importOf(program.node.body, localName);
  if (!decl) return null;
  const spec = decl.specifiers.find(
    item => item.local.name === localName && t.isImportSpecifier(item),
  );
  if (!spec) return null;
  const resolved = resolveModule(file, decl.source.value);
  const target = resolved ? programs.get(resolved) : undefined;
  return target ? { target, aliasName: importedNameOf(spec) } : null;
}

function retargetPropInRefs(
  refs: readonly NodePath<TSTypeReference>[],
  propName: string,
  file: string,
  programs: ReadonlyMap<string, NodePath<Program>>,
): boolean {
  const origin = programs.get(file);
  if (!origin) return false;
  let changed = false;
  for (const ref of refs) {
    if (!t.isIdentifier(ref.node.typeName)) continue;
    const localName = ref.node.typeName.name;
    const pair = hasLocalAlias(origin, localName)
      ? { target: origin, aliasName: localName }
      : importedAliasTarget(origin, file, localName, programs);
    if (pair && retargetTypeAliasMember(pair.target, pair.aliasName, propName))
      changed = true;
  }
  return changed;
}

function recordRetargetedProp(ctx: IPressContext, propName: string): boolean {
  let changed = retargetPropInRefs(
    ctx.propsRefs,
    propName,
    ctx.file,
    ctx.programs,
  );
  if (propName !== PRESS_PROP) return changed;
  for (const name of componentExportNames(ctx.fn, ctx.program)) {
    const key = exportKey(ctx.file, name);
    if (ctx.retargetedExports.has(key)) continue;
    ctx.retargetedExports.add(key);
    changed = true;
  }
  return changed;
}

function processForwardedCallback(
  callback: NodePath<BabelFunction>,
  ctx: IPressContext,
): boolean {
  const [event] = callback.get('params');
  if (!event?.isIdentifier()) return false;
  const annotation = event.get('typeAnnotation');
  let changed =
    annotation.isTSTypeAnnotation() &&
    replaceGestureEvent(annotation.get('typeAnnotation'));
  const eventBinding = callback.scope.getBinding(event.node.name);
  if (!eventBinding) return changed;
  for (const ref of eventBinding.referencePaths) {
    const call = ref.parentPath;
    if (!call?.isCallExpression() && !call?.isOptionalCallExpression())
      continue;
    if (call.node.arguments[0] !== ref.node) continue;
    if (!t.isIdentifier(call.node.callee)) continue;
    const forwardedProp = ctx.localToProp.get(call.node.callee.name);
    if (forwardedProp && recordRetargetedProp(ctx, forwardedProp))
      changed = true;
  }
  return changed;
}

type IPressScanInput = Omit<IPressContext, 'localToProp' | 'propsRefs'>;

function handleComponentPress(input: IPressScanInput): boolean {
  const pattern = propsPatternOf(input.fn);
  if (!pattern) return false;
  const ctx: IPressContext = {
    ...input,
    localToProp: propKeyByLocal(pattern),
    propsRefs: componentPropsRefs(input.fn, input.program),
  };
  let changed = false;
  input.fn.traverse({
    JSXAttribute(attr) {
      if (!t.isJSXIdentifier(attr.node.name, { name: PRESS_PROP })) return;
      const opening = attr.parentPath;
      const isTarget =
        opening.isJSXOpeningElement() && hasPressTargetRef(opening, ctx);
      if (!isTarget) return;
      const value = attr.get('value');
      if (!value.isJSXExpressionContainer()) return;
      const expr = value.get('expression');
      if (!expr.isIdentifier()) return;
      const directProp = ctx.localToProp.get(expr.node.name);
      if (directProp) {
        if (recordRetargetedProp(ctx, directProp)) changed = true;
        return;
      }
      const binding = expr.scope.getBinding(expr.node.name);
      if (!binding?.constant || !binding.path.isVariableDeclarator()) return;
      const init = binding.path.get('init');
      if (!init.isExpression()) return;
      const callback = unwrapCallback(init);
      if (callback && processForwardedCallback(callback, ctx)) changed = true;
    },
  });
  return changed;
}

export function preparePressHandlers(
  files: readonly string[],
  state: IPackageState,
  parsed: Map<string, File>,
  readAst: IReadFile = parseFile,
): void {
  const programs = new Map<string, NodePath<Program>>();
  for (const file of files) {
    const source = state.readFile(file);
    const isRelevant = someNode(
      source,
      node =>
        t.isIdentifier(node, { name: GESTURE_EVENT_NAME }) ||
        t.isIdentifier(node, { name: PRESS_PROP }) ||
        t.isJSXIdentifier(node, { name: PRESS_PROP }),
    );
    if (!isRelevant) continue;
    const ast = parsed.get(file) ?? readAst(file);
    parsed.set(file, ast);
    traverse(ast, {
      Program(path) {
        programs.set(file, path);
        path.stop();
      },
    });
  }
  const retargetedExports = new Set<string>();
  let changed = true;
  while (changed) {
    changed = false;
    for (const [file, program] of programs) {
      program.traverse({
        Function(fn) {
          const input: IPressScanInput = {
            fn,
            file,
            program,
            programs,
            retargetedExports,
            tags: state.intrinsicTags,
            readFile: state.readFile,
          };
          if (handleComponentPress(input)) changed = true;
        },
      });
    }
  }
}
