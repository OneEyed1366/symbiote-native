// Sorts a file's top-level statements to their rule: component, context, hook, kept, or refused
import { basename } from 'node:path';
import type { NodePath } from '@babel/traverse';
import type {
  Function as IFunction,
  Node,
  Program,
  Statement,
  TSPropertySignature,
  TSTypeElement,
} from '@babel/types';
import {
  babelTypes as t,
  NAMESPACE_IMPORT,
  PLATFORM_PART,
} from '../../source-graph.ts';
import { lowerClassDeclaration } from '../class-factory.ts';
import { lowerCreateElementCalls } from '../lower-create-element.ts';
import { refuse } from '../ledger.ts';
import {
  isWebInstanceCheck,
  portContext,
  portEffectAlias,
  retypeNativeHostRefs,
  retypeScrollCells,
} from '../react-imports.ts';
import {
  reactBindings,
  containsJsx,
  isComponentName,
  isHeadless,
  reactImportOf,
  unwrapComponent,
  exportUnwrapped,
  dropDisplayNameBlock,
  isDisplayNameBlock,
} from '../react-shapes.ts';
import {
  isChildrenTyped,
  isDataType,
  lowerChildReads,
  retypeElements,
} from '../react-types.ts';
import {
  retypeVueElementSpecials,
  wrapperPropTypeNodes,
} from './element-type-args.ts';
import { dropDangling } from '../dropped-references.ts';
import { prepareComponent, isVueHelperInput } from './vue-setup.ts';
import type { ITsxComponentInput } from '../vue-tsx/component.ts';
import { BRIDGE_METHOD } from './hooks.ts';
import { rememberDroppedRef } from './handle-type.ts';
import { widenVueChildArrayQueries } from './child-array-types.ts';
import { typeMembers } from './sfc-imports.ts';
import {
  dropComponentStatic,
  guarded,
  portByShape,
} from './statement-dispatch.ts';
import { portWrapComponent } from './wrap-component.ts';

const CHILDREN_MEMBER = 'children';
const REF_MEMBER = 'ref';
const REF_OBJECT_TYPE_NAMES = ['MutableRefObject', 'RefObject'] as const;
type IRefObjectType = (typeof REF_OBJECT_TYPE_NAMES)[number];
const REF_OBJECT_TYPES: ReadonlySet<string> = new Set<IRefObjectType>(
  REF_OBJECT_TYPE_NAMES,
);
// Members of a props type Vue does not take as props; each goes with its React type
export const FRAMEWORK_MEMBERS: ReadonlyMap<string, string> = new Map([
  [CHILDREN_MEMBER, 'children is the default slot, not a prop'],
  [REF_MEMBER, 'ref is a template ref, not a prop'],
]);
const BRIDGE_MEMBERS: ReadonlySet<string> = new Set(
  Object.values(BRIDGE_METHOD),
);

// Normalize declarations separately so every target dispatches on the same shapes.
import {
  declaredName,
  hookAsFunction,
  innerDeclaration,
} from './statement-forms.ts';
import type { IComponentSite, IFileRun } from './statement-forms.ts';
export { declaredName, hoistReactForms, programOf } from './statement-forms.ts';
export { guarded };
export type {
  IComponentSite,
  IFileRun,
  ITargetRun,
} from './statement-forms.ts';
type IFactorySource = Pick<ITsxComponentInput, 'file' | 'readFile' | 'tagOf'>;
export { reactBindings };

function keepsChildren(run: IFileRun, scope: NodePath): boolean {
  if (isChildrenTyped(run)) return true;
  if (!scope.isStatement()) return false;
  const name = declaredName(scope.node);
  return run.hookInputTypes.has(name) || isVueHelperInput(run, name);
}

// A type import of `react` is read here too: `ReactElement` is a type wherever it comes from
function retypeReactElements(run: IFileRun, scope: NodePath): void {
  const react = reactBindings(run.program, true);
  const twins = {
    ...run.reactivity,
    isChildrenTyped: keepsChildren(run, scope),
  };
  retypeVueElementSpecials(scope, react, twins);
  retypeElements(scope, react, twins, run.file);
}

