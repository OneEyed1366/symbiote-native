// Angular-only forwarded refs below the root: nested, memoized, and combined animated refs
import { parse } from '@babel/parser';
import type { NodePath } from '@babel/traverse';
import type { JSXAttribute, Node } from '@babel/types';
import {
  DEFAULT_EXPORT,
  babelTypes as t,
  importedNameOf,
} from '../../source-graph.ts';
import { printCode } from '../codegen.ts';
import { relativeImport } from '../flow-color-inputs.ts';
import { hostNodeType } from '../host-ref-types.ts';
import type { IForwardingSite } from '../vue-sfc/callback-forwarding.ts';
import {
  declareBox,
  declareNodeHandle,
  isBelowRoot,
  refAttributes,
} from '../vue-sfc/forwarded-ref-helpers.ts';
export { rootHostRef } from '../vue-sfc/forwarded-ref.ts';
import { settleForwardedHandle } from '../vue-sfc/forwarded-ref.ts';
import { declaredRefNames } from '../vue-sfc/host-refs.ts';
import type { IHandle, IHandleTarget } from '../vue-sfc/imperative-handle.ts';
import { unmergeMemoizedRef } from '../vue-sfc/memoized-combined-ref.ts';
import {
  matchCombinedAnimatedRef,
  syncHelperLines,
  syncInEffects,
} from '../vue-sfc/nested-forward-combined.ts';
import { PORT_RUNTIME } from '../vue-sfc/runtime-names.ts';
import { isHostTag } from '../vue-sfc/template.ts';
import type { ITsxComponentInput } from '../vue-tsx/component.ts';

function isPlainRefAttribute(
  attr: NodePath<JSXAttribute>,
  refName: string,
): boolean {
  const { value } = attr.node;
  return (
    t.isJSXExpressionContainer(value) &&
    t.isIdentifier(value.expression, { name: refName })
  );
}

function propsHaveRef(node: Node): boolean {
  if (!t.isFunction(node) || node.params.length === 0) return false;
  if (node.params.length >= 2) return true;
  const [first] = node.params;
  if (t.isObjectPattern(first)) {
    return first.properties.some(
      prop =>
        t.isObjectProperty(prop) && t.isIdentifier(prop.key, { name: 'ref' }),
    );
  }
  const typeNode =
    t.isIdentifier(first) && t.isTSTypeAnnotation(first.typeAnnotation)
      ? first.typeAnnotation.typeAnnotation
      : null;
  if (!t.isTSTypeLiteral(typeNode)) return false;
  return typeNode.members.some(
    member =>
      t.isTSPropertySignature(member) &&
      t.isIdentifier(member.key, { name: 'ref' }),
  );
}

export function isForwardRefCall(node: Node): boolean {
  if (!t.isCallExpression(node)) return false;
  const { callee } = node;
  if (t.isIdentifier(callee))
    return ['createNativeWrapper', 'forwardRef'].includes(callee.name);
  return (
    t.isMemberExpression(callee, { computed: false }) &&
    t.isIdentifier(callee.property, { name: 'forwardRef' })
  );
}

function forwardsRefDecl(node: Node | undefined): boolean {
  if (!node) return false;
  if (t.isFunctionDeclaration(node) || t.isFunctionExpression(node))
    return propsHaveRef(node);
  if (t.isCallExpression(node)) return isForwardRefCall(node);
  if (!t.isVariableDeclarator(node) || !node.init) return false;
  if (isForwardRefCall(node.init)) return true;
  return propsHaveRef(node.init);
}

function localDeclarationOf(body: Node[], name: string): Node | undefined {
  for (const stmt of body) {
    const decl =
      t.isExportNamedDeclaration(stmt) && stmt.declaration
        ? stmt.declaration
        : stmt;
    if (t.isFunctionDeclaration(decl) && decl.id?.name === name) return decl;
    if (!t.isVariableDeclaration(decl)) continue;
    const hit = decl.declarations.find(d => t.isIdentifier(d.id, { name }));
    if (hit) return hit;
  }
  return undefined;
}

