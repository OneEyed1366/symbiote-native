import type { NodePath } from '@babel/traverse';
import type {
  Function as IFunction,
  Identifier,
  JSXElement,
  Node,
  Program,
  Statement,
} from '@babel/types';
import { babelTypes as t, importedNameOf } from '../../source-graph.ts';
import { dataCall, elementOf } from '../kept-elements.ts';
import { optionalPropType } from '../codegen.ts';
import { solidRefreshPropType } from './refresh-prop-type.ts';
import { PORT_RUNTIME } from '../vue-sfc/runtime-names.ts';
import { REACT_NATIVE_MODULE } from '../vue-sfc/sfc-imports.ts';
import { attributeValue } from '../vue-sfc/template-attributes.ts';
import type { ITsxComponentInput } from '../vue-tsx/component.ts';

const REFRESH_CONTROL_NAME = 'refreshControl';
const VIEW_PROP = 'view';
const SCROLL_PROPS_NAME = 'ScrollViewProps';
const SCROLL_TYPE_NAME = 'IScrollViewProps';
const LIST_PROPS_NAME = 'FlatListProps';
const SOLID_LIST_PROPS_NAME = 'IFlatListProps';
const SOLID_ADAPTER_MODULE = '@symbiote-native/solid';
const SOLID_REF_MODULE = 'solid-js';
const SOLID_REF_TYPE = 'Ref';
const COMPONENT_TYPE = 'Component';

function toNativeView(
  node: JSXElement,
  runtime: ITsxComponentInput['rules']['runtime'],
): void {
  const name = t.jsxIdentifier(PORT_RUNTIME.nativeView);
  node.openingElement.name = name;
  node.openingElement.attributes.unshift(
    t.jsxAttribute(
      t.jsxIdentifier(VIEW_PROP),
      t.jsxExpressionContainer(t.stringLiteral('scroll-view')),
    ),
  );
  const { openingElement } = node;
  if (openingElement.selfClosing) {
    openingElement.selfClosing = false;
    node.closingElement = t.jsxClosingElement(t.cloneNode(name));
  } else if (node.closingElement) {
    node.closingElement.name = t.cloneNode(name);
  }
  runtime.add(PORT_RUNTIME.nativeView);
}

function lowerScrollHostAttribute(
  path: NodePath<JSXElement>,
  runtime: ITsxComponentInput['rules']['runtime'],
): void {
  const opening = path.get('openingElement');
  if (!opening.get('name').referencesImport(REACT_NATIVE_MODULE, 'ScrollView'))
    return;
  const index = opening.node.attributes.findIndex(
    attr =>
      t.isJSXAttribute(attr) &&
      t.isJSXIdentifier(attr.name, { name: REFRESH_CONTROL_NAME }),
  );
  if (index < 0) return;
  const attr = opening.node.attributes[index];
  opening.node.attributes.splice(index, 1);
  toNativeView(path.node, runtime);
  const value = t.isJSXAttribute(attr) ? attributeValue(attr) : null;
  if (value !== null) {
    opening.node.attributes.push(
      t.jsxAttribute(
        t.jsxIdentifier(REFRESH_CONTROL_NAME),
        t.jsxExpressionContainer(value),
      ),
    );
  }
}

function deferRefreshElements(
  value: NodePath<Node | null | undefined>,
  input: ITsxComponentInput,
): void {
  if (!value.isJSXExpressionContainer()) return;
  value.traverse({
    JSXElement: {
      exit(element) {
        const written = t.react
          .buildChildren(element.node)
          .filter(t.isExpression);
        element.replaceWith(
          dataCall({ ...elementOf(element.node, input), written }),
        );
        input.rules.runtime.add(PORT_RUNTIME.drawData);
      },
    },
  });
}

export function lowerSolidRefreshControl(
  fn: NodePath<IFunction>,
  input: ITsxComponentInput,
): void {
  fn.traverse({
    JSXAttribute(path) {
      if (t.isJSXIdentifier(path.node.name, { name: REFRESH_CONTROL_NAME })) {
        deferRefreshElements(path.get('value'), input);
      }
    },
    JSXElement(path) {
      lowerScrollHostAttribute(path, input.rules.runtime);
    },
  });
}

