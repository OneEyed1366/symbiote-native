// Widens `IAngularScrollViewProps` locally when a ported file reads or passes `refreshControl`
import type { NodePath } from '@babel/traverse';
import type { ImportDeclaration, Program } from '@babel/types';
import { babelTypes as t, importedNameOf } from '../../source-graph.ts';
import { optionalPropType } from '../codegen.ts';
import { REACT_NATIVE_MODULE } from '../vue-sfc/sfc-imports.ts';

const REFRESH_CONTROL_PROP = 'refreshControl';
const SCROLL_PROP_KIND = 'plain';
const LIST_PROP_KIND = 'generic-list';
type IPropKind = typeof SCROLL_PROP_KIND | typeof LIST_PROP_KIND;
const SCROLL_PROP_SOURCES: ReadonlyMap<
  string,
  ReadonlyMap<string, IPropKind>
> = new Map([
  [
    '@symbiote-native/angular',
    new Map<string, IPropKind>([
      ['IAngularScrollViewProps', SCROLL_PROP_KIND],
      ['ScrollViewProps', SCROLL_PROP_KIND],
      ['IFlatListProps', LIST_PROP_KIND],
    ]),
  ],
  [
    REACT_NATIVE_MODULE,
    new Map<string, IPropKind>([
      ['ScrollViewProps', SCROLL_PROP_KIND],
      ['FlatListProps', LIST_PROP_KIND],
    ]),
  ],
]);

function usesRefreshControl(program: NodePath<Program>): boolean {
  let found = false;
  program.traverse({
    ObjectProperty(path) {
      if (
        !path.node.computed &&
        t.isIdentifier(path.node.key, { name: REFRESH_CONTROL_PROP })
      ) {
        found = true;
        path.stop();
      }
    },
    MemberExpression(path) {
      if (
        !path.node.computed &&
        t.isIdentifier(path.node.property, { name: REFRESH_CONTROL_PROP })
      ) {
        found = true;
        path.stop();
      }
    },
  });
  return found;
}

function buildWidenedAlias(
  local: string,
  base: ReturnType<typeof t.identifier>,
  kind: IPropKind,
) {
  const isGenericList = kind === LIST_PROP_KIND;
  const typeParams = isGenericList
    ? t.tsTypeParameterDeclaration([t.tsTypeParameter(null, null, 'ItemT')])
    : null;
  const baseRef = isGenericList
    ? t.tsTypeReference(
        t.cloneNode(base),
        t.tsTypeParameterInstantiation([
          t.tsTypeReference(t.identifier('ItemT')),
        ]),
      )
    : t.tsTypeReference(t.cloneNode(base));
  const propsField = t.tsPropertySignature(
    t.identifier('props'),
    t.tsTypeAnnotation(t.tsObjectKeyword()),
  );
  const element = t.tsUnionType([
    t.tsTypeLiteral([propsField]),
    t.tsNullKeyword(),
  ]);
  return t.tsTypeAliasDeclaration(
    t.identifier(local),
    typeParams,
    t.tsIntersectionType([
      baseRef,
      optionalPropType(REFRESH_CONTROL_PROP, element),
    ]),
  );
}

function widenImportSpecifiers(
  statementPath: NodePath<ImportDeclaration>,
  program: NodePath<Program>,
  expected: ReadonlyMap<string, IPropKind>,
): void {
  const added = [];
  for (const specifier of statementPath.node.specifiers) {
    if (!t.isImportSpecifier(specifier)) continue;
    const importedName = importedNameOf(specifier);
    const kind = expected.get(importedName);
    if (kind === undefined) continue;
    const base = program.scope.generateUidIdentifier(importedName);
    const local = specifier.local.name;
    specifier.local = base;
    added.push(buildWidenedAlias(local, base, kind));
  }
  if (added.length > 0) statementPath.insertAfter(added);
}

export function widenAngularScrollViewProps(program: NodePath<Program>): void {
  if (!usesRefreshControl(program)) return;
  for (const statementPath of program.get('body')) {
    if (!statementPath.isImportDeclaration()) continue;
    const expected = SCROLL_PROP_SOURCES.get(statementPath.node.source.value);
    if (expected) widenImportSpecifiers(statementPath, program, expected);
  }
}
