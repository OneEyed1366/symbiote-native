// Verifies imported or local combined-ref helpers by AST shape and lowers them for Vue
import { parse } from '@babel/parser';
import type { NodePath } from '@babel/traverse';
import type {
  BlockStatement,
  CallExpression,
  Expression,
  Function as IFunction,
  JSXAttribute,
  Node,
  Statement,
} from '@babel/types';
import {
  babelTypes as t,
  importedNameOf,
  resolveModule,
} from '../../source-graph.ts';
import type { IReadFile } from '../../source-graph.ts';
import { KEEP_TYPE_ARGUMENT } from '../codegen.ts';
import { exportTarget } from '../native-views.ts';
import { isFunctionValue, unwrapCasts } from '../react-shapes.ts';
import type { IHookRules } from './hook-rules.ts';
import {
  CURRENT_PROP,
  isIdentifierNamed,
  isNullGuardDispatch,
} from './ref-ast.ts';
import { PORT_RUNTIME, VUE_API } from './runtime-names.ts';
import { isRefAttribute } from './template.ts';

export type ISourceContext = {
  file: string;
  readFile: IReadFile;
};

const REANIMATED_MODULE = 'react-native-reanimated';

export function isAnimatedRefInit(
  init: Expression | null | undefined,
  body: NodePath<BlockStatement>,
): boolean {
  if (!t.isCallExpression(init) || !t.isIdentifier(init.callee)) return false;
  const binding = body.scope.getBinding(init.callee.name);
  const spec = binding?.path.node;
  const decl = binding?.path.parentPath?.node;
  if (!t.isImportSpecifier(spec) || !t.isImportDeclaration(decl)) return false;
  return (
    decl.source.value === REANIMATED_MODULE &&
    importedNameOf(spec) === 'useAnimatedRef'
  );
}

function isCombinedRefLoop(
  loopBody: Statement[],
  refName: string,
  valueName: string,
): boolean {
  if (loopBody.length !== 2) return false;
  const [guard, dispatch] = loopBody;
  return isNullGuardDispatch({
    guard,
    dispatch,
    refName,
    valueName,
    exit: 'continue',
  });
}

function isCombinedRefCallback(
  callback: IFunction,
  refsParam: string,
): boolean {
  const [valueParam] = callback.params;
  if (!t.isIdentifier(valueParam) || !t.isBlockStatement(callback.body))
    return false;
  const [sole] = callback.body.body;
  if (callback.body.body.length !== 1 || !t.isForOfStatement(sole))
    return false;
  if (!isIdentifierNamed(sole.right, refsParam)) return false;
  if (
    !t.isVariableDeclaration(sole.left) ||
    sole.left.declarations.length !== 1
  )
    return false;
  const [refDecl] = sole.left.declarations;
  if (!t.isIdentifier(refDecl.id)) return false;
  const loopBody = t.isBlockStatement(sole.body) ? sole.body.body : [sole.body];
  return isCombinedRefLoop(loopBody, refDecl.id.name, valueParam.name);
}

function isCombinedRefFunction(fn: Node): boolean {
  if (!isFunctionValue(fn) || fn.params.length !== 1) return false;
  const [param] = fn.params;
  if (!t.isRestElement(param) || !t.isIdentifier(param.argument)) return false;
  let returned: Expression | undefined;
  if (t.isBlockStatement(fn.body)) {
    const [sole] = fn.body.body;
    if (fn.body.body.length === 1 && t.isReturnStatement(sole))
      returned = sole.argument ?? undefined;
  } else {
    returned = fn.body;
  }
  if (!returned) return false;
  const inner = t.isCallExpression(returned) ? returned.arguments[0] : returned;
  return (
    isFunctionValue(inner) && isCombinedRefCallback(inner, param.argument.name)
  );
}

function findDeclaratorInit(
  declaration: Statement | null | undefined,
  name: string,
): Node | null {
  if (!t.isVariableDeclaration(declaration)) return null;
  const match = declaration.declarations.find(
    decl => t.isIdentifier(decl.id, { name }) && decl.init,
  );
  return match?.init ? unwrapCasts(match.init) : null;
}

function findLocalFunction(body: Statement[], local: string): Node | null {
  for (const stmt of body) {
    if (t.isFunctionDeclaration(stmt) && stmt.id?.name === local) return stmt;
    const direct = findDeclaratorInit(stmt, local);
    if (direct) return direct;
    if (t.isExportNamedDeclaration(stmt) && stmt.declaration) {
      const exported = findDeclaratorInit(stmt.declaration, local);
      if (exported) return exported;
    }
  }
  return null;
}

