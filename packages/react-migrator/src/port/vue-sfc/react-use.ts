import type { Binding, NodePath } from '@babel/traverse';
import type { Program } from '@babel/types';
import {
  babelTypes as t,
  importedNameOf,
  resolveModule,
  type IReadFile,
} from '../../source-graph.ts';
import {
  isCreateContext,
  reactBindings,
  reactCallName,
  reactImportOf,
  REACT_API,
} from '../react-shapes.ts';
import { programOf, type IFileRun } from './statement-forms.ts';

function declaresContext(program: NodePath<Program>, name: string): boolean {
  const binding = program.scope.getOwnBinding(name);
  if (!binding?.constant || !binding.path.isVariableDeclarator()) return false;
  const { id, init } = binding.path.node;
  return t.isIdentifier(id) && isCreateContext(init, reactBindings(program));
}

// Both the JSX provider and the reader need the same `createContext` declaration
export function isContextBinding(
  binding: Binding | undefined,
  run: IFileRun,
  readFile: IReadFile,
): boolean {
  if (binding?.scope !== run.program.scope) return false;
  const { path } = binding;
  if (!path.isImportSpecifier() && !path.isImportDefaultSpecifier())
    return declaresContext(run.program, binding.identifier.name);
  const declaration = path.parentPath;
  if (!declaration.isImportDeclaration()) return false;
  const file = resolveModule(run.file, declaration.node.source.value);
  if (!file) return false;
  const program = programOf(readFile(file));
  if (path.isImportDefaultSpecifier()) {
    const statement = program.node.body.find(node =>
      t.isExportDefaultDeclaration(node),
    );
    return isCreateContext(statement?.declaration, reactBindings(program));
  }
  const name = importedNameOf(path.node);
  const exported =
    program.scope.getOwnBinding(name)?.path.parentPath?.parentPath;
  return (
    !!exported?.isExportNamedDeclaration() && declaresContext(program, name)
  );
}

export function canReturn(statement: NodePath): boolean {
  if (statement.isReturnStatement()) return true;
  if (statement.isFunction()) return false;
  let found = false;
  statement.traverse({
    Function(path) {
      path.skip();
    },
    ReturnStatement() {
      found = true;
    },
  });
  return found;
}

// Resolve both names before hoisting because a parameter can shadow either import
function readsContext(
  path: NodePath<import('@babel/types').CallExpression>,
  run: IFileRun,
  readFile: IReadFile,
): boolean {
  if (reactCallName(path.node, run.react) !== 'use') return false;
  const { callee, arguments: args } = path.node;
  if (t.isMemberExpression(callee) && callee.computed) return false;
  const owner = t.isMemberExpression(callee) ? callee.object : callee;
  if (!t.isIdentifier(owner) || !reactImportOf(path, owner.name, run.react))
    return false;
  if (args.length !== 1 || !t.isIdentifier(args[0])) return false;
  return isContextBinding(path.scope.getBinding(args[0].name), run, readFile);
}

export function lowerContextUses(run: IFileRun, readFile: IReadFile): void {
  run.program.traverse({
    CallExpression(path) {
      if (!readsContext(path, run, readFile)) return;
      // Hoisting a conditional `use` would subscribe even when the branch is skipped
      const parent = path.parentPath;
      const statement = parent.isVariableDeclarator()
        ? parent.parentPath
        : parent;
      if (!statement.isVariableDeclaration() && !parent.isReturnStatement())
        return;
      const body = statement.parentPath;
      if (!body?.isBlockStatement() || !body.parentPath.isFunction()) return;
      if (statement.getAllPrevSiblings().some(canReturn)) return;
      const reader = run.program.scope.generateUidIdentifier(
        REACT_API.useContext,
      );
      run.react.set(reader.name, REACT_API.useContext);
      path.node.callee = reader;
    },
  });
}