function refreshScrollAlias(local: string, base: Identifier, isList: boolean) {
  const itemArgs = isList
    ? t.tsTypeParameterInstantiation([t.tsTypeReference(t.identifier('ItemT'))])
    : null;
  const baseRef = t.tsTypeReference(t.cloneNode(base), itemArgs);
  const omit = t.tsTypeReference(
    t.identifier('Omit'),
    t.tsTypeParameterInstantiation([
      baseRef,
      t.tsLiteralType(t.stringLiteral(REFRESH_CONTROL_NAME)),
    ]),
  );
  const fields = optionalPropType(REFRESH_CONTROL_NAME, solidRefreshPropType());
  const body = t.tsIntersectionType([omit, fields]);
  const typeParams = isList
    ? t.tsTypeParameterDeclaration([
        t.tsTypeParameter(null, t.tsAnyKeyword(), 'ItemT'),
      ])
    : null;
  return t.tsTypeAliasDeclaration(t.identifier(local), typeParams, body);
}

function refreshAliasesFor(
  statement: NodePath<import('@babel/types').Statement>,
  program: NodePath<Program>,
): Statement[] {
  if (!statement.isImportDeclaration()) return [];
  if (
    statement.node.source.value !== REACT_NATIVE_MODULE &&
    statement.node.source.value !== SOLID_ADAPTER_MODULE
  )
    return [];
  const aliases: Statement[] = [];
  for (const specifier of statement.node.specifiers) {
    if (!t.isImportSpecifier(specifier)) continue;
    const imported = importedNameOf(specifier);
    const isList =
      imported === LIST_PROPS_NAME || imported === SOLID_LIST_PROPS_NAME;
    const isScroll =
      imported === SCROLL_PROPS_NAME || imported === SCROLL_TYPE_NAME;
    if (!isScroll && !isList) continue;
    const base = program.scope.generateUidIdentifier(SCROLL_PROPS_NAME);
    const local = specifier.local.name;
    specifier.local = base;
    aliases.push(refreshScrollAlias(local, base, isList));
  }
  return aliases;
}

// Host wrappers take a deferred descriptor (or an already drawn element) on `refreshControl`
export function widenSolidScrollViewProps(program: NodePath<Program>): void {
  let needed = false;
  const note = (
    path: NodePath<{ name?: unknown; key?: unknown }>,
    name: unknown,
  ) => {
    if (name === REFRESH_CONTROL_NAME) needed = true;
    if (needed) path.stop();
  };
  program.traverse({
    JSXOpeningElement(path) {
      needed = true;
      path.stop();
    },
    JSXAttribute: path =>
      note(path, t.isJSXIdentifier(path.node.name) ? path.node.name.name : ''),
    ObjectProperty: path =>
      note(path, t.isIdentifier(path.node.key) ? path.node.key.name : ''),
  });
  if (needed) {
    const aliases = program
      .get('body')
      .flatMap(statement => refreshAliasesFor(statement, program));
    if (aliases.length > 0) program.unshiftContainer('body', aliases);
  }
  retargetComponentRefType(program);
}

function isSolidRefImport(node: import('@babel/types').TSImportType): boolean {
  return (
    node.argument.value === SOLID_REF_MODULE &&
    t.isIdentifier(node.qualifier, { name: SOLID_REF_TYPE })
  );
}

// A host wrapper's `ref` reaches a native instance, not a solid-js function Component
function retargetComponentRefType(program: NodePath<Program>): void {
  program.traverse({
    TSImportType(path) {
      const { node } = path;
      const { typeParameters } = node;
      if (!isSolidRefImport(node) || !typeParameters) return;
      const [arg] = typeParameters.params;
      if (typeParameters.params.length !== 1 || !t.isTSUnionType(arg)) return;
      const hasComponent = arg.types.some(
        member =>
          t.isTSTypeReference(member) &&
          t.isIdentifier(member.typeName, { name: COMPONENT_TYPE }),
      );
      if (!hasComponent) return;
      path.replaceWith(t.tsUnknownKeyword());
    },
  });
}