function findExportedFunction(body: Statement[], name: string): Node | null {
  const target = exportTarget(body, name);
  if (target !== null) {
    if ('expression' in target) return unwrapCasts(target.expression);
    return findLocalFunction(body, target.local);
  }
  for (const stmt of body) {
    if (!t.isExportNamedDeclaration(stmt) || stmt.source || !stmt.declaration)
      continue;
    const decl = stmt.declaration;
    if (t.isFunctionDeclaration(decl) && decl.id?.name === name) return decl;
    const init = findDeclaratorInit(decl, name);
    if (init) return init;
  }
  return null;
}

export function isCombinedRefHelper(
  callee: CallExpression['callee'],
  body: NodePath<BlockStatement>,
  source: ISourceContext | undefined,
): boolean {
  if (!t.isIdentifier(callee)) return false;
  const binding = body.scope.getBinding(callee.name);
  if (!binding) return false;
  const { path } = binding;
  if (path.isFunctionDeclaration()) return isCombinedRefFunction(path.node);
  if (path.isVariableDeclarator() && path.node.init)
    return isCombinedRefFunction(unwrapCasts(path.node.init));
  if (!source) return false;
  const decl = path.parentPath?.node;
  if (!t.isImportDeclaration(decl)) return false;
  const spec = path.node;
  if (!t.isImportSpecifier(spec) && !t.isImportDefaultSpecifier(spec))
    return false;
  const targetFile = resolveModule(source.file, decl.source.value);
  if (!targetFile) return false;
  const ast = source.readFile(targetFile);
  const fn = findExportedFunction(ast.program.body, importedNameOf(spec));
  return fn !== null && isCombinedRefFunction(fn);
}

export function isOnlyRefAttributeUse(
  body: NodePath<BlockStatement>,
  name: string,
) {
  const binding = body.scope.getBinding(name);
  if (!binding?.constant || !binding.path.isVariableDeclarator()) return null;
  const hasOnlyRefs = binding.referencePaths.every(refPath => {
    const attr = refPath.parentPath?.parentPath?.node;
    return t.isJSXAttribute(attr) && isRefAttribute(attr);
  });
  return hasOnlyRefs ? binding.path : null;
}

export function resolveSourceContext(
  input: { source?: ISourceContext; file?: string; readFile?: IReadFile },
  how: { source?: ISourceContext },
): ISourceContext | undefined {
  if (how.source) return how.source;
  if (input.source) return input.source;
  if (input.file !== undefined && input.readFile !== undefined) {
    return { file: input.file, readFile: input.readFile };
  }
  return undefined;
}

// A list needs the forwarded node even when the component renders a detector around it
export function exposedHost(box: string) {
  const current = t.memberExpression(
    t.identifier(box),
    t.identifier(CURRENT_PROP),
  );
  return t.objectMethod(
    'get',
    t.identifier('$el'),
    [],
    t.blockStatement([t.returnStatement(current)]),
  );
}

function freeBinding(body: NodePath<BlockStatement>, wanted: string): string {
  return body.scope.hasOwnBinding(wanted)
    ? body.scope.generateUid(wanted)
    : wanted;
}

// Shared by component-prop and combined-ref forwarding so Vue clears the handle on detach
export function declareTemplateRefBox(
  body: NodePath<BlockStatement>,
  rules: IHookRules,
  wantedKey: string,
): { key: string; box: string; statements: Statement[] } {
  const key = freeBinding(body, wantedKey);
  rules.vueApis.add(VUE_API.useTemplateRef);
  rules.runtime.add(PORT_RUNTIME.hostInstance);
  const template = t.callExpression(t.identifier(VUE_API.useTemplateRef), [
    t.stringLiteral(key),
  ]);
  const root = t.tsPropertySignature(
    t.identifier('$el'),
    t.tsTypeAnnotation(t.tsUnknownKeyword()),
  );
  root.optional = true;
  template.typeParameters = t.tsTypeParameterInstantiation([
    t.tsTypeLiteral([root]),
  ]);
  template.extra = { [KEEP_TYPE_ARGUMENT]: true };
  const value = t.memberExpression(t.identifier(key), t.identifier('value'));
  const isComputed = false;
  const el = t.optionalMemberExpression(
    value,
    t.identifier('$el'),
    isComputed,
    true,
  );
  const node = t.callExpression(t.identifier(PORT_RUNTIME.hostInstance), [
    t.logicalExpression('??', el, t.cloneNode(value)),
  ]);
  const getter = t.objectMethod(
    'get',
    t.identifier('current'),
    [],
    t.blockStatement([
      t.returnStatement(t.logicalExpression('??', node, t.nullLiteral())),
    ]),
  );
  const box = freeBinding(body, 'forwardedNode');
  const statements = [
    t.variableDeclaration('const', [
      t.variableDeclarator(t.identifier(key), template),
      t.variableDeclarator(t.identifier(box), t.objectExpression([getter])),
    ]),
  ];
  return { key, box, statements };
}