// A component's return type is not printed; params, wrapper props, and body name element types
export function retypeComponent(run: IFileRun, { fn }: IComponentSite): void {
  const react = reactBindings(run.program, true);
  for (const part of [
    ...wrapperPropTypeNodes(fn, react),
    ...fn.get('params'),
    fn.get('body'),
  ]) {
    retypeReactElements(run, part);
  }
}

const rendersAnything = (fn: IFunction): boolean =>
  containsJsx(fn) || isHeadless(fn);

function defaultCandidate(
  declaration: NodePath<Statement>,
  run: IFileRun,
): { name: string; fn: NodePath<IFunction> } | null {
  if (!declaration.isExportDefaultDeclaration()) return null;
  const inner = declaration.get('declaration');
  const fn = inner.isExpression() ? unwrapComponent(inner, run.react) : null;
  if (fn === null) return null;
  const stem = basename(run.file)
    .replace(PLATFORM_PART, '')
    .replace(/\.[^.]+$/, '');
  const ownId =
    t.isFunctionDeclaration(fn.node) || t.isFunctionExpression(fn.node)
      ? fn.node.id
      : null;
  const base = ownId && ownId.name !== '' ? ownId.name : stem;
  const preferred = isComponentName(base) ? base : 'Component';
  const name = declaration.scope.hasBinding(preferred)
    ? declaration.scope.generateUidIdentifier(preferred).name
    : preferred;
  return { name, fn };
}

function candidateFunction(
  declaration: NodePath<Statement>,
  run: IFileRun,
): { name: string; fn: NodePath<IFunction> } | null {
  if (declaration.isFunctionDeclaration()) {
    const name = declaration.node.id?.name ?? '';
    return isComponentName(name) ? { name, fn: declaration } : null;
  }
  if (declaration.isExportDefaultDeclaration())
    return defaultCandidate(declaration, run);
  if (!declaration.isVariableDeclaration()) return null;
  const [declarator] = declaration.get('declarations');
  const init = declarator?.get('init');
  const id = declarator?.node.id;
  if (!init?.isExpression() || !t.isIdentifier(id) || !isComponentName(id.name))
    return null;
  const fn = unwrapComponent(init, run.react);
  return fn ? { name: id.name, fn } : null;
}

function collectComponent(
  statement: NodePath<Statement>,
  declaration: NodePath<Statement>,
  run: IFileRun,
): boolean {
  const candidate = candidateFunction(declaration, run);
  if (candidate && rendersAnything(candidate.fn.node)) {
    prepareComponent(candidate.fn, run);
    run.components.push({
      name: candidate.name,
      statement,
      fn: candidate.fn,
      isExported: statement.isExportNamedDeclaration(),
      isDefault: statement.isExportDefaultDeclaration(),
    });
    return true;
  }
  return portWrapComponent(statement, declaration, candidate, run);
}

// `const X = Ctx.Consumer` over a context of this file, where the target makes the component
function portConsumerAlias(
  declaration: NodePath<Statement>,
  run: IFileRun,
): boolean {
  if (run.portConsumer === undefined || !declaration.isVariableDeclaration())
    return false;
  const [declarator, ...others] = declaration.node.declarations;
  const init = declarator?.init;
  if (
    others.length > 0 ||
    !t.isIdentifier(declarator?.id) ||
    !t.isMemberExpression(init)
  )
    return false;
  const { object, property } = init;
  if (!t.isIdentifier(object) || !run.contexts.has(object.name)) return false;
  if (!t.isIdentifier(property, { name: BRIDGE_METHOD.consumer })) return false;
  const { name } = declarator.id;
  declaration.scope.removeBinding(name);
  declaration.replaceWith(run.portConsumer(name, object.name));
  return true;
}

