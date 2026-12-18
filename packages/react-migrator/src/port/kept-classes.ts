// A class over a class of the package stays a class: `render` hands back data, not JSX
import type { NodePath } from '@babel/traverse';
import type {
  ClassDeclaration,
  Expression,
  JSXElement,
  Node,
  Program,
  Statement,
} from '@babel/types';
import { babelTypes as t, importedNameOf, someNode } from '../source-graph.ts';
import type { IReadFile } from '../source-graph.ts';
import { COMPONENT_BASES, extendsReactComponent } from './class-components.ts';
import type { IKeptParts, IKeptPort } from './class-components.ts';
import { RENDER, lifecycleOf } from './class-members.ts';
import { refuse } from './ledger.ts';
import { importOf } from './native-views.ts';
import { drawnClassImported, keptClassOf } from './package-facts.ts';
import { NAMESPACE, PROPS, REACT_MODULE, containsJsx } from './react-shapes.ts';
import { isComponentName, isHookName, isWrapperCall } from './react-shapes.ts';
import type { IReactBindings } from './react-shapes.ts';
import { PROPS_OF } from './react-types.ts';
import { PORT_TARGET } from './targets.ts';
import type { IPortTarget } from './targets.ts';
import { PORT_RUNTIME, VUE_API } from './vue-sfc/runtime-names.ts';
import type { IPortRuntime, IVueApi } from './vue-sfc/runtime-names.ts';
import {
  KEY_PROP,
  TAG_KIND,
  attributeValue,
  isHostTag,
} from './vue-sfc/template.ts';
import type { ITag } from './vue-sfc/template.ts';
import { keepBareImport } from './vue-tsx/sites.ts';
import {
  lowerDrawnHook,
  lowerPageInputs,
  lowerSolidData,
  renameHostTags,
} from './solid/child-data.ts';

type IDrawnNames = { name: string; element: string };
// What the component of a class is written from, beside its names
type IKeptNames = IDrawnNames & Pick<IKeptParts, 'propsType' | 'base' | 'open'>;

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

export type IKeptRun = {
  file: string;
  readFile: IReadFile;
  portKept?: IKeptPort;
  program: NodePath<Program>;
  target: IPortTarget;
  react: IReactBindings;
  runtime: Set<IPortRuntime>;
  moduleApis: Set<IVueApi>;
  tagOf: (name: JSXElement['openingElement']['name']) => ITag;
};

// What an element draws and the props it takes, its children aside
function elementOf({ openingElement }: JSXElement, { tagOf }: IKeptRun) {
  const { name, attributes } = openingElement;
  const tag = tagOf(name);
  if (tag.kind === TAG_KIND.provider || !t.isJSXIdentifier(name)) {
    return refuse('a kept render draws a context or a member tag: no rule yet');
  }
  const viewName = tag.kind === TAG_KIND.native ? tag.viewName : tag.name;
  // A component of the package is drawn by its value, a host one by its view name
  const type = isHostTag(tag)
    ? t.stringLiteral(viewName)
    : t.identifier(name.name);
  const props = attributes.map(each => {
    if (t.isJSXSpreadAttribute(each)) return t.spreadElement(each.argument);
    const written = String(each.name.name);
    const key = t.isValidIdentifier(written)
      ? t.identifier(written)
      : t.stringLiteral(written);
    return t.objectProperty(
      key,
      attributeValue(each) ?? t.booleanLiteral(true),
    );
  });
  return { type, props: t.objectExpression(props) };
}

type IParts = ReturnType<typeof elementOf> & { written: Expression[] };

const FRAGMENT = 'Fragment';

// A lowered element is an expression, which a JSX parent takes in braces
function swapElement(path: NodePath, lowered: Expression): void {
  const isJsxChild =
    path.parentPath?.isJSXElement() || path.parentPath?.isJSXFragment();
  path.replaceWith(isJsxChild ? t.jsxExpressionContainer(lowered) : lowered);
}

// Inner elements first, so what is written under one is an expression by the time it is read
function lowerElements(
  scope: NodePath,
  run: IKeptRun,
  build: (parts: IParts) => Expression,
): void {
  const specs = new Set<string>();
  scope.traverse({
    JSXOpeningElement({ node: { name } }) {
      if (t.isJSXIdentifier(name) && run.tagOf(name).kind === TAG_KIND.native)
        specs.add(name.name);
    },
  });
  // A fragment is its children as a list, which both drawings take
  scope.traverse({
    JSXFragment: {
      exit(path) {
        const written = t.react
          .buildChildren(path.node)
          .filter(each => t.isExpression(each));
        swapElement(path, t.arrayExpression(written));
      },
    },
    JSXElement: {
      exit(path) {
        const written = t.react
          .buildChildren(path.node)
          .filter(each => t.isExpression(each));
        // `<Fragment>` or `<React.Fragment>` draws nothing of its own
        const { name } = path.node.openingElement;
        const tag = t.isJSXMemberExpression(name) ? name.property : name;
        const owner = t.isJSXMemberExpression(name) ? name.object : name;
        const bound = t.isJSXIdentifier(owner)
          ? run.react.get(owner.name)
          : undefined;
        const isFragment =
          owner === name
            ? bound === FRAGMENT
            : bound === NAMESPACE && t.isJSXIdentifier(tag, { name: FRAGMENT });
        const lowered = isFragment
          ? t.arrayExpression(written)
          : build({ ...elementOf(path.node, run), written });
        swapElement(path, lowered);
      },
    },
  });
  // The spec module registers the view as it loads, so its import stays once no tag names it
  run.program.scope.crawl();
  for (const local of specs) {
    if (!run.program.scope.getBinding(local)?.referenced)
      keepBareImport(run.program, local);
  }
}

