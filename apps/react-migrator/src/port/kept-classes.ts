// A class over a class of the package stays a class: `render` hands back data, not JSX
import type { NodePath } from '@babel/traverse';
import type {
  ClassDeclaration,
  Node,
  Statement,
  TSTypeReference,
} from '@babel/types';
import { babelTypes as t, importedNameOf, someNode } from '../source-graph.ts';
import { CHILDREN } from './factory-children-helpers.ts';
import { extendsReactComponent } from './class-components.ts';
import type { IKeptParts } from './class-components.ts';
import { RENDER, lifecycleOf } from './class-members.ts';
import { lowerClassRefs } from './class-factory.ts';
import { dataCall, drawnCall, hCall, lowerElements } from './kept-elements.ts';
import { prepareKeptTags } from './kept-member-tags.ts';
import type { IKeptRun } from './kept-elements.ts';
import {
  readsOnlyChild,
  readsPropsChildren,
  typeOnlyChild,
} from './kept-only-child.ts';
import { refuse } from './ledger.ts';

import { drawnClassImported, keptClassOf } from './package-facts.ts';
import { containsJsx } from './react-shapes.ts';
import { isComponentName, isHookName, isWrapperCall } from './react-shapes.ts';
import type { IReactBindings } from './react-shapes.ts';
import { PROPS_OF } from './react-types.ts';
import { PORT_TARGET } from './targets.ts';
import type { IPortTarget } from './targets.ts';
import { PORT_RUNTIME, VUE_API } from './vue-sfc/runtime-names.ts';
import {
  lowerDrawnHook,
  lowerPageInputs,
  lowerSolidData,
  renameHostTags,
} from './solid/child-data.ts';

export type { IKeptRun } from './kept-elements.ts';

type IDrawnNames = { name: string; element: string };
// What the component of a class is written from, beside its names
type IKeptNames = IDrawnNames &
  Pick<IKeptParts, 'propsType' | 'base' | 'open'> & { readsChildren?: boolean };

const RUNNABLE: ReadonlySet<IPortTarget> = new Set([
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
]);

// Svelte and Angular hand a helper's elements out as data, which their outlet draws: no `h` calls
const DATA_HELPER_TARGETS: ReadonlySet<IPortTarget> = new Set([
  PORT_TARGET.svelte,
  PORT_TARGET.angular,
]);
const KEPT_HELPER_TARGETS: ReadonlySet<IPortTarget> = new Set([
  ...RUNNABLE,
  ...DATA_HELPER_TARGETS,
]);
const KEPT_CLASS_TARGETS: ReadonlySet<IPortTarget> = KEPT_HELPER_TARGETS;

// A function handed to a call, as a `map` callback is, draws for that call and is no component
function callbacksIn(body: Node, react: IReactBindings): Set<Node> {
  const callbacks = new Set<Node>();
  t.traverseFast(body, each => {
    if (!t.isCallExpression(each) || isWrapperCall(each, react)) return;
    for (const argument of each.arguments) callbacks.add(argument);
  });
  return callbacks;
}

// Neither a component, a hook nor a factory of one: a function that holds elements only
function isJsxHelper(
  statement: NodePath<Statement>,
  { react, target }: IKeptRun,
): boolean {
  const { node } = statement;
  const declared = 'declaration' in node ? node.declaration : node;
  const [declarator] = t.isVariableDeclaration(declared)
    ? declared.declarations
    : [];
  const fn = t.isFunctionDeclaration(declared) ? declared : declarator?.init;
  const id = t.isFunctionDeclaration(declared) ? declared.id : declarator?.id;
  if (!t.isFunction(fn) || !t.isIdentifier(id)) return false;
  if (isComponentName(id.name)) return false;
  const isVue = target === PORT_TARGET.vueSfc || target === PORT_TARGET.vueTsx;
  if (!isVue && isHookName(id.name)) return false;
  // A factory holds its component inside
  const callbacks = callbacksIn(fn.body, react);
  const isFactory = someNode(fn.body, each => {
    return t.isFunction(each) && containsJsx(each) && !callbacks.has(each);
  });
  return !isFactory && containsJsx(fn);
}

