// Imports of drawn classes used in type positions point at their `Element` class
import type { NodePath } from '@babel/traverse';
import type {
  Identifier,
  ImportDeclaration,
  Program,
  TSExpressionWithTypeArguments,
  TSTypeReference,
} from '@babel/types';
import { babelTypes as t, importedNameOf } from '../../source-graph.ts';
import { drawnClassImported } from '../package-facts.ts';

type IPendingImport = {
  declarationPath: NodePath<ImportDeclaration>;
  element: string;
  local: Identifier;
};

function drawnImportElements(
  program: NodePath<Program>,
  file: string,
): Map<string, string> {
  const names = new Map<string, string>();
  for (const local of Object.keys(program.scope.bindings)) {
    const path = program.scope.getBinding(local)?.path;
    if (
      !path ||
      (!path.isImportDefaultSpecifier() && !path.isImportSpecifier())
    )
      continue;
    const declaration = path.parentPath?.node;
    if (!t.isImportDeclaration(declaration)) continue;
    const drawn = drawnClassImported(
      file,
      declaration.source.value,
      importedNameOf(path.node),
    );
    if (drawn) names.set(local, `${drawn}Element`);
  }
  return names;
}

function collectTypeSites(program: NodePath<Program>): {
  site: NodePath<TSTypeReference | TSExpressionWithTypeArguments>;
  name: string;
}[] {
  const sites: {
    site: NodePath<TSTypeReference | TSExpressionWithTypeArguments>;
    name: string;
  }[] = [];
  program.traverse({
    TSTypeReference: {
      exit(path) {
        const { typeName } = path.node;
        if (t.isIdentifier(typeName))
          sites.push({ site: path, name: typeName.name });
      },
    },
    TSExpressionWithTypeArguments(path) {
      const { expression } = path.node;
      if (
        !path.parentPath.isTSInterfaceDeclaration() ||
        !t.isIdentifier(expression)
      )
        return;
      sites.push({ site: path, name: expression.name });
    },
  });
  return sites;
}

function importedElementLocal(
  program: NodePath<Program>,
  source: string,
  element: string,
): Identifier | null {
  const existing = program.scope.getBinding(element)?.path;
  if (!existing?.isImportSpecifier()) return null;
  const declaration = existing.parentPath?.node;
  if (
    !t.isImportDeclaration(declaration) ||
    declaration.source.value !== source
  )
    return null;
  return t.identifier(existing.node.local.name);
}

function elementLocal(
  program: NodePath<Program>,
  name: string,
  element: string,
  pending: Map<string, IPendingImport>,
): Identifier | null {
  const specifierPath = program.scope.getBinding(name)?.path;
  const declarationPath = specifierPath?.parentPath;
  if (!declarationPath?.isImportDeclaration()) return null;
  const source = declarationPath.node.source.value;
  const existing = importedElementLocal(program, source, element);
  if (existing) return existing;
  const key = `${source}\n${element}`;
  const queued = pending.get(key);
  if (queued) return t.cloneNode(queued.local);
  const local = program.scope.hasBinding(element)
    ? program.scope.generateUidIdentifier(element)
    : t.identifier(element);
  pending.set(key, { declarationPath, element, local });
  return t.cloneNode(local);
}

function drawnRefParent(
  site: NodePath<TSTypeReference>,
): NodePath<TSTypeReference> | null {
  const params = site.parentPath;
  const parent = params.parentPath;
  if (!params.isTSTypeParameterInstantiation() || !parent?.isTSTypeReference())
    return null;
  const name = parent.node.typeName;
  const isRef =
    t.isIdentifier(name, { name: 'Ref' }) ||
    (t.isTSQualifiedName(name) && t.isIdentifier(name.right, { name: 'Ref' }));
  return isRef ? parent : null;
}

// Runs after `placeComponents`, also reaching files that only import a kept class
export function lowerDrawnTypeReferences(
  program: NodePath<Program>,
  file: string,
): void {
  program.scope.crawl();
  const elements = drawnImportElements(program, file);
  const sites = collectTypeSites(program);
  const pending = new Map<string, IPendingImport>();
  for (const { site, name } of sites) {
    if (site.scope.getBinding(name)?.scope !== program.scope) continue;
    const element = elements.get(name);
    if (!element) continue;
    const local = elementLocal(program, name, element, pending);
    if (!local) continue;

    if (site.isTSTypeReference()) {
      const ref = drawnRefParent(site);
      if (ref) {
        // Kept elements accept callbacks, not ref objects or direct Solid ref values
        const parameter = t.identifier('instance');
        parameter.typeAnnotation = t.tsTypeAnnotation(t.tsTypeReference(local));
        ref.replaceWith(
          t.tsFunctionType(
            null,
            [parameter],
            t.tsTypeAnnotation(t.tsVoidKeyword()),
          ),
        );
      } else {
        site.node.typeName = local;
      }
    } else if (site.isTSExpressionWithTypeArguments())
      site.node.expression = local;
  }
  for (const { declarationPath, element, local } of pending.values()) {
    declarationPath.insertAfter(
      t.importDeclaration(
        [t.importSpecifier(t.cloneNode(local), t.identifier(element))],
        t.cloneNode(declarationPath.node.source),
      ),
    );
  }
}
