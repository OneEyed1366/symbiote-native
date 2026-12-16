import type { NodePath } from '@babel/traverse';
import type {
  BlockStatement,
  Expression,
  JSXElement,
  TSType,
  TSTypeAnnotation,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { forwardedFields, optionalPropType, printCode } from '../codegen.ts';
import { reactBindings, reactTypeName } from '../react-shapes.ts';
import {
  carriedType,
  stripPatternTypes,
  type IProps,
  type IPropsTyping,
} from '../vue-sfc/component.ts';
import type { ITemplateHost } from '../vue-sfc/template.ts';
import { CHILDREN_PROP } from '../vue-sfc/whole-props.ts';
import { svelteReactivity } from './reactivity.ts';

const PROPS_RUNE = '$props';
export { CHILDREN_PROP } from '../vue-sfc/whole-props.ts';

export type IPropsNeeds = {
  declaredComponentProps: TSTypeAnnotation | null;
  headlessProps: string | null;
  forwardedTo: { name: string; overrides: string[] }[];
};

function moduleFallback(
  value: Expression,
  typing: IPropsTyping,
  locals: Set<string>,
): boolean {
  if (!t.isIdentifier(value) || locals.has(value.name)) return false;
  const binding = typing.program.scope.getBinding(value.name);
  return binding?.kind === 'module';
}

// The input keeps its public type even when the local fallback has a different type
function separateImportedDefaults(
  pattern: ReturnType<typeof t.objectPattern>,
  typing: IPropsTyping,
): string {
  const locals = new Set(Object.keys(t.getBindingIdentifiers(pattern)));
  const defaults = pattern.properties.flatMap(property => {
    if (!t.isObjectProperty(property) || !t.isAssignmentPattern(property.value))
      return [];
    return [{ property, value: property.value }];
  });
  const canSeparate = defaults.every(({ value }) => {
    if (!t.isIdentifier(value.left)) return false;
    return (
      t.isLiteral(value.right) || moduleFallback(value.right, typing, locals)
    );
  });
  if (!canSeparate) return '';
  const derived = svelteReactivity();
  const statements: string[] = [];
  for (const { property, value } of defaults) {
    if (!t.isIdentifier(value.left)) continue;
    if (!moduleFallback(value.right, typing, locals)) continue;
    const incoming = typing.program.scope.generateUidIdentifier(
      value.left.name,
    );
    property.value = incoming;
    property.shorthand = false;
    const missing = t.binaryExpression(
      '===',
      incoming,
      t.unaryExpression('void', t.numericLiteral(0)),
    );
    const read = t.conditionalExpression(missing, value.right, incoming);
    const init = derived.derive(t.arrowFunctionExpression([], read));
    statements.push(
      printCode(
        t.variableDeclaration('let', [t.variableDeclarator(value.left, init)]),
      ),
    );
  }
  return statements.length === 0 ? '' : `${statements.join('\n')}\n`;
}

export function collectForwardedProps(
  element: JSXElement,
  name: string,
  host: ITemplateHost,
  needs: IPropsNeeds,
): void {
  const { body, restName } = host;
  if (
    !restName ||
    !body.scope.getBinding(name)?.path.isImportDefaultSpecifier()
  )
    return;
  const overrides: string[] = [];
  const { attributes } = element.openingElement;
  for (let index = attributes.length - 1; index >= 0; index--) {
    const field = attributes[index];
    if (
      t.isJSXSpreadAttribute(field) &&
      t.isIdentifier(field.argument, { name: restName })
    ) {
      needs.forwardedTo.push({ name, overrides });
      return;
    }
    if (t.isJSXAttribute(field) && t.isJSXIdentifier(field.name))
      overrides.push(field.name.name);
  }
}

// Тип `...rest` зависит от получателей, т.к. их обработчики могут принимать `null`
function forwardedProps(
  own: TSType,
  names: string[],
  { forwardedTo }: IPropsNeeds,
  { program }: IPropsTyping,
): TSType {
  if (!program.node.extra?.fromFlow || !forwardedTo.length) return own;
  const constraints = forwardedTo.map(({ name, overrides }) =>
    forwardedFields(own, 'svelte', name, [
      ...names,
      CHILDREN_PROP,
      ...overrides,
    ]),
  );
  return t.tsIntersectionType([own, ...constraints]);
}

export function declaredComponentProps(
  body: NodePath<BlockStatement>,
): TSTypeAnnotation | null {
  const variable = body.parentPath.parentPath;
  if (!variable?.isVariableDeclarator()) return null;
  const { id } = variable.node;
  if (!t.isIdentifier(id) || !t.isTSTypeAnnotation(id.typeAnnotation))
    return null;
  const type = id.typeAnnotation.typeAnnotation;
  if (!t.isTSTypeReference(type)) return null;
  const program = body.scope.getProgramParent().path;
  if (!program.isProgram()) return null;
  const react = reactBindings(program, true);
  const name = t.isIdentifier(type.typeName)
    ? react.get(type.typeName.name)
    : reactTypeName(type, react);
  if (name !== 'FC' && name !== 'FunctionComponent') return null;
  const [props] = type.typeParameters?.params ?? [];
  return props ? t.tsTypeAnnotation(props) : null;
}

export function propsLine(
  props: IProps,
  slotName: string | null,
  typing: IPropsTyping,
  needs: IPropsNeeds,
): string {
  const { headlessProps: headlessName } = needs;
  const pattern = stripPatternTypes(t.objectPattern(props.kept));
  const childrenName = slotName ?? props.childrenName;
  if (childrenName !== null) {
    const child = t.objectProperty(
      t.identifier(CHILDREN_PROP),
      t.identifier(childrenName),
    );
    child.shorthand = childrenName === CHILDREN_PROP;
    pattern.properties.push(child);
  }
  if (props.restName !== null)
    pattern.properties.push(t.restElement(t.identifier(props.restName)));
  const call = t.callExpression(t.identifier(PROPS_RUNE), []);
  const declared = carriedType({
    ...typing,
    declared: typing.declared ?? needs.declaredComponentProps,
  });
  const isEmpty = pattern.properties.length === 0;
  if (isEmpty && headlessName !== null) {
    const target = t.identifier(headlessName);
    const open = t.tsTypeReference(
      t.identifier('Record'),
      t.tsTypeParameterInstantiation([
        t.tsStringKeyword(),
        t.tsUnknownKeyword(),
      ]),
    );
    target.typeAnnotation = t.tsTypeAnnotation(declared ?? open);
    return `${printCode(t.variableDeclaration('let', [t.variableDeclarator(target, call)]))}\n`;
  }
  if (isEmpty && declared === null) return '';
  if (declared) {
    let own = declared;
    // A slot the source never took by name may be in no type of its own
    if (slotName !== null && props.childrenName === null) {
      const snippet = t.tsImportType(
        t.stringLiteral('svelte'),
        t.identifier('Snippet'),
      );
      own = t.tsIntersectionType([
        declared,
        optionalPropType(CHILDREN_PROP, snippet),
      ]);
    }
    pattern.typeAnnotation = t.tsTypeAnnotation(
      forwardedProps(own, props.names, needs, typing),
    );
  }
  const defaults = declared ? separateImportedDefaults(pattern, typing) : '';
  const line = t.variableDeclaration('let', [
    t.variableDeclarator(pattern, call),
  ]);
  return `${printCode(line)}\n${defaults}`;
}