// A render helper is no component and no factory. Vue takes its elements as `h` calls,
// Solid reads the JSX as written, Svelte as data: true says the statement keeps it
export function lowerJsxHelper(
  statement: NodePath<Statement>,
  run: IKeptRun,
): boolean {
  if (!KEPT_HELPER_TARGETS.has(run.target)) return false;
  const lower = (scope: NodePath) => {
    lowerElements(scope, run, dataCall);
    run.runtime.add(PORT_RUNTIME.drawData);
  };
  if (run.target === PORT_TARGET.solid && lowerSolidData(statement, run, lower))
    return false;
  const isData = DATA_HELPER_TARGETS.has(run.target);
  if (isData) lowerPageInputs(statement, run, lower);
  const isDrawnHook = isData && lowerDrawnHook(statement, run);
  if (!isDrawnHook && !isJsxHelper(statement, run)) return false;
  if (run.target === PORT_TARGET.solid) {
    renameHostTags(statement, run);
    return true;
  }
  lowerElements(statement, run, isData ? dataCall : hCall);
  // Only once every element is lowered: a refused helper leaves no import behind
  if (isData) run.runtime.add(PORT_RUNTIME.drawData);
  else run.moduleApis.add(VUE_API.h);
  return false;
}

const elementNameOf = (name: string): string => `${name}Element`;

// A drawn class gave its name to its component, so who means the class takes the new name,
// importing it where `local` was imported
function useElement(local: string, drawn: string, run: IKeptRun): string {
  const element = elementNameOf(drawn);
  const { scope, node } = run.program;
  const imported = scope.getBinding(local)?.path.parentPath;
  const { body } = node;
  const isThere = body.some(
    each =>
      t.isImportDeclaration(each) &&
      each.specifiers.some(s => s.local.name === element),
  );
  if (imported?.isImportDeclaration() && !isThere) {
    const specifier = t.importSpecifier(
      t.identifier(element),
      t.identifier(element),
    );
    const source = t.cloneNode(imported.node.source);
    imported.insertAfter(t.importDeclaration([specifier], source));
  }
  return element;
}

// `ComponentProps<typeof Own>` is what the constructor takes, `Own` being no React class now
function rewritePropsOf(path: NodePath<TSTypeReference>, name: string): void {
  const { typeName, typeParameters } = path.node;
  const bare = t.isTSQualifiedName(typeName) ? typeName.right : typeName;
  const [own] = typeParameters?.params ?? [];
  if (!t.isIdentifier(bare, { name: PROPS_OF }) || !t.isTSTypeQuery(own))
    return;
  if (!t.isIdentifier(own.exprName, { name })) return;
  const constructs = t.identifier('ConstructorParameters');
  const taken = t.tsTypeReference(
    constructs,
    t.tsTypeParameterInstantiation([own]),
  );
  path.replaceWith(
    t.tsIndexedAccessType(taken, t.tsLiteralType(t.numericLiteral(0))),
  );
}

// `Path | null` of an imported kept class is the type of the class, not of its component
function renameImportedDrawnTypes(run: IKeptRun): void {
  run.program.traverse({
    TSTypeReference({ node }) {
      const { typeName } = node;
      if (!t.isIdentifier(typeName)) return;
      const specifier = run.program.scope.getBinding(typeName.name)?.path;
      if (
        !specifier?.isImportDefaultSpecifier() &&
        !specifier?.isImportSpecifier()
      )
        return;
      const { parent } = specifier;
      if (!t.isImportDeclaration(parent)) return;
      const imported = importedNameOf(specifier.node);
      const drawn = drawnClassImported(run.file, parent.source.value, imported);
      if (drawn !== null)
        node.typeName = t.identifier(useElement(typeName.name, drawn, run));
    },
  });
}

