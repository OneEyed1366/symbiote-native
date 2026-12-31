// Projects explicit JSX attrs and non-destructured spread required inputs onto `[forwardedProps]`
import type { Expression, JSXElement, Node, TSType } from '@babel/types';
import {
  babelTypes as t,
  importedNameOf,
  resolveModule,
} from '../../source-graph.ts';
import { relativeImport } from '../flow-color-inputs.ts';
import { FRAMEWORK_MEMBERS } from '../vue-sfc/statements.ts';
import type { ITsxComponentInput } from '../vue-tsx/component.ts';
import type { IRootView } from './content-scope.ts';
import {
  exportedDeclarationOf,
  isForwardRefCall,
} from './forwarded-ref-below-root.ts';
import { inputsOf } from './prop-names.ts';
import { fcReferenceIn } from './prop-names-self.ts';
import {
  findReExport,
  firstParamPropsType,
  isFunctionNode,
} from './prop-names-typeof.ts';

const KEY_ATTR = 'key';
const spreadRequired = new WeakMap<JSXElement, readonly string[]>();
const targetRequired = new WeakMap<JSXElement, ReadonlySet<string>>();

const hasSpreadAttr = (element: JSXElement): boolean =>
  element.openingElement.attributes.some(attr => t.isJSXSpreadAttribute(attr));

function spreadObjectKeys(expr: Expression): string[] {
  if (t.isTSAsExpression(expr) || t.isParenthesizedExpression(expr)) {
    return spreadObjectKeys(expr.expression);
  }
  if (!t.isObjectExpression(expr)) return [];
  const keys: string[] = [];
  for (const prop of expr.properties) {
    if (t.isSpreadElement(prop)) {
      keys.push(...spreadObjectKeys(prop.argument));
    } else if (
      t.isObjectProperty(prop) &&
      !prop.computed &&
      t.isIdentifier(prop.key)
    ) {
      keys.push(prop.key.name);
    }
  }
  return keys;
}

function propsTypeFromFunction(node: Node): TSType | null {
  return isFunctionNode(node) ? firstParamPropsType(node) : null;
}

function propsTypeFromDecl(node: Node | undefined): TSType | null {
  if (!node) return null;
  const fromFn = propsTypeFromFunction(node);
  if (fromFn) return fromFn;
  if (!t.isVariableDeclarator(node)) return null;
  if (t.isIdentifier(node.id) && t.isTSTypeAnnotation(node.id.typeAnnotation)) {
    const ref = fcReferenceIn(node.id.typeAnnotation.typeAnnotation);
    if (ref !== null)
      return ref.typeParameters?.params[0] ?? t.tsTypeLiteral([]);
  }
  const { init } = node;
  if (!init) return null;
  if (t.isCallExpression(init) && isForwardRefCall(init)) {
    const typeArg = init.typeParameters?.params[1];
    if (typeArg) return typeArg;
    const [renderArg] = init.arguments;
    return renderArg ? propsTypeFromFunction(renderArg) : null;
  }
  return propsTypeFromFunction(init);
}

function resolveExportedDecl(
  file: string,
  exportName: string,
  readFile: ITsxComponentInput['readFile'],
  visited: Set<string>,
): { file: string; decl: Node } | null {
  const key = `${file}#${exportName}`;
  if (visited.has(key)) return null;
  visited.add(key);
  let body: Node[];
  try {
    body = readFile(file).program.body;
  } catch {
    return null;
  }
  const direct = exportedDeclarationOf(body, exportName);
  if (direct) return { file, decl: direct };
  const stmts = body.filter(t.isStatement);
  const reExport = findReExport(stmts, exportName);
  if (!reExport?.module) return null;
  const target = resolveModule(file, reExport.module);
  if (!target) return null;
  return resolveExportedDecl(target, reExport.localName, readFile, visited);
}

export function resolveTargetRequired(
  element: JSXElement,
  input: Pick<ITsxComponentInput, 'fn' | 'file' | 'readFile'>,
): ReadonlySet<string> | null {
  const { name } = element.openingElement;
  if (!t.isJSXIdentifier(name)) return null;
  const binding = input.fn.scope.getBinding(name.name);
  if (!binding) return null;
  let targetFile = input.file;
  let decl: Node | undefined = binding.path.node;
  const imported = relativeImport(input.fn, input.file, name.name);
  if (imported) {
    const resolved = resolveExportedDecl(
      imported.target,
      importedNameOf(imported.binding.node),
      input.readFile,
      new Set(),
    );
    if (!resolved) return null;
    targetFile = resolved.file;
    decl = resolved.decl;
  }
  const propsType = propsTypeFromDecl(decl);
  if (!propsType) return null;
  try {
    const members = inputsOf(propsType, {
      file: targetFile,
      readFile: input.readFile,
    });
    return new Set(members.filter(m => m.isRequired).map(m => m.name));
  } catch {
    return null;
  }
}

export function propsBinding(
  {
    isComponent,
    chosen,
    element,
  }: Pick<IRootView, 'isComponent' | 'chosen'> &
    Partial<Pick<IRootView, 'element'>>,
  bag: string,
  requiredInputs: readonly string[] = [],
): string {
  if (chosen !== null) return `[node]="${bag}"`;
  if (!isComponent) return `[symbioteHostProps]="${bag}"`;
  const required = projectedInputNames(element, requiredInputs)
    .map(name => ` [${name}]="${bag}.${name}"`)
    .join('');
  return `[forwardedProps]="${bag}"${required}`;
}

export function recordSpreadInputs(
  elements: readonly JSXElement[],
  ownerRequired: readonly string[],
  destructured: ReadonlySet<string>,
  resolveTarget?: (element: JSXElement) => ReadonlySet<string> | null,
): void {
  for (const element of elements) {
    const required = resolveTarget?.(element) ?? null;
    if (required !== null) targetRequired.set(element, required);
    const spreads = element.openingElement.attributes.filter(attr =>
      t.isJSXSpreadAttribute(attr),
    );
    if (spreads.length === 0) continue;
    const restored = new Set(
      spreads.flatMap(attr => spreadObjectKeys(attr.argument)),
    );
    const allowed = ownerRequired.filter(
      name =>
        (!destructured.has(name) || restored.has(name)) &&
        (required === null || required.has(name)),
    );
    spreadRequired.set(element, allowed);
  }
}

const isProjectableAttr = (name: string, allowed?: ReadonlySet<string>) =>
  !FRAMEWORK_MEMBERS.has(name) &&
  name !== KEY_ATTR &&
  (allowed === undefined || allowed.has(name));

function explicitAttrsOf(
  element: JSXElement | undefined,
  allowed?: ReadonlySet<string>,
): string[] {
  if (!element) return [];
  const names: string[] = [];
  for (const attr of element.openingElement.attributes) {
    if (!t.isJSXAttribute(attr) || !t.isJSXIdentifier(attr.name)) continue;
    const { name } = attr.name;
    if (isProjectableAttr(name, allowed)) names.push(name);
  }
  return names;
}

function projectedInputNames(
  element: Pick<IRootView, 'element'>['element'] | undefined,
  fallbackRequired: readonly string[],
): string[] {
  const allowed = element ? targetRequired.get(element) : undefined;
  const explicit = explicitAttrsOf(element, allowed);
  const fromSpread =
    element && hasSpreadAttr(element)
      ? (spreadRequired.get(element) ?? fallbackRequired)
      : fallbackRequired;
  const narrowedSpread =
    allowed === undefined
      ? fromSpread
      : fromSpread.filter(name => allowed.has(name));
  return [...new Set([...narrowedSpread, ...explicit])];
}