// An element of a kept `render` is data its component draws
function elementData({ type, props, written }: IParts): Expression {
  const inside = written.length === 1 ? written[0] : t.arrayExpression(written);
  return t.objectExpression([
    t.objectProperty(t.identifier('type'), type),
    t.objectProperty(t.identifier(PROPS), props),
    ...(written.length === 0
      ? []
      : [t.objectProperty(t.identifier('children'), inside)]),
  ]);
}

function drawnCall(parts: IParts): Expression {
  const method = t.memberExpression(t.thisExpression(), t.identifier('drawn'));
  return t.callExpression(method, [elementData(parts)]);
}

// A helper has no `this`, so it marks its data with the function the class method is
function dataCall(parts: IParts): Expression {
  return t.callExpression(t.identifier(PORT_RUNTIME.drawData), [
    elementData(parts),
  ]);
}

// A host tag takes its children as they are, a component as its default slot
function hCall({ type, props, written }: IParts): Expression {
  for (const property of props.properties) {
    if (
      !t.isObjectProperty(property) ||
      !t.isIdentifier(property.key, { name: KEY_PROP })
    )
      continue;
    if (
      t.isMemberExpression(property.value) ||
      t.isOptionalMemberExpression(property.value)
    ) {
      property.value = t.logicalExpression(
        '??',
        property.value,
        t.unaryExpression('void', t.numericLiteral(0)),
      );
    }
  }
  const list = t.arrayExpression(written);
  const filled = t.arrowFunctionExpression([], list);
  const slot = t.objectExpression([
    t.objectProperty(t.identifier('default'), filled),
  ]);
  const inside = t.isStringLiteral(type) ? list : slot;
  const args = written.length === 0 ? [type, props] : [type, props, inside];
  return t.callExpression(t.identifier(VUE_API.h), args);
}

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

// A drawn class gives up its name to the component made of it, and every type of it follows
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
      const { typeName, typeParameters } = path.node;
      if (t.isIdentifier(typeName, { name }))
        path.node.typeName = t.identifier(element);
      // `ComponentProps<typeof Own>` is what the constructor takes, `Own` being no React class now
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
    },
    TSTypeQuery({ node }) {
      if (t.isIdentifier(node.exprName, { name }))
        node.exprName = t.identifier(element);
    },
  });
  // `Path | null` of an imported kept class is the type of the class, not of its component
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
  return { name, element };
}

// `parent?: Component` names an instance of a class, which is a `PortedComponent` in a port
export function retypeInstances(
  statement: NodePath<Statement>,
  run: IKeptRun,
): void {
  if (!KEPT_CLASS_TARGETS.has(run.target)) return;
  statement.traverse({
    TSTypeReference({ node, parentPath }) {
      // A props type only: a component's own signature is left to its target
      const isTyped =
        parentPath.isTSTypeAnnotation() || parentPath.isTSAsExpression();
      if (!isTyped && !parentPath.isTSUnionType()) return;
      const { typeName } = node;
      const isQualified = t.isTSQualifiedName(typeName);
      const from = isQualified ? typeName.left : typeName;
      const named = isQualified ? typeName.right : typeName;
      if (!t.isIdentifier(from) || !t.isIdentifier(named)) return;
      if (!COMPONENT_BASES.has(named.name)) return;
      if (
        importOf(run.program.node.body, from.name)?.source.value !==
        REACT_MODULE
      )
        return;
      node.typeName = t.identifier(PORT_RUNTIME.portedComponent);
      run.runtime.add(PORT_RUNTIME.portedComponent);
    },
  });
}

// The component of a class: a constant made at run time, or a class a target writes out
function componentOf(names: IKeptNames, run: IKeptRun) {
  const { name, element } = names;
  if (run.portKept === undefined) {
    run.runtime.add(PORT_RUNTIME.keptElement);
    const made = t.callExpression(t.identifier(PORT_RUNTIME.keptElement), [
      t.identifier(element),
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

// The class extends what the port has in place of `React.Component`, or the element of its base,
// whose component then hands its inputs on
function rebase(
  node: ClassDeclaration,
  drawnBase: string | null,
  run: IKeptRun,
) {
  if (extendsReactComponent(node.superClass, run.react)) {
    node.superClass = t.identifier(PORT_RUNTIME.portedComponent);
    run.runtime.add(PORT_RUNTIME.portedComponent);
  }
  if (drawnBase === null || !t.isIdentifier(node.superClass)) return undefined;
  const component = node.superClass.name;
  const element = useElement(component, drawnBase, run);
  node.superClass = t.identifier(element);
  return { component, element };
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
  const render = declaration
    .get('body')
    .get('body')
    .find(
      member =>
        member.isClassMethod() &&
        t.isIdentifier(member.node.key, { name: RENDER }),
    );
  const propsType = node.superTypeParameters?.params.find(each =>
    t.isTSType(each),
  );
  const base = rebase(node, found.drawnBase, run);
  if (render?.isClassMethod()) {
    // `React.ReactNode` is not what a kept `render` hands back
    render.node.returnType = null;
    lowerElements(render, run, drawnCall);
  }
  const declared = t.isTSTypeParameterDeclaration(node.typeParameters)
    ? node.typeParameters.params
    : [];
  const names = {
    ...renameDrawn(node, run, found.isDrawn),
    propsType,
    base,
    open: declared.map(each => each.name),
  };
  return found.isDrawn ? () => declareKept(statement, run, names) : undefined;
}
