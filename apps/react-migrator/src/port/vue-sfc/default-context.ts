import type { NodePath } from '@babel/traverse';
import { babelTypes as t, type IReadFile } from '../../source-graph.ts';
import { valueAttribute } from '../vue-tsx/component.ts';
import { isContextBinding } from './react-use.ts';
import type { IFileRun } from './statement-forms.ts';

export function lowerProviderTag(tag: NodePath): void {
  if (!tag.isJSXIdentifier()) return;
  const parent = tag.parentPath;
  if (!parent.isJSXOpeningElement() && !parent.isJSXClosingElement()) return;
  parent.node.name = t.jsxMemberExpression(
    tag.node,
    t.jsxIdentifier('Provider'),
  );
  if (!parent.isJSXOpeningElement() || !parent.parentPath.isJSXElement())
    return;
  const value = valueAttribute(parent.parentPath.node);
  if (value?.value === null)
    value.value = t.jsxExpressionContainer(t.booleanLiteral(true));
}

export function lowerDefaultContexts(run: IFileRun, readFile: IReadFile): void {
  for (const binding of Object.values(run.program.scope.bindings)) {
    if (!binding.path.isImportDefaultSpecifier()) continue;
    if (!binding.referencePaths.some(ref => ref.isJSXIdentifier())) continue;
    if (isContextBinding(binding, run, readFile))
      binding.referencePaths.forEach(lowerProviderTag);
  }
}
