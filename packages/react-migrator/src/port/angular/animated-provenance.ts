// Verify that `createAnimatedComponent` receivers come from RN Animated or Reanimated
import type { Scope } from '@babel/traverse';
import type {
  Expression,
  Node,
  Statement,
  VariableDeclarator,
} from '@babel/types';
import {
  DEFAULT_EXPORT,
  babelTypes as t,
  importedNameOf,
  resolveModule,
  type IReadFile,
} from '../../source-graph.ts';
import { REANIMATED_MODULE } from '../reanimated-package.ts';
import { unwrapCasts } from '../react-shapes.ts';
import { REACT_NATIVE_MODULE } from '../vue-sfc/sfc-imports.ts';

const IMPORT_NAMESPACE = 'namespace' as const;
const IMPORT_NAMED = 'named' as const;

export type IProvenance = {
  scope: Scope | null;
  body: Statement[];
  file: string;
  readFile: IReadFile;
  seen: Set<string>;
};

type IImportInfo = {
  source: string;
  imported: string;
  kind: typeof DEFAULT_EXPORT | typeof IMPORT_NAMESPACE | typeof IMPORT_NAMED;
};

function isRequireOf(
  node: Node | null | undefined,
  moduleName: string,
): boolean {
  if (!node) return false;
  const inner = unwrapCasts(node);
  if (!t.isCallExpression(inner) || inner.arguments.length !== 1) return false;
  if (!t.isIdentifier(inner.callee, { name: 'require' })) return false;
  return t.isStringLiteral(inner.arguments[0], { value: moduleName });
}

function isAllowedBridgeValue(node: Node | null | undefined): boolean {
  return (
    isRequireOf(node, REANIMATED_MODULE) ||
    t.isIdentifier(node, { name: 'undefined' }) ||
    t.isNullLiteral(node)
  );
}

function isReanimatedImport(info: IImportInfo): boolean {
  return (
    info.source === REANIMATED_MODULE &&
    (info.kind === DEFAULT_EXPORT || info.kind === IMPORT_NAMESPACE)
  );
}

function findImportInfo(
  body: Statement[],
  localName: string,
): IImportInfo | null {
  for (const stmt of body) {
    if (!t.isImportDeclaration(stmt)) continue;
    for (const spec of stmt.specifiers) {
      if (spec.local.name !== localName) continue;
      if (t.isImportDefaultSpecifier(spec)) {
        return {
          source: stmt.source.value,
          imported: DEFAULT_EXPORT,
          kind: DEFAULT_EXPORT,
        };
      }
      if (t.isImportNamespaceSpecifier(spec)) {
        return {
          source: stmt.source.value,
          imported: '*',
          kind: IMPORT_NAMESPACE,
        };
      }
      return {
        source: stmt.source.value,
        imported: importedNameOf(spec),
        kind: IMPORT_NAMED,
      };
    }
  }
  return null;
}

function isShadowedInScope(scope: Scope | null, name: string): boolean {
  if (!scope) return false;
  const binding = scope.getBinding(name);
  if (!binding) return true;
  if (binding.scope !== scope.getProgramParent()) return true;
  return (
    !binding.path.isImportSpecifier() &&
    !binding.path.isImportDefaultSpecifier() &&
    !binding.path.isImportNamespaceSpecifier()
  );
}

function resolveExportLocalName(
  body: Statement[],
  exportedName: string,
): string | null {
  for (const stmt of body) {
    if (!t.isExportNamedDeclaration(stmt)) continue;
    for (const spec of stmt.specifiers) {
      if (
        t.isExportSpecifier(spec) &&
        t.isIdentifier(spec.exported, { name: exportedName })
      ) {
        return spec.local.name;
      }
    }
    const { declaration } = stmt;
    if (!t.isVariableDeclaration(declaration)) continue;
    if (
      declaration.declarations.some(d =>
        t.isIdentifier(d.id, { name: exportedName }),
      )
    ) {
      return exportedName;
    }
  }
  return null;
}