// Kept apart so `exportedDeclarationOf` stays readable: one branch for default vs named exports
function defaultExportTarget(body: Node[]): Node | undefined {
  for (const stmt of body) {
    if (t.isExportDefaultDeclaration(stmt)) {
      const decl = stmt.declaration;
      return t.isIdentifier(decl) ? localDeclarationOf(body, decl.name) : decl;
    }
    if (!t.isExportNamedDeclaration(stmt) || stmt.source) continue;
    const hit = stmt.specifiers.find(
      spec =>
        t.isExportSpecifier(spec) &&
        t.isIdentifier(spec.exported, { name: DEFAULT_EXPORT }),
    );
    if (hit && t.isExportSpecifier(hit))
      return localDeclarationOf(body, hit.local.name);
  }
  return undefined;
}

export function exportedDeclarationOf(
  body: Node[],
  exportName: string,
): Node | undefined {
  if (exportName === DEFAULT_EXPORT) return defaultExportTarget(body);
  for (const stmt of body) {
    if (!t.isExportNamedDeclaration(stmt) || !stmt.declaration) continue;
    const decl = localDeclarationOf([stmt], exportName);
    if (decl) return decl;
  }
  return undefined;
}

function exportedForwardsRef(
  file: string,
  exportName: string,
  readFile: ITsxComponentInput['readFile'],
): boolean {
  try {
    const ast = readFile(file);
    return forwardsRefDecl(exportedDeclarationOf(ast.program.body, exportName));
  } catch {
    return false;
  }
}

function isNestedForwardingComponent(
  attr: NodePath<JSXAttribute>,
  input: ITsxComponentInput,
): boolean {
  const element = attr.parentPath.parentPath?.node;
  if (!t.isJSXElement(element)) return false;
  const { name } = element.openingElement;
  if (!t.isJSXIdentifier(name) || isHostTag(input.tagOf(name))) return false;
  const binding = attr.scope.getBinding(name.name);
  if (!binding) return false;
  if (forwardsRefDecl(binding.path.node)) return true;
  const imported = relativeImport(attr, input.file, name.name);
  if (!imported) return false;
  return exportedForwardsRef(
    imported.target,
    importedNameOf(imported.binding.node),
    input.readFile,
  );
}

function reachNestedComponent(
  site: IForwardingSite,
  input: ITsxComponentInput,
  target: IHandleTarget,
  refName: string,
): IHandle | null {
  const matching = refAttributes(site.returned).filter(attr =>
    isPlainRefAttribute(attr, refName),
  );
  const [sole] = matching;
  if (matching.length !== 1 || sole === undefined) return null;
  if (!isBelowRoot(sole, site.returned, input.tagOf)) return null;
  if (!isNestedForwardingComponent(sole, input)) return null;
  sole.node.extra = { ...sole.node.extra, forwardsNativeRef: true };
  return declareNodeHandle(site, declareBox(site, [sole], target.rules), target)
    .handle;
}

function reachMemoizedHostRef(
  site: IForwardingSite,
  input: ITsxComponentInput,
  target: IHandleTarget,
): IHandle | null {
  const memoBox = unmergeMemoizedRef(
    site,
    input.rules,
    declaredRefNames(site.body, input.rules),
  );
  if (memoBox === null) return null;
  const matching = refAttributes(site.returned).filter(attr => {
    const element = attr.parentPath.parentPath?.node;
    return (
      isPlainRefAttribute(attr, memoBox) &&
      t.isJSXElement(element) &&
      isHostTag(input.tagOf(element.openingElement.name))
    );
  });
  if (!matching.some(attr => isBelowRoot(attr, site.returned, input.tagOf)))
    return null;
  return declareNodeHandle(site, memoBox, target).handle;
}

export function hasNativeRefForward(element: Node | null | undefined): boolean {
  if (!t.isJSXElement(element)) return false;
  return element.openingElement.attributes.some(
    attr =>
      t.isJSXAttribute(attr) &&
      t.isJSXIdentifier(attr.name, { name: 'ref' }) &&
      attr.extra?.forwardsNativeRef === true,
  );
}

