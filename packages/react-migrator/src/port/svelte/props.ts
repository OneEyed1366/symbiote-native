import type { NodePath } from '@babel/traverse';
import type {
  BlockStatement,
  Expression,
  JSXElement,
  TSType,
  TSTypeAnnotation,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import {
  attrsType,
  forwardedFields,
  importedType,
  KEEP_LOCAL_TYPE_QUERY,
  KEEP_TYPE_ARGUMENT,
  optionalPropType,
  printCode,
} from '../codegen.ts';
import { reactBindings, reactTypeName } from '../react-shapes.ts';
import {
  carriedType,
  stripPatternTypes,
  type IProps,
  type IPropsTyping,
} from '../vue-sfc/component.ts';
import { attributeValue, type ITemplateHost } from '../vue-sfc/template.ts';
import { CHILDREN_PROP } from '../vue-sfc/whole-props.ts';
import { svelteReactivity } from './reactivity.ts';
import { untypedPropsType } from './untyped-props.ts';

const PROPS_RUNE = '$props';
export { CHILDREN_PROP } from '../vue-sfc/whole-props.ts';

// A template attribute has no statement for an upstream TypeScript directive to annotate
export function carryAttributeDirectives(
  element: JSXElement,
  tag: string,
  host: ITemplateHost,
): void {
  let inSetupScope = false;
  host.body.traverse({
    JSXElement(path) {
      if (path.node === element) inSetupScope = path.scope === host.body.scope;
    },
  });
  if (!inSetupScope) return;
  for (const attribute of element.openingElement.attributes) {
    if (!t.isJSXAttribute(attribute) || !t.isJSXIdentifier(attribute.name))
      continue;
    const directives = attribute.leadingComments?.filter(comment =>
      /@ts-(?:ignore|expect-error)\b/.test(comment.value),
    );
    if (!directives?.length) continue;
    const value = attributeValue(attribute);
    if (!value) continue;
    const property = attribute.name.name;
    const returned = t.returnStatement(value);
    const getter = t.arrowFunctionExpression([], t.blockStatement([returned]));
    getter.leadingComments = directives;
    const query = t.tsTypeQuery(t.identifier(tag));
    query.extra = { [KEEP_LOCAL_TYPE_QUERY]: true };
    const props = importedType('svelte', 'ComponentProps', query);
    const derived = t.callExpression(
      t.memberExpression(t.identifier('$derived'), t.identifier('by')),
      [getter],
    );
    derived.typeParameters = t.tsTypeParameterInstantiation([
      t.tsIndexedAccessType(props, t.tsLiteralType(t.stringLiteral(property))),
    ]);
    derived.extra = { [KEEP_TYPE_ARGUMENT]: true };
    const name = host.hoist(host.body.scope.generateUid(property), derived);
    attribute.value = t.jsxExpressionContainer(t.identifier(name));
  }
}

export function propGetterOf(
  entry: IProps['kept'][number],
): ReturnType<typeof t.objectMethod> | null {
  if (!t.isObjectProperty(entry)) return null;
  if (!t.isIdentifier(entry.key) && !t.isStringLiteral(entry.key)) return null;
  const binding = t.isAssignmentPattern(entry.value)
    ? entry.value.left
    : entry.value;
  if (!t.isIdentifier(binding)) return null;
  return t.objectMethod(
    'get',
    entry.key,
    [],
    t.blockStatement([t.returnStatement(t.identifier(binding.name))]),
  );
}

export type IPropsNeeds = {
  hasClonedRefreshControl?: boolean;
  refreshAllowsSnippet?: boolean;
  refreshRuntime?: Set<import('../vue-sfc/runtime-names.ts').IPortRuntime>;
  hasRef?: boolean;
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

function nullableDefaultNames(
  pattern: ReturnType<typeof t.objectPattern>,
): Set<string> {
  const nullable = new Set<string>();
  for (const prop of pattern.properties) {
    if (!t.isObjectProperty(prop) || !t.isIdentifier(prop.key)) continue;
    if (
      t.isAssignmentPattern(prop.value) &&
      t.isNullLiteral(prop.value.right)
    ) {
      nullable.add(prop.key.name);
    }
  }
  return nullable;
}

function widenNullDefaults(
  type: TSType,
  pattern: ReturnType<typeof t.objectPattern>,
): void {
  if (!t.isTSTypeLiteral(type)) return;
  const nullable = nullableDefaultNames(pattern);
  if (nullable.size === 0) return;
  for (const member of type.members) {
    if (!t.isTSPropertySignature(member) || !t.isIdentifier(member.key))
      continue;
    if (!nullable.has(member.key.name) || !member.typeAnnotation) continue;
    const existing = member.typeAnnotation.typeAnnotation;
    const allowsNull =
      t.isTSNullKeyword(existing) ||
      (t.isTSUnionType(existing) && existing.types.some(t.isTSNullKeyword));
    if (!allowsNull) {
      member.typeAnnotation.typeAnnotation = t.tsUnionType([
        existing,
        t.tsNullKeyword(),
      ]);
    }
  }
}

// A slot the source never took by name may be in no type of its own, kept outside `propsLine`
function withImplicitSlot(
  declared: TSType,
  props: IProps,
  slotName: string | null,
): TSType {
  if (slotName === null || props.childrenName !== null) return declared;
  const snippet = t.tsImportType(
    t.stringLiteral('svelte'),
    t.identifier('Snippet'),
  );
  return t.tsIntersectionType([
    declared,
    optionalPropType(CHILDREN_PROP, snippet),
  ]);
}

function withRefreshElement(declared: TSType, needs: IPropsNeeds): TSType {
  needs.refreshRuntime?.add('drawData');
  const drawn = t.tsTypeReference(
    t.identifier('ReturnType'),
    t.tsTypeParameterInstantiation([t.tsTypeQuery(t.identifier('drawData'))]),
  );
  const withoutRefresh = t.tsTypeReference(
    t.identifier('Omit'),
    t.tsTypeParameterInstantiation([
      declared,
      t.tsLiteralType(t.stringLiteral('refreshControl')),
    ]),
  );
  const types: TSType[] = [drawn, t.tsNullKeyword()];
  if (needs.refreshAllowsSnippet)
    types.push(
      t.tsImportType(t.stringLiteral('svelte'), t.identifier('Snippet')),
    );
  return t.tsIntersectionType([
    withoutRefresh,
    optionalPropType('refreshControl', t.tsUnionType(types)),
  ]);
}

// Keep the destructuring pattern apart from the type and default resolution
function propsPattern(props: IProps, childrenName: string | null) {
  const pattern = stripPatternTypes(t.objectPattern(props.kept));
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
  return pattern;
}

function propsAnnotationType(
  declared: TSType,
  props: IProps,
  slotName: string | null,
  needs: IPropsNeeds,
): TSType {
  const slotType = withImplicitSlot(declared, props, slotName);
  const own = needs.hasClonedRefreshControl
    ? withRefreshElement(slotType, needs)
    : slotType;
  if ((!needs.hasRef && props.refName === null) || props.restName === null)
    return own;
  return t.tsTypeReference(
    t.identifier('Omit'),
    t.tsTypeParameterInstantiation([
      own,
      t.tsLiteralType(t.stringLiteral('ref')),
    ]),
  );
}

export function propsLine(
  props: IProps,
  slotName: string | null,
  typing: IPropsTyping,
  needs: IPropsNeeds,
): string {
  const { headlessProps: headlessName } = needs;
  const childrenName = slotName ?? props.childrenName;
  const pattern = propsPattern(props, childrenName);
  const call = t.callExpression(t.identifier(PROPS_RUNE), []);
  // Projected native prop aliases are inserted after the module scope was built
  typing.program.scope.crawl();
  const declared = carriedType({
    ...typing,
    declared: typing.declared ?? needs.declaredComponentProps,
  });
  const isEmpty = pattern.properties.length === 0;
  if (isEmpty && headlessName !== null) {
    const target = t.identifier(headlessName);
    target.typeAnnotation = t.tsTypeAnnotation(declared ?? attrsType());
    const decl = t.variableDeclaration('let', [
      t.variableDeclarator(target, call),
    ]);
    return `${printCode(decl)}\n`;
  }
  if (isEmpty && declared === null) return '';
  if (declared) {
    widenNullDefaults(declared, pattern);
    const own = propsAnnotationType(declared, props, slotName, needs);
    pattern.typeAnnotation = t.tsTypeAnnotation(
      forwardedProps(own, props.names, needs, typing),
    );
  } else {
    const inferred = untypedPropsType(pattern);
    if (inferred) pattern.typeAnnotation = t.tsTypeAnnotation(inferred);
  }
  const defaults = declared ? separateImportedDefaults(pattern, typing) : '';
  const line = t.variableDeclaration('let', [
    t.variableDeclarator(pattern, call),
  ]);
  return `${printCode(line)}\n${defaults}`;
}