// Kept apart from the type rewrites above so renaming a drawn class reads as one sequence
function renameDrawn(
  declaration: ClassDeclaration,
  run: IKeptRun,
  isDrawn: boolean,
) {
  const name = declaration.id?.name ?? '';
  const element = isDrawn ? elementNameOf(name) : name;
  declaration.id = t.identifier(element);
  run.program.traverse({
    TSTypeReference(path) {
      if (t.isIdentifier(path.node.typeName, { name }))
        path.node.typeName = t.identifier(element);
      rewritePropsOf(path, name);
    },
    TSTypeQuery({ node }) {
      if (t.isIdentifier(node.exprName, { name }))
        node.exprName = t.identifier(element);
    },
  });
  renameImportedDrawnTypes(run);
  return { name, element };
}

export { retypeInstances } from './kept-instance-types.ts';

// The component of a class: a constant made at run time, or a class a target writes out
function componentOf(names: IKeptNames, run: IKeptRun) {
  const { name, element } = names;
  if (run.portKept === undefined) {
    run.runtime.add(PORT_RUNTIME.keptElement);
    const made = t.callExpression(t.identifier(PORT_RUNTIME.keptElement), [
      t.identifier(element),
      ...(names.readsChildren ? [t.booleanLiteral(true)] : []),
    ]);
    return t.variableDeclaration('const', [
      t.variableDeclarator(t.identifier(name), made),
    ]);
  }
  run.runtime.add(PORT_RUNTIME.keptComponent);
  const { file, readFile, program } = run;
  return run.portKept({ ...names, file, readFile, program });
}

// Runs once the class has passed, so a refusal leaves no component of a class that is gone
function declareKept(
  statement: NodePath<Statement>,
  run: IKeptRun,
  names: IKeptNames,
) {
  const { name } = names;
  const { node } = statement;
  const declaration = 'declaration' in node ? node.declaration : node;
  if (!t.isClassDeclaration(declaration)) return;
  const constant = componentOf(names, run);
  const isDefault = statement.isExportDefaultDeclaration();
  const isNamed = statement.isExportNamedDeclaration();
  // Another file may extend or type by the class itself, so it is exported beside its component
  statement.replaceWith(t.exportNamedDeclaration(declaration));
  // The class gave its name to the component, so the scope may hold it for one only
  statement.scope.removeBinding(name);
  const exported = isNamed ? t.exportNamedDeclaration(constant) : constant;
  const after = isDefault
    ? [constant, t.exportDefaultDeclaration(t.identifier(name))]
    : [exported];
  statement.insertAfter(after);
}

const NO_CHILDREN_ON_PROPS_TARGETS: ReadonlySet<IPortTarget> = new Set([
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.angular,
]);

function widenPropsForChildren(
  declaration: NodePath<ClassDeclaration>,
  run: IKeptRun,
): void {
  const { node } = declaration;
  const readsSource = typeOnlyChild(declaration, run);
  if (!readsSource && !NO_CHILDREN_ON_PROPS_TARGETS.has(run.target)) return;
  const typeParams = node.superTypeParameters;
  const first = typeParams?.params[0];
  if (!typeParams || !t.isTSType(first) || !readsPropsChildren(node.body))
    return;
  const childrenField = Object.assign(
    t.tsPropertySignature(
      t.identifier(CHILDREN),
      t.tsTypeAnnotation(t.tsUnknownKeyword()),
    ),
    { optional: true },
  );
  // Solid and Svelte pass a child source here, even when the public prop names a snippet
  const own = readsSource
    ? t.tsTypeReference(
        t.identifier('Omit'),
        t.tsTypeParameterInstantiation([
          first,
          t.tsLiteralType(t.stringLiteral(CHILDREN)),
        ]),
      )
    : first;
  typeParams.params[0] = t.tsIntersectionType([
    own,
    t.tsTypeLiteral([childrenField]),
  ]);
}

