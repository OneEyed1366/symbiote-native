import type { NodePath } from '@babel/traverse';
import type {
  ImportDeclaration,
  Program,
  TSType,
  TSTypeAliasDeclaration,
  TSTypeElement,
} from '@babel/types';
import { babelTypes as t, importedNameOf } from '../../source-graph.ts';
import { isTypeSpecifier } from '../type-imports.ts';

const ADAPTER_VIEW_PROPS = 'IViewProps';
const OMIT = 'Omit';

function isViewPropsAlias(rhs: TSType, names: ReadonlySet<string>): boolean {
  if (!t.isTSTypeReference(rhs)) return false;
  if (t.isIdentifier(rhs.typeName) && names.has(rhs.typeName.name)) return true;
  if (!t.isIdentifier(rhs.typeName, { name: OMIT })) return false;
  const first = rhs.typeParameters?.params[0];
  return (
    !!first &&
    t.isTSTypeReference(first) &&
    t.isIdentifier(first.typeName) &&
    names.has(first.typeName.name)
  );
}

function addImportedViewProps(
  statement: ImportDeclaration,
  adapterModule: string,
  names: Set<string>,
  importedName: string,
): void {
  if (statement.source.value !== adapterModule) return;
  for (const specifier of statement.specifiers) {
    if (
      isTypeSpecifier(statement, specifier) &&
      importedNameOf(specifier) === importedName
    ) {
      names.add(specifier.local.name);
    }
  }
}

function collectViewPropsNames(
  program: NodePath<Program>,
  adapterModule: string,
  importedName: string,
): Set<string> {
  const names = new Set<string>();
  for (const statement of program.node.body) {
    if (t.isImportDeclaration(statement))
      addImportedViewProps(statement, adapterModule, names, importedName);
  }
  if (names.size === 0) return names;
  // Follow `type ViewProps = Omit<_ViewProps, ...>` emitted by `projectViewProps`
  for (const statement of program.node.body) {
    const decl = t.isExportNamedDeclaration(statement)
      ? statement.declaration
      : statement;
    if (
      t.isTSTypeAliasDeclaration(decl) &&
      isViewPropsAlias(decl.typeAnnotation, names)
    ) {
      names.add(decl.id.name);
    }
  }
  return names;
}

function hasNamedMember(
  members: readonly TSTypeElement[],
  name: string,
): boolean {
  return members.some(
    member =>
      t.isTSPropertySignature(member) &&
      !member.computed &&
      t.isIdentifier(member.key, { name }),
  );
}

function addOmittedKeys(type: TSType, keys: readonly string[]): TSType {
  const literals = keys.map(name => t.tsLiteralType(t.stringLiteral(name)));
  if (
    t.isTSTypeReference(type) &&
    t.isIdentifier(type.typeName, { name: OMIT }) &&
    type.typeParameters?.params.length === 2
  ) {
    const [, existing] = type.typeParameters.params;
    type.typeParameters.params[1] = t.isTSUnionType(existing)
      ? t.tsUnionType([...existing.types, ...literals])
      : t.tsUnionType([existing, ...literals]);
    return type;
  }
  const omitted =
    literals.length === 1 ? literals[0] : t.tsUnionType(literals);
  return t.tsTypeReference(
    t.identifier(OMIT),
    t.tsTypeParameterInstantiation([type, omitted]),
  );
}

// Kept apart so `narrowViewPropsMembers` stays readable: one branch per declaration shape
function narrowIntersectionAlias(
  node: TSTypeAliasDeclaration,
  names: readonly string[],
): void {
  const annotation = node.typeAnnotation;
  if (!t.isTSIntersectionType(annotation)) return;
  const own = names.filter(name =>
    annotation.types.some(
      member =>
        t.isTSTypeLiteral(member) && hasNamedMember(member.members, name),
    ),
  );
  if (own.length === 0) return;
  annotation.types = annotation.types.map(member =>
    t.isTSTypeReference(member) ? addOmittedKeys(member, own) : member,
  );
}

// An adapter's `IViewProps` can already declare a field that upstream owns in its subtype
export function narrowViewPropsMembers(
  program: NodePath<Program>,
  adapterModule: string,
  names: readonly string[],
  importedName = ADAPTER_VIEW_PROPS,
): void {
  if (program.scope.hasBinding(OMIT)) return;
  const viewPropsNames = collectViewPropsNames(
    program,
    adapterModule,
    importedName,
  );
  if (viewPropsNames.size === 0) return;
  program.traverse({
    TSInterfaceDeclaration(path) {
      const own = names.filter(name =>
        hasNamedMember(path.node.body.body, name),
      );
      if (own.length === 0) return;
      const heritageList = path.get('extends');
      if (!Array.isArray(heritageList)) return;
      const omitted =
        own.length === 1
          ? t.tsLiteralType(t.stringLiteral(own[0]))
          : t.tsUnionType(
              own.map(name => t.tsLiteralType(t.stringLiteral(name))),
            );
      for (const heritage of heritageList) {
        const expr = heritage.node.expression;
        if (!t.isIdentifier(expr) || !viewPropsNames.has(expr.name)) continue;
        heritage.replaceWith(
          t.tsExpressionWithTypeArguments(
            t.identifier(OMIT),
            t.tsTypeParameterInstantiation([
              t.tsTypeReference(t.cloneNode(expr)),
              omitted,
            ]),
          ),
        );
      }
    },
    TSTypeAliasDeclaration(path) {
      narrowIntersectionAlias(path.node, names);
    },
  });
}

export function narrowViewPropsMember(
  program: NodePath<Program>,
  adapterModule: string,
  name: string,
  importedName = ADAPTER_VIEW_PROPS,
): void {
  narrowViewPropsMembers(program, adapterModule, [name], importedName);
}
