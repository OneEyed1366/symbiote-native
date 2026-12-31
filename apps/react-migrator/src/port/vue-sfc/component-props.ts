// Keep prop parsing and type printing together so both use the same bindings
import type { NodePath } from '@babel/traverse';
import type {
  BlockStatement,
  Expression,
  Function as IFunction,
  ObjectPattern,
  ObjectProperty,
  Program,
  Statement,
  TSType,
  TSTypeAnnotation,
  TSTypeParameter,
  TSTypeReference,
} from '@babel/types';
import { babelTypes as t, someNode } from '../../source-graph.ts';
import type { ISfcSource } from './sfc-source.ts';
import type { IProps, IPropsTyping } from './indexed-props.ts';
export type { IProps, IPropsTyping } from './indexed-props.ts';
import {
  printCode,
  printModule,
  shorthandProperty,
  stripStatementTypes,
} from '../codegen.ts';
import type { ITypeCarrier } from '../codegen.ts';
import { refuse } from '../ledger.ts';
import { REACT_API } from '../react-shapes.ts';
import { blockBody } from './block-body.ts';
import { typeCarrier } from './sfc-imports.ts';
import { CHILDREN_PROP } from './whole-props.ts';

export { CHILDREN_PROP } from './whole-props.ts';
export const REF_PROP = 'ref';

export function propKey(property: ObjectProperty): string {
  if (t.isIdentifier(property.key)) return property.key.name;
  return t.isStringLiteral(property.key)
    ? property.key.value
    : refuse('computed prop key');
}

export function boundName(property: ObjectProperty): string {
  const { value } = property;
  if (t.isIdentifier(value)) return value.name;
  if (t.isAssignmentPattern(value) && t.isIdentifier(value.left))
    return value.left.name;
  return refuse(`prop ${propKey(property)} destructured further`);
}

const NESTED_WRAPPER_KEY = 'value';

function constMemo(
  id: ReturnType<typeof t.identifier>,
  body: BlockStatement | Expression,
): Statement {
  const memo = t.callExpression(t.identifier(REACT_API.useMemo), [
    t.arrowFunctionExpression([], body),
  ]);
  return t.variableDeclaration('const', [t.variableDeclarator(id, memo)]);
}

// Wrap in `{ value: ... }` so outer defaults (e.g. `= {}`) keep TS contextual typing
function unwrapDeclaration(
  raw: ReturnType<typeof t.identifier>,
  nested: ObjectProperty['value'],
): Statement {
  return t.variableDeclaration('const', [
    t.variableDeclarator(
      t.objectPattern([
        t.objectProperty(t.identifier(NESTED_WRAPPER_KEY), nested),
      ]),
      t.objectExpression([
        t.objectProperty(t.identifier(NESTED_WRAPPER_KEY), t.cloneNode(raw)),
      ]),
    ),
  ]);
}

function nestedBindingStatements(
  fn: NodePath<IFunction>,
  key: string,
  raw: ReturnType<typeof t.identifier>,
  nested: ObjectProperty['value'],
): Statement[] {
  const names = Object.keys(t.getBindingIdentifiers(nested));
  if (names.length === 0) return [];
  const unwrap = unwrapDeclaration(raw, nested);
  if (names.length === 1) {
    const [only] = names;
    return [
      constMemo(
        t.identifier(only),
        t.blockStatement([unwrap, t.returnStatement(t.identifier(only))]),
      ),
    ];
  }
  const parts = fn.scope.generateUidIdentifier(`${key}Parts`);
  const extract = constMemo(
    parts,
    t.blockStatement([
      unwrap,
      t.returnStatement(
        t.objectExpression(names.map(name => shorthandProperty(name))),
      ),
    ]),
  );
  const leaves = names.map(name =>
    constMemo(
      t.identifier(name),
      t.memberExpression(t.cloneNode(parts), t.identifier(name)),
    ),
  );
  return [extract, ...leaves];
}

function lowerNestedProperty(
  fn: NodePath<IFunction>,
  property: ObjectPattern['properties'][number],
): Statement[] | null {
  if (!t.isObjectProperty(property) || property.computed) return null;
  if (!t.isIdentifier(property.key) && !t.isStringLiteral(property.key))
    return null;
  const { value } = property;
  if (
    t.isIdentifier(value) ||
    (t.isAssignmentPattern(value) && t.isIdentifier(value.left))
  )
    return null;
  const key = propKey(property);
  if (key === CHILDREN_PROP || key === REF_PROP) return null;
  const raw = fn.scope.generateUidIdentifier(key);
  property.value = raw;
  property.shorthand = false;
  return nestedBindingStatements(fn, key, raw, value);
}

// Lower nested prop patterns (`offset: { closed = 0 } = {}`) into a plain prop + reactive memos
export function flattenNestedProps(
  fn: NodePath<IFunction>,
  react: Map<string, string>,
): void {
  const [first] = fn.node.params;
  if (!t.isObjectPattern(first)) return;
  const statements: Statement[] = [];
  let changed = false;
  for (const property of first.properties) {
    const lowered = lowerNestedProperty(fn, property);
    if (lowered === null) continue;
    changed = true;
    statements.push(...lowered);
  }
  if (!changed) return;
  if (statements.length > 0) {
    react.set(REACT_API.useMemo, REACT_API.useMemo);
    const body = blockBody(fn);
    body.unshiftContainer('body', statements);
  }
  fn.scope.crawl();
}

// `children` becomes the default slot and `ref` is dropped, so neither is a Vue prop
function readPropsEntry(
  property: ObjectPattern['properties'][number],
  props: IProps,
): void {
  if (t.isRestElement(property)) {
    props.restName = t.isIdentifier(property.argument)
      ? property.argument.name
      : null;
    return;
  }
  const key = propKey(property);
  if (key === CHILDREN_PROP) {
    props.childrenName = boundName(property);
    return;
  }
  if (key === REF_PROP) {
    props.refName = boundName(property);
    return;
  }
  props.names.push(key);
  props.kept.push(t.cloneNode(property, true));
}

