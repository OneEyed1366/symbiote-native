// Inline `requireNativeComponent` const bindings name a native view like a spec module does
import type { NodePath } from '@babel/traverse';
import type {
  Program,
  VariableDeclaration,
  VariableDeclarator,
} from '@babel/types';
import { babelTypes as t, type IReadFile } from '../source-graph.ts';
import {
  isNativeCodegenCall,
  nativeSpecOf,
  type INativeSpec,
} from './native-views.ts';
import { unwrapCasts } from './react-shapes.ts';

function factoryViewName(declarator: VariableDeclarator): string | null {
  const init = declarator.init;
  if (init === null || init === undefined) return null;
  const call = unwrapCasts(init);
  if (!isNativeCodegenCall(call)) return null;
  const [arg] = call.arguments;
  return t.isStringLiteral(arg) ? arg.value : null;
}

export function inlineNativeSpecOf(
  program: NodePath<Program>,
  file: string,
  local: string,
): INativeSpec | null {
  const binding = program.scope.getBinding(local);
  if (!binding || !binding.path.isVariableDeclarator()) return null;
  const viewName = factoryViewName(binding.path.node);
  return viewName === null
    ? null
    : { viewName, specFile: file, propsType: null };
}

export function inlineAwareNativeSpec(
  file: string,
  program: NodePath<Program>,
  local: string,
  readFile: IReadFile,
): INativeSpec | null {
  return (
    nativeSpecOf(file, local, readFile) ??
    inlineNativeSpecOf(program, file, local)
  );
}

function isCreateAnimatedArg(ref: NodePath): boolean {
  const parent = ref.parentPath;
  if (!parent?.isCallExpression() || parent.node.arguments[0] !== ref.node)
    return false;
  const { callee } = parent.node;
  return (
    t.isMemberExpression(callee, { computed: false }) &&
    t.isIdentifier(callee.property, { name: 'createAnimatedComponent' })
  );
}

function lowerInlineNativeDeclarator(
  statement: NodePath<VariableDeclaration>,
  declarator: NodePath<VariableDeclarator>,
): void {
  const id = declarator.node.id;
  const init = declarator.node.init;
  if (!t.isIdentifier(id) || init === null || init === undefined) return;
  const viewName = factoryViewName(declarator.node);
  if (viewName === null) return;
  const binding = declarator.scope.getBinding(id.name);
  const refs = binding?.referencePaths ?? [];
  // Keep `HostComponent<P>` when the view only feeds `createAnimatedComponent`
  if (refs.length > 0 && refs.every(isCreateAnimatedArg)) return;
  const declNode = statement.node;
  statement.insertBefore(t.expressionStatement(t.cloneNode(init, true)));
  if (!binding?.referenced) {
    declarator.remove();
    if (declNode.declarations.length === 0 && !statement.removed)
      statement.remove();
    return;
  }
  declarator.get('init').replaceWith(t.stringLiteral(viewName));
}

// Bind referenced view locals to the tag string; keep the factory call once for ViewConfig setup
export function lowerInlineNativeDeclarations(
  program: NodePath<Program>,
): void {
  program.scope.crawl();
  const items = program
    .get('body')
    .flatMap(statement =>
      statement.isVariableDeclaration()
        ? statement
            .get('declarations')
            .map(declarator => ({ statement, declarator }))
        : [],
    );
  for (const { statement, declarator } of items) {
    if (!statement.removed && !declarator.removed)
      lowerInlineNativeDeclarator(statement, declarator);
  }
}