function findVarDeclarator(
  body: Statement[],
  name: string,
): VariableDeclarator | null {
  for (const stmt of body) {
    const inner = t.isExportNamedDeclaration(stmt) ? stmt.declaration : stmt;
    if (!t.isVariableDeclaration(inner)) continue;
    const hit = inner.declarations.find(d => t.isIdentifier(d.id, { name }));
    if (hit) return hit;
  }
  return null;
}

function checkBridgeNode(
  node: Node,
  localName: string,
  state: { sawRequire: boolean; valid: boolean },
): void {
  if (!state.valid) return;
  if (
    t.isUpdateExpression(node) &&
    t.isIdentifier(node.argument, { name: localName })
  ) {
    state.valid = false;
    return;
  }
  if (
    !t.isAssignmentExpression(node) ||
    !t.isIdentifier(node.left, { name: localName })
  ) {
    return;
  }
  if (node.operator !== '=' || !isAllowedBridgeValue(node.right)) {
    state.valid = false;
    return;
  }
  if (isRequireOf(node.right, REANIMATED_MODULE)) state.sawRequire = true;
}

function hasOnlyReanimatedAssignments(
  body: Statement[],
  localName: string,
  initial: Expression | null | undefined,
): boolean {
  const state = { sawRequire: false, valid: true };
  if (initial !== null && initial !== undefined) {
    if (!isAllowedBridgeValue(initial)) return false;
    if (isRequireOf(initial, REANIMATED_MODULE)) state.sawRequire = true;
  }
  for (const stmt of body) {
    if (!state.valid) return false;
    t.traverseFast(stmt, node => checkBridgeNode(node, localName, state));
  }
  return state.valid && state.sawRequire;
}

function isReanimatedBridgeExport(
  body: Statement[],
  exportedName: string,
  file: string,
  seen: Set<string>,
): boolean {
  const visitKey = `${file}#${exportedName}`;
  if (seen.has(visitKey)) return false;
  seen.add(visitKey);
  const localName = resolveExportLocalName(body, exportedName);
  if (localName === null) return false;
  const imported = findImportInfo(body, localName);
  if (imported) return isReanimatedImport(imported);
  const declarator = findVarDeclarator(body, localName);
  if (!declarator) return false;
  return hasOnlyReanimatedAssignments(body, localName, declarator.init);
}

function isVerifiedReanimatedIdentifier(
  obj: Expression,
  ctx: IProvenance,
): boolean {
  if (!t.isIdentifier(obj)) return false;
  if (isShadowedInScope(ctx.scope, obj.name)) return false;
  const info = findImportInfo(ctx.body, obj.name);
  if (!info) return false;
  if (info.source === REANIMATED_MODULE) return isReanimatedImport(info);
  if (!info.source.startsWith('.')) return false;
  const resolved = resolveModule(ctx.file, info.source);
  if (resolved === null) return false;
  try {
    const bridgeBody = ctx.readFile(resolved).program.body;
    return isReanimatedBridgeExport(
      bridgeBody,
      info.imported,
      resolved,
      ctx.seen,
    );
  } catch {
    return false;
  }
}

export function isVerifiedAnimatedOwner(
  obj: Expression,
  ctx: IProvenance,
): boolean {
  if (
    (t.isMemberExpression(obj, { computed: false }) ||
      t.isOptionalMemberExpression(obj, { computed: false })) &&
    t.isIdentifier(obj.property, { name: DEFAULT_EXPORT })
  ) {
    return isVerifiedReanimatedIdentifier(obj.object, ctx);
  }
  if (!t.isIdentifier(obj)) return false;
  if (isShadowedInScope(ctx.scope, obj.name)) return false;
  const info = findImportInfo(ctx.body, obj.name);
  if (!info) return false;
  if (info.source === REACT_NATIVE_MODULE && info.imported === 'Animated') {
    return true;
  }
  return isVerifiedReanimatedIdentifier(obj, ctx);
}
