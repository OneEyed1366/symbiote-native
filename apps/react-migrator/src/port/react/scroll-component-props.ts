import type { NodePath } from '@babel/traverse';
import type { ImportDeclaration, ImportSpecifier, Program } from '@babel/types';
import { babelTypes as t, importedNameOf } from '../../source-graph.ts';
import { isTypeSpecifier } from '../type-imports.ts';
import { REACT_NATIVE_MODULE } from '../vue-sfc/sfc-imports.ts';

const FLAT_LIST = 'FlatList';
const FLAT_LIST_PROPS = 'FlatListProps';
const ADAPTER_FLAT_LIST_PROPS = 'IFlatListProps';
const ADAPTER_FLAT_LIST_HANDLE = 'IFlatListHandle';
const SCROLL_VIEW_PROPS = 'ScrollViewProps';
const RENDER_SCROLL_COMPONENT = 'renderScrollComponent';

function findImportLocal(
  program: NodePath<Program>,
  source: string,
  imported: string,
  isType: boolean,
): string | null {
  for (const statement of program.node.body) {
    if (
      !t.isImportDeclaration(statement) ||
      statement.source.value !== source
    ) {
      continue;
    }
    const match = statement.specifiers.find(
      specifier =>
        isTypeSpecifier(statement, specifier) === isType &&
        importedNameOf(specifier) === imported,
    );
    if (match) return match.local.name;
  }
  return null;
}

function usesRenderScrollComponent(
  program: NodePath<Program>,
  localFlatList: string,
): boolean {
  let found = false;
  program.traverse({
    JSXOpeningElement(path) {
      if (!t.isJSXIdentifier(path.node.name, { name: localFlatList })) return;
      const hasAttr = path.node.attributes.some(
        attr =>
          t.isJSXAttribute(attr) &&
          t.isJSXIdentifier(attr.name, { name: RENDER_SCROLL_COMPONENT }),
      );
      if (hasAttr) {
        found = true;
        path.stop();
      }
    },
  });
  return found;
}

function moveSpecifier(
  source: NodePath<ImportDeclaration>,
  specifier: ImportSpecifier,
  isType: boolean,
  targetName: string,
): void {
  const next = t.importSpecifier(
    t.cloneNode(specifier.local),
    t.identifier(targetName),
  );
  const moved = t.importDeclaration(
    [next],
    t.stringLiteral(REACT_NATIVE_MODULE),
  );
  moved.importKind = isType ? 'type' : 'value';
  source.insertAfter(moved);
}

function restoreSpecifier(
  statement: NodePath<ImportDeclaration>,
  specifier: ImportSpecifier,
): boolean {
  const imported = importedNameOf(specifier);
  const isType = isTypeSpecifier(statement.node, specifier);
  if (!isType && imported === FLAT_LIST) {
    moveSpecifier(statement, specifier, false, FLAT_LIST);
    return true;
  }
  if (isType && imported === ADAPTER_FLAT_LIST_PROPS) {
    moveSpecifier(statement, specifier, true, FLAT_LIST_PROPS);
    return true;
  }
  return false;
}

function restoreFlatListImports(
  program: NodePath<Program>,
  adapter: string,
): void {
  for (const statement of program.get('body')) {
    if (
      !statement.isImportDeclaration() ||
      statement.node.source.value !== adapter
    ) {
      continue;
    }
    const kept = statement.node.specifiers.filter(
      specifier =>
        !t.isImportSpecifier(specifier) ||
        !restoreSpecifier(statement, specifier),
    );
    statement.node.specifiers = kept;
    if (kept.length === 0) statement.remove();
  }
}

// Mixing adapter `FlatList` with RN `ScrollViewProps` breaks `renderScrollComponent` styles
export function keepRnFlatListForScrollWrapper(
  program: NodePath<Program>,
  adapter: string,
): void {
  if (!findImportLocal(program, REACT_NATIVE_MODULE, SCROLL_VIEW_PROPS, true)) {
    return;
  }
  const localFlatList = findImportLocal(program, adapter, FLAT_LIST, false);
  if (!localFlatList || !usesRenderScrollComponent(program, localFlatList)) {
    return;
  }
  restoreFlatListImports(program, adapter);
  program.traverse({
    TSImportType(path) {
      if (path.node.argument.value !== adapter) return;
      if (
        !t.isIdentifier(path.node.qualifier, { name: ADAPTER_FLAT_LIST_HANDLE })
      ) {
        return;
      }
      path.replaceWith(t.tsTypeReference(t.identifier(localFlatList)));
    },
  });
}
