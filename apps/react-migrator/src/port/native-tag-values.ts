import type { Binding, NodePath, Scope } from '@babel/traverse';
import type {
  Expression,
  JSXElement,
  Program,
  VariableDeclarator,
} from '@babel/types';
import { babelTypes as t, importedNameOf } from '../source-graph.ts';
import {
  REACT_API,
  memoBody,
  reactBindings,
  unwrapCasts,
} from './react-shapes.ts';
import { PORT_TARGET } from './targets.ts';
import { isTypeSpecifier } from './type-imports.ts';
import {
  REACT_NATIVE_MODULE,
  type IPackageState,
} from './vue-sfc/sfc-imports.ts';

export function hostTag(value: Expression, scope: Scope, state: IPackageState) {
  const local = unwrapCasts(value);
  if (!t.isIdentifier(local)) return null;
  const binding = scope.getBinding(local.name)?.path;
  const declaration = binding?.parentPath?.node;
  if (!binding?.isImportSpecifier() || !t.isImportDeclaration(declaration))
    return null;
  if (
    declaration.source.value !== REACT_NATIVE_MODULE ||
    isTypeSpecifier(declaration, binding.node)
  )
    return null;
  const imported = importedNameOf(binding.node);
  if (
    imported !== 'Image' &&
    state.target !== PORT_TARGET.angular &&
    state.adapterExports.has(imported)
  )
    return null;
  const tag = imported
    .replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`)
    .replace(/^-/, '');
  return state.intrinsicTags.has(tag) ? tag : null;
}

function branch(element: JSXElement, tag: string) {
  const copy = t.cloneNode(element);
  copy.openingElement.name = t.jsxIdentifier(tag);
  if (copy.closingElement) copy.closingElement.name = t.jsxIdentifier(tag);
  return copy;
}

type ITagChoice = { yes: string; no: string; match: Expression };

function tagChoice(
  node: VariableDeclarator,
  scope: Scope,
  react: Map<string, string>,
  state: IPackageState,
): { binding: Binding; choice: ITagChoice } | null {
  const { id, init } = node;
  if (!t.isIdentifier(id) || !init) return null;
  const value = memoBody(init, react);
  if (!t.isConditionalExpression(value)) return null;
  const binding = scope.getBinding(id.name);
  if (!binding?.constant) return null;
  const openings = binding.referencePaths.filter(ref =>
    ref.parentPath?.isJSXOpeningElement(),
  );
  if (!openings.length) return null;
  const yes = hostTag(value.consequent, scope, state);
  const no = hostTag(value.alternate, scope, state);
  if (!yes || !no) return null;
  if (
    binding.referencePaths.every(
      ref =>
        ref.parentPath?.isJSXOpeningElement() ||
        ref.parentPath?.isJSXClosingElement(),
    )
  ) {
    value.consequent = t.stringLiteral(yes);
    value.alternate = t.stringLiteral(no);
    return { binding, choice: { yes, no, match: value.consequent } };
  }
  const match = unwrapCasts(value.consequent);
  if (!t.isIdentifier(match)) return null;
  const imported = scope.getBinding(match.name);
  if (!openings.every(ref => ref.scope.getBinding(match.name) === imported))
    return null;
  return { binding, choice: { yes, no, match } };
}

function collectTagChoices(program: NodePath<Program>, state: IPackageState) {
  const react = reactBindings(program);
  // Derived locals use `useMemo` without an import
  react.set(REACT_API.useMemo, REACT_API.useMemo);
  // Kept in `tagChoice` so `choices` stays beside its only write
  const choices = new Map<Binding, ITagChoice>();
  program.traverse({
    VariableDeclarator({ node, scope }) {
      const entry = tagChoice(node, scope, react, state);
      if (entry) choices.set(entry.binding, entry.choice);
    },
  });
  return choices;
}

function replaceTagChoices(
  program: NodePath<Program>,
  choices: Map<Binding, ITagChoice>,
  template: boolean,
): void {
  program.traverse({
    JSXElement: {
      exit(path) {
        const { name } = path.node.openingElement;
        if (!t.isJSXIdentifier(name)) return;
        const binding = path.scope.getBinding(name.name);
        const tags = binding && choices.get(binding);
        if (!tags) return;
        const { yes, no, match } = tags;
        const test = t.binaryExpression(
          '===',
          t.identifier(name.name),
          t.cloneNode(match),
        );
        const left = branch(path.node, yes);
        const right = branch(path.node, no);
        if (template) {
          const other = t.cloneNode(test);
          other.operator = '!==';
          path.replaceWith(
            t.jsxFragment(t.jsxOpeningFragment(), t.jsxClosingFragment(), [
              t.jsxExpressionContainer(t.logicalExpression('&&', test, left)),
              t.jsxExpressionContainer(t.logicalExpression('&&', other, right)),
            ]),
          );
          return;
        }
        const choice = t.conditionalExpression(test, left, right);
        const nested =
          path.parentPath.isJSXElement() || path.parentPath.isJSXFragment();
        path.replaceWith(nested ? t.jsxExpressionContainer(choice) : choice);
      },
    },
  });
}

export function lowerNativeTagValues(
  program: NodePath<Program>,
  state: IPackageState,
): void {
  const choices = collectTagChoices(program, state);
  if (!choices.size) return;
  const template =
    state.target === PORT_TARGET.vueSfc ||
    state.target === PORT_TARGET.svelte ||
    state.target === PORT_TARGET.angular;
  replaceTagChoices(program, choices, template);
  program.scope.crawl();
}