export function componentRefLines(
  key: string,
  viewName: string,
  nativeAttach?: string,
): string[] {
  const isFwd = (name: string) =>
    `${name} && typeof ${name} === 'object' && 'setForwardedRef' in ${name} && typeof ${name}.setForwardedRef === 'function'`;
  const hand = nativeAttach
    ? `this.${key}Attach(node && typeof node === 'object' && 'nativeElement' in node ? hostInstance(node.nativeElement) ?? null : null)`
    : `this.handOver(this.scope.${key}Ref(), node)`;
  return [
    ...(nativeAttach ? [nativeAttach] : []),
    `  private ${key}Node: ${viewName} | null = null;`,
    `  @ViewChild('${key}') set ${key}(ref: ${viewName} | undefined) {`,
    '    const node = ref ?? null;',
    `    if (node === this.${key}Node) return;`,
    `    const previous = this.${key}Node;`,
    `    if (${isFwd('previous')}) previous.setForwardedRef(null);`,
    `    this.${key}Node = node;`,
    `    if (node && typeof node === 'object' && 'setForwardedRef' in node) {`,
    `      if (typeof node.setForwardedRef === 'function') node.setForwardedRef(this.scope.${key}Ref());`,
    '      return;',
    '    }',
    `    ${hand};`,
    '  }',
    `  ${key}Sync(): void {`,
    '    return;',
    '  }',
  ];
}

function angularCombinedRefStatements(
  box: string,
  onRefName: string,
  localRef: string,
  hostType: string,
) {
  const syncName = `${box}Sync`;
  const lines = [
    ...syncHelperLines(syncName, `${box}Last`),
    `const ${onRefName} = {`,
    `  get current(): ${hostType} | null {`,
    `    return ${box}.current;`,
    `  },`,
    `  set current(node: ${hostType} | null) {`,
    `    ${box}.current = node;`,
    `    ${syncName}(${localRef}, node);`,
    `  },`,
    `};`,
    `${PORT_RUNTIME.effect}(() => () => {`,
    `  ${box}.current = null;`,
    `  ${syncName}(${localRef}, null);`,
    `}, []);`,
  ];
  return parse(lines.join('\n'), {
    sourceType: 'module',
    plugins: ['typescript'],
  }).program.body;
}

function reachCombinedAnimatedRef(
  site: IForwardingSite,
  input: ITsxComponentInput,
  target: IHandleTarget,
): IHandle | null {
  const refs = refAttributes(site.returned);
  const [sole] = refs;
  if (refs.length !== 1 || sole === undefined) return null;
  if (!isBelowRoot(sole, site.returned, input.tagOf)) return null;
  const source = { file: input.file, readFile: input.readFile };
  const match = matchCombinedAnimatedRef(site, sole, source);
  if (!match) return null;
  const { declarator, onRefName, localRef } = match;
  const box = declareBox(site, [sole], target.rules);
  const hostType = printCode(hostNodeType(target.rules.reactivity.hostAdapter));
  syncInEffects(site.body, localRef, box, `${box}Sync`);
  target.rules.runtime.add(PORT_RUNTIME.effect);
  sole.node.extra = {
    ...sole.node.extra,
    forwardsNativeRef: isNestedForwardingComponent(sole, input),
  };
  sole.node.value = t.jsxExpressionContainer(t.identifier(onRefName));
  declarator.parentPath.replaceWithMultiple(
    angularCombinedRefStatements(box, onRefName, localRef, hostType),
  );
  return declareNodeHandle(site, box, target).handle;
}

export function settleAngularForwardedHandle(
  site: IForwardingSite,
  input: ITsxComponentInput,
  target: IHandleTarget,
): IHandle | null {
  const { refName } = site.props;
  if (refName !== null) {
    const nested = reachNestedComponent(site, input, target, refName);
    if (nested !== null) return nested;
    const combined = reachCombinedAnimatedRef(site, input, target);
    if (combined !== null) return combined;
    const memoized = reachMemoizedHostRef(site, input, target);
    if (memoized !== null) return memoized;
  }
  return settleForwardedHandle(site, input, target);
}
