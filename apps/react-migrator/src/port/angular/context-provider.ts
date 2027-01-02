// Lower React 19 named-imported `<Context value={...}>` to `<Context.Provider value={...}>`
import type { Binding, NodePath } from '@babel/traverse';
import type { Function as IFunction } from '@babel/types';
import {
  babelTypes as t,
  importedNameOf,
  resolveModule,
  type IReadFile,
} from '../../source-graph.ts';
import { isCreateContext, reactBindings } from '../react-shapes.ts';
import { lowerProviderTag } from '../vue-sfc/default-context.ts';
import { programOf } from '../vue-sfc/statement-forms.ts';

function isImportedContext(
  binding: Binding | undefined,
  file: string,
  readFile: IReadFile,
): boolean {
  if (!binding?.path.isImportSpecifier()) return false;
  const declaration = binding.path.parentPath;
  if (!declaration.isImportDeclaration()) return false;
  const resolved = resolveModule(file, declaration.node.source.value);
  if (!resolved) return false;
  const target = programOf(readFile(resolved));
  const exportedName = importedNameOf(binding.path.node);
  const react = reactBindings(target);
  return target.node.body.some(
    node =>
      t.isExportNamedDeclaration(node) &&
      t.isVariableDeclaration(node.declaration) &&
      node.declaration.declarations.some(
        decl =>
          t.isIdentifier(decl.id, { name: exportedName }) &&
          isCreateContext(decl.init, react),
      ),
  );
}

export function lowerAngularContextProviders(
  fn: NodePath<IFunction>,
  file: string,
  readFile: IReadFile,
): void {
  fn.traverse({
    JSXElement(path) {
      const opening = path.get('openingElement');
      const tag = opening.node.name;
      if (!t.isJSXIdentifier(tag)) return;
      if (!isImportedContext(path.scope.getBinding(tag.name), file, readFile))
        return;
      lowerProviderTag(opening.get('name'));
      const closing = path.get('closingElement');
      if (closing.isJSXClosingElement()) lowerProviderTag(closing.get('name'));
    },
  });
}