function isRefObjectProp(body: IFunction['body'], refName: string): boolean {
  const readsCurrent = someNode(
    body,
    node =>
      t.isMemberExpression(node) &&
      !node.computed &&
      t.isIdentifier(node.property, { name: 'current' }) &&
      t.isIdentifier(node.object, { name: refName }),
  );
  if (!readsCurrent) return false;
  return !someNode(
    body,
    node =>
      t.isUnaryExpression(node, { operator: 'typeof' }) &&
      t.isIdentifier(node.argument, { name: refName }),
  );
}

export function readProps(fn: IFunction): IProps {
  const [first, second] = fn.params;
  const props: IProps = {
    kept: [],
    names: [],
    childrenName: null,
    restName: null,
    refName: t.isIdentifier(second) ? second.name : null,
  };
  if (first === undefined) return props;
  if (!t.isObjectPattern(first))
    return refuse('props taken whole, not destructured');
  for (const property of first.properties) readPropsEntry(property, props);
  const { refName } = props;
  // A `.current` read without a `typeof` guard marks a RefObject prop, not a forwarded ref
  if (!t.isIdentifier(second) && refName !== null && isRefObjectProp(fn.body, refName)) {
    const refProperty = first.properties.find(
      property =>
        t.isObjectProperty(property) && propKey(property) === REF_PROP,
    );
    if (refProperty && t.isObjectProperty(refProperty)) {
      props.names.push(REF_PROP);
      props.kept.push(t.cloneNode(refProperty, true));
      props.refName = null;
    }
  }
  return props;
}

export function stripPatternTypes(
  pattern: ObjectPattern,
  carry?: ITypeCarrier,
): ObjectPattern {
  const declaration = t.variableDeclaration('const', [
    t.variableDeclarator(pattern, t.nullLiteral()),
  ]);
  const stripped = stripStatementTypes(declaration, carry);
  const [declarator] = t.isVariableDeclaration(stripped)
    ? stripped.declarations
    : [];
  return t.isObjectPattern(declarator?.id) ? declarator.id : pattern;
}

// The type is run through the stripper, which keeps it only where the script can name it
export function carriedType({ declared, carry }: IPropsTyping): TSType | null {
  const probe = t.objectPattern([]);
  probe.typeAnnotation = declared;
  const annotation = stripPatternTypes(probe, carry).typeAnnotation;
  return t.isTSTypeAnnotation(annotation) ? annotation.typeAnnotation : null;
}

const FC_TYPE_NAMES = ['FC', 'FunctionComponent', 'VFC'] as const;
type IFcTypeName = (typeof FC_TYPE_NAMES)[number];

const isFcName = (name: string): name is IFcTypeName =>
  FC_TYPE_NAMES.some(candidate => candidate === name);

export function fcReferenceIn(annotation: TSType): TSTypeReference | null {
  if (t.isTSParenthesizedType(annotation)) {
    return fcReferenceIn(annotation.typeAnnotation);
  }
  if (t.isTSIntersectionType(annotation)) {
    const found = annotation.types
      .map(fcReferenceIn)
      .filter((each): each is TSTypeReference => each !== null);
    return found.length === 1 ? found[0] : null;
  }
  if (
    t.isTSTypeReference(annotation) &&
    ((t.isIdentifier(annotation.typeName) &&
      isFcName(annotation.typeName.name)) ||
      (t.isTSQualifiedName(annotation.typeName) &&
        isFcName(annotation.typeName.right.name)))
  ) {
    return annotation;
  }
  return null;
}

export function fcDeclaratorRef(
  fn: NodePath<IFunction>,
): TSTypeReference | null {
  const parent = fn.parentPath.node;
  if (!t.isVariableDeclarator(parent) || parent.init !== fn.node) return null;
  if (
    !t.isIdentifier(parent.id) ||
    !t.isTSTypeAnnotation(parent.id.typeAnnotation)
  ) {
    return null;
  }
  return fcReferenceIn(parent.id.typeAnnotation.typeAnnotation);
}

// Also reads `forwardRef<Instance, Props>` and `const C: React.FC<Props>` annotations
export function propsTypeOf(fn: NodePath<IFunction>): TSTypeAnnotation | null {
  const [first] = fn.node.params;
  if (
    (t.isObjectPattern(first) || t.isIdentifier(first)) &&
    t.isTSTypeAnnotation(first.typeAnnotation)
  ) {
    return first.typeAnnotation;
  }
  const wrapper = fn.parentPath.node;
  const propsType = t.isCallExpression(wrapper)
    ? wrapper.typeParameters?.params[1]
    : undefined;
  if (propsType !== undefined) return t.tsTypeAnnotation(propsType);
  const fcPropsType = fcDeclaratorRef(fn)?.typeParameters?.params[0];
  return fcPropsType === undefined
    ? null
    : t.tsTypeAnnotation(t.cloneNode(fcPropsType, true));
}

// A slot is no prop, so the component's own props type does not declare it
export function dropChildrenMember(fn: NodePath<IFunction>): void {
  const [props] = fn.node.params;
  if (!t.isObjectPattern(props) || !t.isTSTypeAnnotation(props.typeAnnotation))
    return;
  const declared = props.typeAnnotation.typeAnnotation;
  if (!t.isTSTypeLiteral(declared)) return;
  declared.members = declared.members.filter(
    each =>
      !t.isTSPropertySignature(each) ||
      !t.isIdentifier(each.key, { name: CHILDREN_PROP }),
  );
}