const REACT_NAMESPACE = 'React';
const DEFAULT_IMPORT = 'default';

function refTypeName(
  typeName: Node,
  react: ReadonlyMap<string, string>,
): string | null {
  if (t.isIdentifier(typeName))
    return react.get(typeName.name) ?? typeName.name;
  if (!t.isTSQualifiedName(typeName) || !t.isIdentifier(typeName.left))
    return null;
  if (!t.isIdentifier(typeName.right)) return null;
  const left = typeName.left.name;
  const bound = react.get(left);
  const isReactNamespace =
    left === REACT_NAMESPACE ||
    bound === DEFAULT_IMPORT ||
    bound === NAMESPACE_IMPORT;
  return isReactNamespace ? typeName.right.name : null;
}

function usesRefCurrent(program: NodePath<Program>): boolean {
  let found = false;
  program.traverse({
    MemberExpression(path) {
      const { node } = path;
      if (node.computed || !t.isIdentifier(node.property, { name: 'current' }))
        return;
      const isBareRef = t.isIdentifier(node.object, { name: REF_MEMBER });
      const isMemberRef =
        t.isMemberExpression(node.object) &&
        !node.object.computed &&
        t.isIdentifier(node.object.property, { name: REF_MEMBER });
      if (!isBareRef && !isMemberRef) return;
      found = true;
      path.stop();
    },
  });
  return found;
}

// Keep `children` for prop targets, and `ref` objects when `.ref.current` is accessed
function frameworkNoteOf(
  member: TSTypeElement,
  isChildrenProp: boolean,
  keepsRef: (member: TSPropertySignature) => boolean,
): string | undefined {
  if (!t.isTSPropertySignature(member) || !t.isIdentifier(member.key))
    return undefined;
  const { name } = member.key;
  if (isChildrenProp && name === CHILDREN_MEMBER) return undefined;
  if (name === REF_MEMBER && keepsRef(member)) return undefined;
  return FRAMEWORK_MEMBERS.get(name);
}

function dropFrameworkMembers(
  declaration: NodePath<Statement>,
  run: IFileRun,
): string[] {
  const members = typeMembers(declaration.node);
  if (!members) return [];

  let refCurrentChecked: boolean | undefined;

  const keepsRef = (member: TSPropertySignature): boolean => {
    if (run.reactivity.isRefProp) return true;

    const { typeAnnotation } = member.typeAnnotation ?? {};
    if (!t.isTSTypeReference(typeAnnotation)) return false;

    const name = refTypeName(
      typeAnnotation.typeName,
      reactBindings(run.program, true),
    );
    if (name === null || !REF_OBJECT_TYPES.has(name)) return false;

    refCurrentChecked ??= usesRefCurrent(run.program);
    return refCurrentChecked;
  };

  const innerDecl = t.isExportNamedDeclaration(declaration.node)
    ? declaration.node.declaration
    : declaration.node;
  const declName =
    t.isTSInterfaceDeclaration(innerDecl) ||
    t.isTSTypeAliasDeclaration(innerDecl)
      ? innerDecl.id.name
      : null;
  const isChildrenProp = keepsChildren(run, declaration);
  const notes = members.flatMap(
    member => frameworkNoteOf(member, isChildrenProp, keepsRef) ?? [],
  );
  const kept = members.filter(member => {
    const note = frameworkNoteOf(member, isChildrenProp, keepsRef);
    const isRefField =
      t.isTSPropertySignature(member) &&
      t.isIdentifier(member.key, { name: 'ref' });
    if (note !== undefined && declName !== null && isRefField) {
      rememberDroppedRef(run.program.node, declName, member);
    }
    return note === undefined;
  });
  members.splice(0, members.length, ...kept);
  return notes;
}

