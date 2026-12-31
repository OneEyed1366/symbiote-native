// Non-React targets run Symbiote's reanimated adapters; type-only links keep upstream's types
import type { NodePath } from '@babel/traverse';
import type {
  ExportNamedDeclaration,
  ImportDeclaration,
  Statement,
} from '@babel/types';
import { babelTypes as t } from '../source-graph.ts';
import {
  ANIMATED_REF,
  animatedRefAliases,
  separateAnimatedTypes,
} from './animated-scroll-types.ts';
import { REANIMATED_MODULE, REANIMATED_PACKAGE } from './reanimated-package.ts';
import { PORT_TARGET, type IPortTarget } from './targets.ts';
import { isTypeSpecifier } from './type-imports.ts';
import { TYPE_ONLY } from './vue-sfc/sfc-imports.ts';

type IReanimatedLink = ImportDeclaration | ExportNamedDeclaration;
type ILinkSpecifier = IReanimatedLink['specifiers'][number];

function isTypeLinkSpecifier(
  node: IReanimatedLink,
  specifier: ILinkSpecifier,
): boolean {
  if (t.isImportDeclaration(node)) {
    return t.isImportSpecifier(specifier)
      ? isTypeSpecifier(node, specifier)
      : node.importKind === TYPE_ONLY;
  }
  return (
    node.exportKind === TYPE_ONLY ||
    (t.isExportSpecifier(specifier) && specifier.exportKind === TYPE_ONLY)
  );
}

function cloneWithIndices(
  node: IReanimatedLink,
  indices: ReadonlySet<number>,
  source: string,
  typeOnly: boolean,
): IReanimatedLink {
  const copy = t.cloneNode(node);
  copy.source = t.stringLiteral(source);
  for (let at = copy.specifiers.length - 1; at >= 0; at--) {
    if (!indices.has(at)) copy.specifiers.splice(at, 1);
  }
  if (typeOnly) {
    if (t.isImportDeclaration(copy)) copy.importKind = TYPE_ONLY;
    else copy.exportKind = TYPE_ONLY;
    for (const specifier of copy.specifiers) {
      if (t.isImportSpecifier(specifier)) specifier.importKind = null;
      if (t.isExportSpecifier(specifier)) specifier.exportKind = null;
    }
  }
  return copy;
}

function partitionLinkSpecifiers(node: IReanimatedLink): {
  moved: Set<number>;
  keptTypes: Set<number>;
  loweredRefs: string[];
} {
  const moved = new Set<number>();
  const keptTypes = new Set<number>();
  const loweredRefs: string[] = [];
  node.specifiers.forEach((specifier, index) => {
    if (!isTypeLinkSpecifier(node, specifier)) {
      moved.add(index);
    } else if (
      t.isImportDeclaration(node) &&
      t.isImportSpecifier(specifier) &&
      t.isIdentifier(specifier.imported, { name: ANIMATED_REF })
    ) {
      loweredRefs.push(specifier.local.name);
    } else {
      keptTypes.add(index);
    }
  });
  return { moved, keptTypes, loweredRefs };
}

// Kept apart so `retargetReanimatedLink` stays flat: one branch per output link kind
function buildLinkReplacements(
  statement: NodePath<IReanimatedLink>,
  pkg: string,
  parts: ReturnType<typeof partitionLinkSpecifiers>,
): Statement[] {
  const { node } = statement;
  const replacements: Statement[] = [];
  if (parts.moved.size > 0) {
    replacements.push(cloneWithIndices(node, parts.moved, pkg, false));
  }
  if (parts.keptTypes.size > 0) {
    replacements.push(
      cloneWithIndices(node, parts.keptTypes, REANIMATED_MODULE, true),
    );
  }
  if (parts.loweredRefs.length > 0 && statement.isImportDeclaration()) {
    replacements.push(
      ...animatedRefAliases(parts.loweredRefs, statement.scope, pkg),
    );
  }
  return replacements;
}

export function retargetReanimatedLink(
  statement: NodePath<IReanimatedLink>,
  target: IPortTarget,
): boolean {
  const pkg =
    target === PORT_TARGET.react
      ? '@symbiote-native/reanimated/react'
      : REANIMATED_PACKAGE.get(target);
  const { node } = statement;
  if (!pkg || node.source?.value !== REANIMATED_MODULE) return false;
  if (node.specifiers.length === 0) return false;
  const isTypeOnly = t.isImportDeclaration(node)
    ? node.importKind === TYPE_ONLY
    : node.exportKind === TYPE_ONLY;
  if (isTypeOnly && !t.isImportDeclaration(node)) return false;
  if (statement.isImportDeclaration() && !isTypeOnly) {
    separateAnimatedTypes(statement, target === PORT_TARGET.react);
  }

  const parts = partitionLinkSpecifiers(node);
  if (parts.moved.size === 0 && parts.loweredRefs.length === 0) return false;

  const replacements = buildLinkReplacements(statement, pkg, parts);
  if (replacements.length === 1) statement.replaceWith(replacements[0]);
  else statement.replaceWithMultiple(replacements);
  return true;
}
