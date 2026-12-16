// Keep prop parsing and type printing together so both use the same bindings
import type { NodePath } from '@babel/traverse';
import type {
  BlockStatement,
  Function as IFunction,
  ObjectPattern,
  ObjectProperty,
  Program,
  TSType,
  TSTypeAnnotation,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { printCode, stripStatementTypes } from '../codegen.ts';
import type { ITypeCarrier } from '../codegen.ts';
import { refuse } from '../ledger.ts';
import { typeCarrier } from './sfc-imports.ts';
import { CHILDREN_PROP } from './whole-props.ts';

export type IProps = {
  kept: ObjectPattern['properties'];
  names: string[];
  childrenName: string | null;
  restName: string | null;
  refName: string | null;
};

// The type the source gave its props, what says the file can name it, and where it is declared
export type IPropsTyping = {
  declared: TSTypeAnnotation | null;
  carry: ITypeCarrier | undefined;
  program: NodePath<Program>;
  requiredRestProps?: ReadonlySet<string>;
};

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

// `forwardRef<Instance, Props>(({ a }, ref) => ...)` types its props through the wrapper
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
  return propsType === undefined ? null : t.tsTypeAnnotation(propsType);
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

// The script half: the props line and the body, both under the types the port can carry
export function printSfcSetup(
  input: { fn: NodePath<IFunction>; program: NodePath<Program> },
  dialect: {
    isTyped: boolean;
    propsLine: (
      props: IProps,
      slotName: string | null,
      typing: IPropsTyping,
    ) => string;
  },
  body: NodePath<BlockStatement>,
  line: {
    props: IProps;
    slotName: string | null;
    requiredRestProps?: ReadonlySet<string>;
  },
) {
  const typeNames = new Set<string>();
  // A generic component's own type parameters would be left undeclared, so it keeps no types
  const isCarrying = dialect.isTyped && !input.fn.node.typeParameters;
  const carry = isCarrying ? typeCarrier(input.program, typeNames) : undefined;
  const statements = body.node.body.map(each =>
    printCode(stripStatementTypes(each, carry)),
  );
  const typing = {
    declared: propsTypeOf(input.fn),
    carry,
    program: input.program,
    requiredRestProps: line.requiredRestProps,
  };
  const declared = dialect.propsLine(line.props, line.slotName, typing);
  return { setup: `${declared}${statements.join('\n')}\n`, typeNames };
}