function refuseLeftoverReact(
  statement: NodePath<Statement>,
  run: IFileRun,
): void {
  statement.traverse({
    Identifier(path) {
      if (!path.isReferencedIdentifier()) return;
      const imported = reactImportOf(path, path.node.name, run.react);
      if (imported === undefined) return;
      if (isWebInstanceCheck(path, imported, run.file)) {
        path.node.extra = { ...path.node.extra, webInstanceCheck: true };
        return;
      }
      // `import('x').Name` names that module's export, whatever the file imports as `Name`
      if (path.parentPath.isTSImportType()) return;
      // A name `react` gave that the port's runtime gives now
      const isOurs = [...run.runtime].some(name => name === path.node.name);
      if (!isDataType(path, imported, run.program.node) && !isOurs) {
        refuse(`React API ${path.node.name} has no rule`);
      }
    },
    MemberExpression(path) {
      const { object, property } = path.node;
      const isContextMember =
        t.isIdentifier(object) && run.contexts.has(object.name);
      const member = t.isIdentifier(property) ? property.name : '';
      const isUnbuilt =
        member === BRIDGE_METHOD.consumer && !run.reactivity.hasContextConsumer;
      if (
        isContextMember &&
        !path.node.extra?.keptProvider &&
        (isUnbuilt || !BRIDGE_MEMBERS.has(member))
      ) {
        refuse(`context member ${member} has no rule`);
      }
    },
  });
}

// Rewrites `(cond, wrapper)` from `portEffectAlias` to avoid TS2695
function flattenEffectAlias(
  statement: NodePath<Statement>,
  declaration: NodePath<Statement>,
): void {
  if (!declaration.isVariableDeclaration()) return;

  const [declarator] = declaration.node.declarations;
  if (!declarator || !t.isSequenceExpression(declarator.init)) return;

  const [condition, wrapper, ...rest] = declarator.init.expressions;
  if (!condition || !wrapper || rest.length > 0) return;

  declarator.init = wrapper;
  statement.insertBefore(
    t.expressionStatement(t.unaryExpression('void', condition)),
  );
}

// Rewrites remaining React types/child reads and refuses any React API still unported
function finishStatement(
  statement: NodePath<Statement>,
  declaration: NodePath<Statement>,
  run: IFileRun,
  factorySource?: IFactorySource,
): string[] {
  const notes = dropFrameworkMembers(declaration, run);
  lowerChildReads(statement, run);
  retypeReactElements(run, statement);
  widenVueChildArrayQueries(statement);
  retypeNativeHostRefs(statement, run, factorySource);
  refuseLeftoverReact(statement, run);
  return notes;
}

// Returns notes for the ledger; a component is only collected here and ported by the file step
export function portStatement(
  statement: NodePath<Statement>,
  run: IFileRun,
  keepsJsx = false,
  factorySource?: IFactorySource,
): string[] {
  lowerCreateElementCalls(statement, run.react);
  // A ClassDeclaration owns a scope of its own; crawling it re-registers its name in the
  // untouched parent Program scope and throws Duplicate declaration, so crawl the Program
  statement.scope.getProgramParent().crawl();
  retypeScrollCells(statement, run);
  exportUnwrapped(statement, run.react);
  if (dropDangling(statement, run.entries)) return [];
  if (isDisplayNameBlock(statement.node)) {
    dropDisplayNameBlock(statement);
    return [];
  }
  const declaration = lowerClassDeclaration(
    hookAsFunction(innerDeclaration(statement), factorySource),
    run,
    factorySource,
  );
  if (collectComponent(statement, declaration, run)) return [];
  if (portContext(declaration, run) || portConsumerAlias(declaration, run))
    return [];

  if (portEffectAlias(declaration, run)) {
    flattenEffectAlias(statement, declaration);
    return [];
  }

  const dropped = dropComponentStatic(statement, run);
  if (dropped !== null) return dropped;

  const notes = portByShape(
    declaration,
    run,
    !keepsJsx && containsJsx(statement.node),
    factorySource,
  );

  notes.push(...finishStatement(statement, declaration, run, factorySource));
  return notes;
}
