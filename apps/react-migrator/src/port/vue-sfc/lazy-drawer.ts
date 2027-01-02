import type { NodePath } from '@babel/traverse';
import type {
  Function as IFunction,
  JSXElement,
  Program,
  Statement,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { lazyNativeViewName } from '../svelte/lazy-native.ts';
import { PORT_TARGET } from '../targets.ts';
import type { IPortTarget } from '../targets.ts';
import { PORT_RUNTIME } from './runtime-names.ts';
import type { IFileRun } from './statement-forms.ts';

const DRAWER_NATIVE_TAG = 'AndroidDrawerLayout';
const DRAWER_COMPONENT = PORT_RUNTIME.drawerLayout;

function rootJsx(fn: IFunction): JSXElement | undefined {
  const body = fn.body;
  if (t.isJSXElement(body)) return body;
  if (!t.isBlockStatement(body)) return undefined;
  for (const statement of body.body) {
    if (t.isReturnStatement(statement) && t.isJSXElement(statement.argument))
      return statement.argument;
  }
  return undefined;
}

function rootTagName(fn: IFunction): string | null {
  const element = rootJsx(fn);
  if (element && t.isJSXIdentifier(element.openingElement.name))
    return element.openingElement.name.name;
  return null;
}

function renameRootTag(fn: IFunction): void {
  const element = rootJsx(fn);
  if (!element || !t.isJSXIdentifier(element.openingElement.name)) return;
  element.openingElement.name = t.jsxIdentifier(DRAWER_COMPONENT);
  if (
    element.closingElement &&
    t.isJSXIdentifier(element.closingElement.name)
  ) {
    element.closingElement.name = t.jsxIdentifier(DRAWER_COMPONENT);
  }
}

function replaceWrapperReferences(
  program: NodePath<Program>,
  name: string,
): void {
  program.traverse({
    JSXOpeningElement(path) {
      if (t.isJSXIdentifier(path.node.name, { name }))
        path.node.name = t.jsxIdentifier(DRAWER_COMPONENT);
    },
    JSXClosingElement(path) {
      if (t.isJSXIdentifier(path.node.name, { name }))
        path.node.name = t.jsxIdentifier(DRAWER_COMPONENT);
    },
  });
  const binding = program.scope.getBinding(name);
  for (const ref of binding?.referencePaths ?? []) {
    if (t.isJSXIdentifier(ref.node)) ref.node.name = DRAWER_COMPONENT;
    else ref.replaceWith(t.identifier(DRAWER_COMPONENT));
  }
}

function dropDeclaration(statement: NodePath<Statement>): void {
  const owner = statement.parentPath.isExportNamedDeclaration()
    ? statement.parentPath
    : null;
  if (owner) owner.remove();
  else if (!statement.removed) statement.remove();
}

function stripLazyInit(
  fn: IFunction,
  tag: string,
  program: NodePath<Program>,
): void {
  if (!t.isBlockStatement(fn.body)) return;
  const refs = program.scope.getBinding(tag)?.referencePaths ?? [];
  fn.body.body = fn.body.body.filter(
    statement =>
      t.isReturnStatement(statement) ||
      !refs.some(ref => ref.findParent(parent => parent.node === statement)),
  );
}

// Drops the orphaned `let Lazy: typeof … | undefined` once no drawer tag or wrapper reads it
function dropLazyVariable(program: NodePath<Program>, name: string): void {
  program.scope.crawl();
  const binding = program.scope.getBinding(name);
  if (!binding || binding.referencePaths.length > 0) return;
  const declaration = binding.path;
  const statement = declaration.parentPath;
  if (!statement?.isVariableDeclaration()) return;
  const remaining = statement.node.declarations.length - 1;
  declaration.remove();
  if (remaining === 0 && !statement.removed) statement.remove();
}

// A lazy drawer wrapper only forwards to the lazy native tag; draw `DrawerLayout` in its place
export function lowerLazyDrawer(run: IFileRun, target: IPortTarget): void {
  if (target !== PORT_TARGET.vueSfc && target !== PORT_TARGET.vueTsx) return;
  const lazyVars = new Set<string>();
  const localNames: string[] = [];
  for (const site of run.components) {
    const tag = rootTagName(site.fn.node);
    if (
      tag === null ||
      lazyNativeViewName(tag, run.program) !== DRAWER_NATIVE_TAG
    )
      continue;
    lazyVars.add(tag);
    if (
      site.statement.parentPath.isExportNamedDeclaration() ||
      t.isExportDefaultDeclaration(site.statement.node)
    ) {
      stripLazyInit(site.fn.node, tag, run.program);
      renameRootTag(site.fn.node);
      run.runtime.add(PORT_RUNTIME.drawerLayout);
      continue;
    }
    localNames.push(site.name);
    replaceWrapperReferences(run.program, site.name);
    dropDeclaration(site.statement);
  }
  if (localNames.length > 0) {
    const removed = new Set(localNames);
    run.components.splice(
      0,
      run.components.length,
      ...run.components.filter(site => !removed.has(site.name)),
    );
    run.runtime.add(PORT_RUNTIME.drawerLayout);
  }
  for (const name of lazyVars) dropLazyVariable(run.program, name);
}