export function syncHelperLines(syncName: string, lastName: string): string[] {
  return [
    `let ${lastName}: unknown = null;`,
    `const ${syncName} = (target: unknown, node: unknown) => {`,
    `  if (node === ${lastName}) return;`,
    `  ${lastName} = node;`,
    `  if (typeof target === 'function') {`,
    `    target(node);`,
    `    return;`,
    `  }`,
    `  if (target && typeof target === 'object' && 'current' in target) {`,
    `    target.current = node;`,
    `  }`,
    `};`,
  ];
}

function buildSyncEffects(
  key: string,
  box: string,
  localRefName: string,
): Statement[] {
  const syncName = `${key}Sync`;
  const lastName = `${key}Last`;
  return parse(
    [
      ...syncHelperLines(syncName, lastName),
      `${PORT_RUNTIME.effect}(() => {`,
      `  ${syncName}(${localRefName}, ${box}.current);`,
      `}, [() => ${key}.value]);`,
      `${PORT_RUNTIME.effect}(() => () => {`,
      `  ${syncName}(${localRefName}, null);`,
      `}, []);`,
    ].join('\n'),
    { sourceType: 'module', plugins: ['typescript'] },
  ).program.body;
}

export function syncInEffects(
  body: NodePath<BlockStatement>,
  localRef: string,
  box: string,
  syncName: string,
): void {
  body.traverse({
    CallExpression(callPath) {
      const { callee } = callPath.node;
      const isEffect = t.isIdentifier(callee)
        ? callee.name === 'useEffect' || callee.name === 'useLayoutEffect'
        : t.isMemberExpression(callee, { computed: false }) &&
          t.isIdentifier(callee.property) &&
          (callee.property.name === 'useEffect' ||
            callee.property.name === 'useLayoutEffect');
      if (!isEffect) return;
      const [cb] = callPath.node.arguments;
      if (!isFunctionValue(cb) || !t.isBlockStatement(cb.body)) return;
      let hasRefRead = false;
      t.traverseFast(cb.body, node => {
        if (t.isIdentifier(node, { name: localRef })) hasRefRead = true;
      });
      if (!hasRefRead) return;
      cb.body.body.unshift(
        t.expressionStatement(
          t.callExpression(t.identifier(syncName), [
            t.identifier(localRef),
            t.memberExpression(t.identifier(box), t.identifier('current')),
          ]),
        ),
      );
    },
  });
}

export function matchCombinedAnimatedRef(
  site: { body: NodePath<BlockStatement>; props: { refName: string | null } },
  path: NodePath<JSXAttribute>,
  source: ISourceContext | undefined,
): {
  declarator: NonNullable<ReturnType<typeof isOnlyRefAttributeUse>>;
  onRefName: string;
  localRef: string;
} | null {
  const { refName } = site.props;
  if (refName === null) return null;
  const value = path.node.value;
  if (!t.isJSXExpressionContainer(value) || !t.isIdentifier(value.expression))
    return null;
  const onRefName = value.expression.name;
  const declarator = isOnlyRefAttributeUse(site.body, onRefName);
  if (!declarator) return null;
  const { init } = declarator.node;
  if (!t.isCallExpression(init) || init.arguments.length !== 2) return null;
  if (!isCombinedRefHelper(init.callee, site.body, source)) return null;
  const names = init.arguments.flatMap(arg =>
    t.isIdentifier(arg) ? [arg.name] : [],
  );
  if (names.length !== 2 || !names.includes(refName)) return null;
  const localRef = names.find(name => name !== refName);
  if (!localRef) return null;
  const declared = site.body.scope.getBinding(localRef)?.path.node;
  const localInit = t.isVariableDeclarator(declared) ? declared.init : null;
  if (!isAnimatedRefInit(localInit, site.body)) return null;
  return { declarator, onRefName, localRef };
}

// Kept apart so forwarded-ref.ts stays focused on ref routing
export function applyCombinedAnimatedRef(
  site: { body: NodePath<BlockStatement>; props: { refName: string | null } },
  path: NodePath<JSXAttribute>,
  source: ISourceContext | undefined,
  rules: IHookRules,
): string | null {
  const match = matchCombinedAnimatedRef(site, path, source);
  if (!match) return null;
  const { declarator, localRef } = match;
  const { key, box, statements } = declareTemplateRefBox(
    site.body,
    rules,
    'forwardedCombined',
  );
  syncInEffects(site.body, localRef, box, `${key}Sync`);
  rules.runtime.add(PORT_RUNTIME.effect);
  path.node.value = t.stringLiteral(key);
  declarator.parentPath.replaceWithMultiple([
    ...statements,
    ...buildSyncEffects(key, box, localRef),
  ]);
  return box;
}
