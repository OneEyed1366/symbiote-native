// A React ref is a plain box nothing tracks: `useRef<T>(x)` -> `{ current: x }`
import { parseExpression } from '@babel/parser';
import type { NodePath } from '@babel/traverse';
import type {
  BlockStatement,
  CallExpression,
  Expression,
  Identifier,
  LVal,
  Node,
  ObjectExpression,
  TSPropertySignature,
  VariableDeclarator,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { KEEP_LOCAL_TYPE_QUERY, KEEP_TYPE_ARGUMENT } from '../codegen.ts';
import { refuse } from '../ledger.ts';
import { namesTypeParameter } from '../open-types.ts';
import { REACT_API, isFunctionValue } from '../react-shapes.ts';
import { hookNameOf } from './hook-rules.ts';
import type { IHookRules } from './hook-rules.ts';
import type { IMember } from './taken-apart.ts';

export type IRefSource = {
  declarator: NodePath<VariableDeclarator>;
  name: string;
  id: LVal;
  init: Expression;
  // null: nothing reactive, its reads stay as they are
  holder: 'local' | 'read' | null;
  setter: string | null;
  isReassigned?: boolean;
  // `const [a, b] = useX()` or `const { a } = useX()`: each name is read off the hook's result
  members?: IMember[];
};

const VUE_COMPUTED = 'computed' as const;
const SOLID_MEMO = 'createMemo' as const;

// Kept apart so `initialStartOf` stays readable
function isDerivedInit(init: CallExpression, rules: IHookRules): boolean {
  const hook = hookNameOf(init, rules);
  const callee = t.isIdentifier(init.callee) ? init.callee.name : '';
  return (
    hook === REACT_API.useMemo ||
    hook === REACT_API.useState ||
    callee === VUE_COMPUTED ||
    callee === SOLID_MEMO
  );
}

function initialStartOf(
  declarator: NodePath<VariableDeclarator>,
  initial: Expression | undefined,
  rules: IHookRules,
): Expression | undefined {
  if (isFunctionValue(initial)) return t.callExpression(initial, []);
  if (!t.isIdentifier(initial)) return initial;
  const binding = declarator.scope.getBinding(initial.name)?.path;
  if (
    t.isIdentifier(binding?.node) &&
    t.isTSTypeAnnotation(binding.node.typeAnnotation) &&
    t.isTSFunctionType(binding.node.typeAnnotation.typeAnnotation)
  )
    return t.callExpression(initial, []);
  const owner = binding?.isVariableDeclarator()
    ? binding
    : binding?.findParent(path => path.isVariableDeclarator());
  const init = owner?.isVariableDeclarator() ? owner.node.init : undefined;
  if (!t.isCallExpression(init)) return initial;
  return isDerivedInit(init, rules)
    ? rules.reactivity.local(t.cloneNode(initial))
    : initial;
}

export function stateSource(
  declarator: NodePath<VariableDeclarator>,
  call: CallExpression,
  rules: IHookRules,
): IRefSource {
  const { id } = declarator.node;
  if (!t.isArrayPattern(id))
    return refuse('useState not destructured into [value, setter]');
  const [value, setter] = id.elements;
  if (!t.isIdentifier(value))
    return refuse('useState value that is not a plain name');
  const [initial] = call.arguments;
  if (initial !== undefined && !t.isExpression(initial))
    return refuse('useState spread argument');
  const start = initialStartOf(declarator, initial, rules);
  const setterName = t.isIdentifier(setter) ? setter.name : null;
  const isOpenType = namesTypeParameter(declarator, call.typeParameters);
  const parts = {
    pattern: id,
    value: value.name,
    setter: setterName,
    start: start ? [start] : [],
    isOpenType,
  };
  const state = rules.reactivity.state(parts, call);
  state.init.extra = { ...state.init.extra, [KEEP_TYPE_ARGUMENT]: true };
  return { declarator, name: value.name, ...state, holder: 'local' };
}

const CURRENT = 'current';

function extraRefMembers(
  declarator: NodePath<VariableDeclarator>,
  name: string,
): TSPropertySignature[] {
  const binding = declarator.scope.getBinding(name);
  if (!binding) return [];
  const names = new Set<string>();
  for (const ref of binding.referencePaths) {
    const parent = ref.parentPath;
    if (
      !parent?.isMemberExpression({ object: ref.node, computed: false }) ||
      !t.isIdentifier(parent.node.property) ||
      parent.node.property.name === CURRENT
    ) {
      continue;
    }
    const write = parent.parentPath;
    if (
      write?.isAssignmentExpression({ left: parent.node }) ||
      write?.isUpdateExpression({ argument: parent.node })
    ) {
      const comments = write.getStatementParent()?.node.leadingComments ?? [];
      if (comments.some(comment => /@ts-expect-error\b/.test(comment.value)))
        continue;
      names.add(parent.node.property.name);
    }
  }
  return [...names].map(prop => {
    const member = t.tsPropertySignature(
      t.identifier(prop),
      t.tsTypeAnnotation(t.tsUnknownKeyword()),
    );
    member.optional = true;
    return member;
  });
}

export function refBox(
  declarator: NodePath<VariableDeclarator>,
  id: Identifier,
  call: CallExpression,
): Expression {
  const [initial] = call.arguments;
  const current = t.isExpression(initial) ? initial : t.identifier('undefined');
  const [typeArgument] = call.typeParameters?.params ?? [];
  if (typeArgument !== undefined) {
    let valueType = typeArgument;
    if (t.isNullLiteral(current))
      valueType = t.tsUnionType([typeArgument, t.tsNullKeyword()]);
    if (t.isIdentifier(current, { name: 'undefined' }))
      valueType = t.tsUnionType([typeArgument, t.tsUndefinedKeyword()]);
    const member = t.tsPropertySignature(
      t.identifier(CURRENT),
      t.tsTypeAnnotation(valueType),
    );
    const extras = extraRefMembers(declarator, id.name);
    id.typeAnnotation = t.tsTypeAnnotation(
      t.tsTypeLiteral([member, ...extras]),
    );
  } else if (t.isObjectExpression(current) && current.properties.length === 0) {
    // Untyped `useRef({})` is a bag fields are written onto later; `{}` itself allows no field
    const bag = t.tsTypeReference(
      t.identifier('Record'),
      t.tsTypeParameterInstantiation([t.tsStringKeyword(), t.tsAnyKeyword()]),
    );
    const member = t.tsPropertySignature(
      t.identifier(CURRENT),
      t.tsTypeAnnotation(bag),
    );
    id.typeAnnotation = t.tsTypeAnnotation(t.tsTypeLiteral([member]));
  }
  return t.objectExpression([t.objectProperty(t.identifier(CURRENT), current)]);
}

function adaptObjectRefProperty(
  body: NodePath<BlockStatement>,
  obj: ObjectExpression,
): void {
  for (const prop of obj.properties) {
    if (
      !t.isObjectProperty(prop) ||
      prop.computed ||
      !t.isIdentifier(prop.key, { name: 'ref' })
    )
      continue;
    if (!t.isIdentifier(prop.value)) continue;
    const refName = prop.value.name;
    const decl = body.scope.getBinding(refName)?.path.node;
    const isRefBox =
      t.isVariableDeclarator(decl) &&
      t.isObjectExpression(decl.init) &&
      decl.init.properties.some(
        each =>
          t.isObjectProperty(each) &&
          !each.computed &&
          t.isIdentifier(each.key, { name: CURRENT }),
      );
    if (!isRefBox) continue;
    const callback = parseExpression(
      `(node: unknown) => { ${refName}.current = (node && typeof node === 'object' && '$el' in node ? node.$el : node) as typeof ${refName}.current; }`,
      { plugins: ['typescript'] },
    );
    t.traverseFast(callback, node => {
      if (t.isTSTypeQuery(node)) {
        node.extra = { ...node.extra, [KEEP_LOCAL_TYPE_QUERY]: true };
      }
    });
    prop.value = callback;
  }
}

function computedObjectBodies(
  body: NodePath<BlockStatement>,
  name: string,
): ObjectExpression[] {
  const binding = body.scope.getBinding(name);
  if (!binding?.path.isVariableDeclarator()) return [];
  const init = binding.path.node.init;
  if (
    !t.isCallExpression(init) ||
    !t.isIdentifier(init.callee, { name: VUE_COMPUTED })
  )
    return [];
  const [getter] = init.arguments;
  if (!t.isArrowFunctionExpression(getter)) return [];
  if (t.isObjectExpression(getter.body)) return [getter.body];
  if (!t.isBlockStatement(getter.body)) return [];
  return getter.body.body.flatMap(stmt =>
    t.isReturnStatement(stmt) && t.isObjectExpression(stmt.argument)
      ? [stmt.argument]
      : [],
  );
}

export function adaptSpreadRefInVueH(
  body: NodePath<BlockStatement>,
  hName: string,
): void {
  body.traverse({
    CallExpression(path) {
      if (!t.isIdentifier(path.node.callee, { name: hName })) return;
      const propsArg = path.node.arguments[1];
      if (!t.isObjectExpression(propsArg)) return;
      for (const prop of propsArg.properties) {
        if (!t.isSpreadElement(prop)) continue;
        const { argument } = prop;
        if (!t.isMemberExpression(argument, { computed: false })) continue;
        if (!t.isIdentifier(argument.property, { name: 'value' })) continue;
        if (!t.isIdentifier(argument.object)) continue;
        for (const obj of computedObjectBodies(body, argument.object.name))
          adaptObjectRefProperty(body, obj);
      }
    },
  });
}