// The class extends what the port has in place of `React.Component`, or the element of its base,
// whose component then hands its inputs on
function rebase(
  declaration: NodePath<ClassDeclaration>,
  drawnBase: string | null,
  run: IKeptRun,
) {
  const { node } = declaration;
  if (extendsReactComponent(node.superClass, run.react)) {
    // Vue and Angular `IViewProps` omit `children`, though `PortedComponent` receives it at runtime
    widenPropsForChildren(declaration, run);
    node.superClass = t.identifier(PORT_RUNTIME.portedComponent);
    run.runtime.add(PORT_RUNTIME.portedComponent);
  }
  if (drawnBase === null || !t.isIdentifier(node.superClass)) return undefined;
  const component = node.superClass.name;
  const element = useElement(component, drawnBase, run);
  node.superClass = t.identifier(element);
  return { component, element };
}

function prepareKeptMember(
  member: NodePath,
  isRender: boolean,
  isBasePortedComponent: boolean,
): void {
  if (member.isClassMethod()) {
    // `PortedComponent` does not declare `render`, so `override` is invalid on direct subclasses
    if (isRender && isBasePortedComponent) member.node.override = false;
    // `React.ReactNode` is not what a kept render or helper method hands back
    member.node.returnType = null;
    return;
  }
  if (member.isClassProperty() && t.isFunction(member.node.value)) {
    member.node.value.returnType = null;
    member.node.typeAnnotation = null;
  }
}

function lowerKeptMember(
  member: NodePath,
  run: IKeptRun,
  isBasePortedComponent: boolean,
): void {
  if (!member.isClassMethod() && !member.isClassProperty()) return;
  const isRender =
    member.isClassMethod() && t.isIdentifier(member.node.key, { name: RENDER });
  if (!isRender && !containsJsx(member.node)) return;
  prepareKeptMember(member, isRender, isBasePortedComponent);
  const isStatic = Boolean(member.node.static);
  lowerElements(member, run, isStatic ? dataCall : drawnCall);
  if (isStatic) run.runtime.add(PORT_RUNTIME.drawData);
}

// Returns what is left to do once the rest of the port has taken the class
export function lowerKeptClass(statement: NodePath<Statement>, run: IKeptRun) {
  const isExport =
    statement.isExportNamedDeclaration() ||
    statement.isExportDefaultDeclaration();
  const declaration = isExport ? statement.get('declaration') : statement;
  if (Array.isArray(declaration) || !declaration.isClassDeclaration()) return;
  const { node } = declaration;
  const found = node.id && keptClassOf(run.file, node.id.name);
  if (!found) return;
  if (!KEPT_CLASS_TARGETS.has(run.target))
    refuse(`a kept class has no runtime for ${run.target} yet`);
  const [untold] = lifecycleOf(node).untold;
  if (untold !== undefined)
    refuse(`class component member ${untold} has no rule`);
  const propsType = node.superTypeParameters?.params.find(each =>
    t.isTSType(each),
  );
  const readsChildren =
    run.target === PORT_TARGET.svelte && readsOnlyChild(declaration, run.react);
  const base = rebase(declaration, found.drawnBase, run);
  lowerClassRefs(declaration, run);
  prepareKeptTags(declaration, run.program, run.react);
  for (const member of declaration.get('body').get('body')) {
    lowerKeptMember(member, run, base === undefined);
  }
  const declared = t.isTSTypeParameterDeclaration(node.typeParameters)
    ? node.typeParameters.params
    : [];
  const names = {
    ...renameDrawn(node, run, found.isDrawn),
    propsType,
    base,
    readsChildren,
    open: declared.map(each => each.name),
  };
  return found.isDrawn ? () => declareKept(statement, run, names) : undefined;
}
