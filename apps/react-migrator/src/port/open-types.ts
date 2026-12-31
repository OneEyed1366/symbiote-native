// A type naming a type parameter is open: what a value of it holds is known to the caller only
import type { NodePath } from '@babel/traverse';
import type {
  TSTypeParameterInstantiation,
  TSTypeReference,
} from '@babel/types';
import { babelTypes as t, importedNameOf, someNode } from '../source-graph.ts';

function collectInferred(clause: NodePath, open: Set<string>): void {
  if (clause.isTSInferType()) open.add(clause.node.typeParameter.name);
  clause.traverse({
    enter(path) {
      // An infer belongs to its nearest enclosing extends clause
      const isNestedClause =
        path.key === 'extendsType' && path.parentPath?.isTSConditionalType();
      if (isNestedClause) {
        path.skip();
        return;
      }
      if (path.isTSInferType()) open.add(path.node.typeParameter.name);
    },
  });
}

function parametersInScope(site: NodePath): Set<string> {
  const open = new Set<string>();
  for (let at: NodePath | null = site; at !== null; at = at.parentPath) {
    const { parentPath } = at;
    if (at.key === 'trueType' && parentPath?.isTSConditionalType()) {
      collectInferred(parentPath.get('extendsType'), open);
    }
    if (at.isTSMappedType()) open.add(at.node.typeParameter.name);
    const declared =
      'typeParameters' in at.node ? at.node.typeParameters : null;
    if (!t.isTSTypeParameterDeclaration(declared)) continue;
    for (const parameter of declared.params) open.add(parameter.name);
  }
  return open;
}

// Babel's binding lookup omits TypeScript aliases and interfaces
export function hasLocalTypeDeclaration(site: NodePath, name: string): boolean {
  const declares = (node: NodePath['node']): boolean => {
    const declaration = t.isExportNamedDeclaration(node)
      ? node.declaration
      : node;
    return (
      (t.isTSTypeAliasDeclaration(declaration) ||
        t.isTSInterfaceDeclaration(declaration)) &&
      declaration.id.name === name
    );
  };
  return site.getAncestry().some(path => {
    const { node } = path;
    if (t.isBlockStatement(node) || t.isTSModuleBlock(node))
      return node.body.some(declares);
    return (
      t.isSwitchStatement(node) &&
      node.cases.some(each => each.consequent.some(declares))
    );
  });
}

export function isLocalTypeReference(site: NodePath): boolean {
  const { node, parentPath } = site;
  if (!t.isIdentifier(node) || !parentPath?.isTSTypeReference()) return false;
  if (parentPath.node.typeName !== node) return false;
  const declaration = site.scope.getBinding(node.name)?.path;
  return (
    declaration?.isClass() === true ||
    parametersInScope(site).has(node.name) ||
    hasLocalTypeDeclaration(site, node.name)
  );
}

// Resolve import provenance before a rule interprets the imported type's arguments
export function importedTypeName(
  annotation: NodePath<TSTypeReference>,
  moduleName: string,
): string | null {
  if (isLocalTypeReference(annotation.get('typeName'))) return null;
  const { typeName } = annotation.node;
  const qualified = t.isTSQualifiedName(typeName) ? typeName : null;
  const local = qualified ? qualified.left : typeName;
  if (!t.isIdentifier(local)) return null;
  const binding = annotation.scope.getBinding(local.name)?.path;
  if (!binding) return null;
  const declaration = binding.parentPath?.node;
  if (
    !t.isImportDeclaration(declaration) ||
    declaration.source.value !== moduleName
  )
    return null;
  if (!qualified)
    return binding.isImportSpecifier() ? importedNameOf(binding.node) : null;
  const isNamespace =
    binding.isImportNamespaceSpecifier() || binding.isImportDefaultSpecifier();
  return isNamespace ? qualified.right.name : null;
}

// Whether the type arguments written at `site` name a type parameter declared around it
export function namesTypeParameter(
  site: NodePath,
  written: TSTypeParameterInstantiation | null | undefined,
): boolean {
  if (!written) return false;
  const open = parametersInScope(site);
  return someNode(
    written,
    node =>
      t.isTSTypeReference(node) &&
      t.isIdentifier(node.typeName) &&
      open.has(node.typeName.name),
  );
}
