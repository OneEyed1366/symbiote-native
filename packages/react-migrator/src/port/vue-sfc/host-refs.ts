// A ref a component keeps for itself and hands to a native element its template draws
import { parse } from '@babel/parser';
import type { NodePath } from '@babel/traverse';
import type {
  BlockStatement,
  CallExpression,
  Expression,
  Function as IFunction,
  JSXAttribute,
  JSXElement,
  Node,
  ReturnStatement,
  Statement,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { printCode } from '../codegen.ts';
import { REACT_API, unwrapCasts } from '../react-shapes.ts';
import { hostNodeType } from '../react-types.ts';
import { PORT_RUNTIME, hookNameOf } from './hooks.ts';
import type { IHookRules, IPortRuntime } from './hooks.ts';
import { VUE_API } from './runtime-names.ts';
import { TAG_KIND, isHostTag, isRefAttribute } from './template.ts';
import { isWrapperTag } from '../host-wrapper-tag.ts';
import type { ITemplateHost } from './template.ts';

type ITagOf = ITemplateHost['tagOf'];
const VUE_ADAPTER = '@symbiote-native/vue';

// The top-level `const name = useRef(...)` declarations, read before the hooks are rewritten
function refDeclarations(body: NodePath<BlockStatement>, rules: IHookRules) {
  const found: { name: string; call: CallExpression }[] = [];
  for (const statement of body.node.body) {
    if (!t.isVariableDeclaration(statement)) continue;
    for (const { id, init } of statement.declarations) {
      if (!init || !t.isIdentifier(id)) continue;
      const call = unwrapCasts(init);
      if (
        t.isCallExpression(call) &&
        hookNameOf(call, rules) === REACT_API.useRef
      )
        found.push({ name: id.name, call });
    }
  }
  return found;
}

// A ref a child with a handle fills is Vue's own template ref, read by the box the code knows
export function lowerChildRefs(
  body: NodePath<BlockStatement>,
  rules: IHookRules,
  tagOf: ITagOf,
) {
  const declarations = new Map(
    refDeclarations(body, rules).map(each => [each.name, each.call]),
  );
  body.traverse({
    JSXAttribute(path) {
      const { value } = path.node;
      const box = t.isJSXExpressionContainer(value) ? value.expression : null;
      const element = path.parentPath.parentPath?.node;
      if (
        !isRefAttribute(path.node) ||
        !t.isIdentifier(box) ||
        !t.isJSXElement(element)
      )
        return;
      const tag = tagOf(element.openingElement.name);
      const call = declarations.get(box.name);
      const declarator = path.scope.getBinding(box.name)?.path;
      if (tag.kind !== TAG_KIND.component || !tag.hasHandle) return;
      if (call === undefined || !declarator?.isVariableDeclarator()) return;
      const key = `${box.name}Child`;
      path.node.value = t.stringLiteral(key);
      // A second element of one box finds it made
      if (declarator.node.init !== call) return;
      const template = t.identifier(`${box.name}Template`);
      rules.vueApis.add(VUE_API.useTemplateRef);
      call.callee = t.identifier(VUE_API.useTemplateRef);
      call.arguments = [t.stringLiteral(key)];
      const read = t.memberExpression(template, t.identifier('value'));
      const returned = t.blockStatement([t.returnStatement(read)]);
      const getter = t.objectMethod(
        'get',
        t.identifier('current'),
        [],
        returned,
      );
      declarator.node.init = t.objectExpression([getter]);
      const made = t.variableDeclarator(t.cloneNode(template), call);
      declarator.parentPath.insertBefore(
        t.variableDeclaration('const', [made]),
      );
    },
  });
}

// The parameter is retyped as the engine node. One declared without `null` is given nodes only
function retypeNodeParameter(
  callback: IFunction,
  adapter: string,
): { isNodeOnly: boolean } {
  const [first] = callback.params;
  const annotation = t.isIdentifier(first) ? first.typeAnnotation : null;
  const declared = t.isTSTypeAnnotation(annotation)
    ? annotation.typeAnnotation
    : null;
  if (!t.isIdentifier(first) || declared === null) {
    return { isNodeOnly: false };
  }
  if (t.isTSUnknownKeyword(declared) || t.isTSAnyKeyword(declared)) {
    return { isNodeOnly: false };
  }
  const isNullable =
    t.isTSUnionType(declared) &&
    declared.types.some(each => t.isTSNullKeyword(each));
  const node = hostNodeType(adapter);
  const given = isNullable ? t.tsUnionType([node, t.tsNullKeyword()]) : node;
  first.typeAnnotation = t.tsTypeAnnotation(given);
  return { isNodeOnly: !isNullable };
}

function vueCallbackBox(
  name: string,
  box: string,
  isNodeOnly: boolean,
  rules: IHookRules,
): Statement[] {
  rules.runtime.add(PORT_RUNTIME.committedRef);
  const args: Expression[] = [t.identifier(name)];
  if (!isNodeOnly) {
    args.push(
      t.arrowFunctionExpression(
        [],
        t.callExpression(t.identifier(name), [t.nullLiteral()]),
      ),
    );
  }
  const initBox = t.callExpression(
    t.identifier(PORT_RUNTIME.committedRef),
    args,
  );
  return [
    t.variableDeclaration('const', [
      t.variableDeclarator(t.identifier(box), initBox),
    ]),
  ];
}

// Kept apart so `boxOf` stays readable: builds the setter box for non-Vue adapters
function setterCallbackBox(
  name: string,
  box: string,
  callback: IFunction,
  options: { hostAdapter: string; isHost: boolean; isNodeOnly: boolean },
): Statement[] {
  const { hostAdapter, isHost, isNodeOnly } = options;
  let given = `import('${hostAdapter}').IHostInstance | null`;
  const [first] = callback.params;
  if (
    !isHost &&
    t.isIdentifier(first) &&
    t.isTSTypeAnnotation(first.typeAnnotation)
  ) {
    const declaredType = first.typeAnnotation.typeAnnotation;
    const printed = printCode(declaredType);
    const isNullable =
      t.isTSUnionType(declaredType) &&
      declaredType.types.some(each => t.isTSNullKeyword(each));
    given = isNullable ? printed : `${printed} | null`;
  }
  const code = [
    `let ${box}Node: ${given} = null;`,
    `const ${box} = {`,
    `  set current(node: ${given}) {`,
    `    if (node === ${box}Node) return;`,
    `    ${box}Node = node;`,
    isNodeOnly ? `    if (node !== null) ${name}(node);` : `    ${name}(node);`,
    '  },',
    '};',
  ].join('\n');
  return parse(code, { sourceType: 'module', plugins: ['typescript'] }).program
    .body;
}

// A box for the function a `ref={name}` calls, null where the name holds anything else. Its
// `current` calls it once for each node, as React does for a stable one: Vue calls on every redraw
function boxOf({
  name,
  box,
  declared,
  rules,
  isHost = true,
}: {
  name: string;
  box: string;
  declared: Node | undefined;
  rules: IHookRules;
  isHost?: boolean;
}): Statement[] | null {
  const init = t.isVariableDeclarator(declared) ? declared.init : null;
  const isKept =
    t.isCallExpression(init) &&
    hookNameOf(init, rules) === REACT_API.useCallback;
  let callback: Node | undefined = isKept
    ? init.arguments[0]
    : (init ?? undefined);
  if (t.isFunctionDeclaration(declared)) callback = declared;
  if (!t.isFunction(callback)) return null;
  const { hostAdapter } = rules.reactivity;
  const { isNodeOnly } = isHost
    ? retypeNodeParameter(callback, hostAdapter)
    : { isNodeOnly: false };
  if (hostAdapter === VUE_ADAPTER)
    return vueCallbackBox(name, box, isNodeOnly, rules);
  return setterCallbackBox(name, box, callback, {
    hostAdapter,
    isHost,
    isNodeOnly,
  });
}

// A callback ref is given a box first, so one rule carries both kinds to a native view
function boxCallbackRefs(
  body: NodePath<BlockStatement>,
  rules: IHookRules,
  skipsRef?: (path: NodePath<JSXAttribute>, name: string) => boolean,
  tagOf?: ITagOf,
): string[] {
  const boxes = new Map<string, string>();
  const declarations: Statement[] = [];
  body.traverse({
    JSXAttribute(path) {
      const { value } = path.node;
      const given = t.isJSXExpressionContainer(value) ? value.expression : null;
      if (!isRefAttribute(path.node) || !t.isIdentifier(given)) return;
      if (skipsRef?.(path, given.name)) return;
      const isHost =
        tagOf === undefined ||
        (path.parentPath.isJSXOpeningElement() &&
          isHostTag(tagOf(path.parentPath.node.name)));
      const box =
        boxes.get(given.name) ?? path.scope.generateUid(`${given.name}Box`);
      if (!boxes.has(given.name)) {
        const declared = path.scope.getBinding(given.name)?.path.node;
        const made = boxOf({ name: given.name, box, declared, rules, isHost });
        if (made === null) return;
        declarations.push(...made);
      }
      boxes.set(given.name, box);
      path.node.value = t.jsxExpressionContainer(t.identifier(box));
    },
  });
  if (declarations.length > 0)
    body.get('body').at(-1)?.insertBefore(declarations);
  return [...boxes.values()];
}

export function declaredRefNames(
  body: NodePath<BlockStatement>,
  rules: IHookRules,
): Set<string> {
  return new Set(refDeclarations(body, rules).map(({ name }) => name));
}

export function localRefNames(
  body: NodePath<BlockStatement>,
  rules: IHookRules,
  skipsRef?: (path: NodePath<JSXAttribute>, name: string) => boolean,
  tagOf?: ITagOf,
): Set<string> {
  const callbacks = boxCallbackRefs(body, rules, skipsRef, tagOf);
  const names = declaredRefNames(body, rules);
  // Both Vue printers bind `node` as the parameter of the generated ref callback
  if (rules.reactivity.hostAdapter === VUE_ADAPTER && names.delete('node')) {
    const name = body.scope.generateUid('nodeRef');
    body.scope.rename('node', name);
    names.add(name);
  }
  return new Set([...names, ...callbacks]);
}

// The box and tag of a local `ref={box}` attribute, null for any other attribute
function localRefTarget(
  path: NodePath<JSXAttribute>,
  localRefs: ReadonlySet<string>,
  tagOf: ITagOf,
) {
  const { value } = path.node;
  const box = t.isJSXExpressionContainer(value) ? value.expression : null;
  const element = path.parentPath.parentPath?.node;
  if (
    !isRefAttribute(path.node) ||
    !t.isIdentifier(box) ||
    !localRefs.has(box.name)
  )
    return null;
  if (!t.isJSXElement(element)) return null;
  return { box, tag: tagOf(element.openingElement.name) };
}

// The box a `ref={box}` hands to a host tag, null for any other ref attribute
function hostRefBox(
  path: NodePath<JSXAttribute>,
  localRefs: ReadonlySet<string>,
  tagOf: ITagOf,
) {
  const found = localRefTarget(path, localRefs, tagOf);
  return found !== null && isHostTag(found.tag) ? found.box : null;
}

// A walk meets an element again once a Provider around it is replaced
const carried = new WeakSet<JSXAttribute>();

export function nativeRefCleanup(box: Expression, value: Expression) {
  const current = t.memberExpression(t.cloneNode(box), t.identifier('current'));
  const clear = t.assignmentExpression('=', current, t.nullLiteral());
  const ownsNode = t.binaryExpression(
    '===',
    t.cloneNode(current),
    t.cloneNode(value),
  );
  const release = t.ifStatement(ownsNode, t.expressionStatement(clear));
  return t.blockStatement([release]);
}

// Animated wrappers need Vue's component-ref path; dynamically selected native wrappers do not
function isNativeWrapper(
  path: NodePath<JSXAttribute>,
  tag: Parameters<typeof isWrapperTag>[1],
): boolean {
  if (!isWrapperTag(path.scope, tag) || tag.name === undefined) return false;
  const declaration = path.scope.getBinding(tag.name)?.path.node;
  const init = t.isVariableDeclarator(declaration) ? declaration.init : null;
  return !(
    t.isCallExpression(init) &&
    t.isMemberExpression(init.callee) &&
    t.isIdentifier(init.callee.property, { name: 'createAnimatedComponent' })
  );
}

// `ref={box}` on a host tag (or a Solid child with a handle) becomes a function ref storing it
export function carryLocalRef(
  path: NodePath<JSXAttribute>,
  localRefs: ReadonlySet<string>,
  tagOf: ITagOf,
  // Vue hands a loose node, narrowed by a copied guard; elsewhere the parameter names its type
  target: { guard: Set<IPortRuntime> } | { adapter: string },
): boolean {
  if (carried.has(path.node)) return true;
  const found = localRefTarget(path, localRefs, tagOf);
  if (found === null) return false;
  const isHost =
    isHostTag(found.tag) ||
    ('guard' in target || target.adapter === VUE_ADAPTER
      ? isNativeWrapper(path, found.tag)
      : isWrapperTag(path.scope, found.tag));
  const isHandleChild =
    'adapter' in target &&
    found.tag.kind === TAG_KIND.component &&
    found.tag.hasHandle === true;
  if (!isHost && !isHandleChild) return false;
  carried.add(path.node);
  // Two identifiers: a type on the parameter would print at the other use too
  const param = t.identifier('node');
  let value: Expression = t.identifier('node');
  if ('guard' in target) {
    param.typeAnnotation = t.tsTypeAnnotation(t.tsUnknownKeyword());
    target.guard.add(PORT_RUNTIME.hostInstance);
    const guarded = t.callExpression(t.identifier(PORT_RUNTIME.hostInstance), [
      value,
    ]);
    value = t.logicalExpression('??', guarded, t.nullLiteral());
  } else if (isHost) {
    param.typeAnnotation = t.tsTypeAnnotation(hostNodeType(target.adapter));
  } else {
    const current = t.tsQualifiedName(
      t.cloneNode(found.box),
      t.identifier('current'),
    );
    param.typeAnnotation = t.tsTypeAnnotation(t.tsTypeQuery(current));
  }
  const store = t.assignmentExpression(
    '=',
    t.memberExpression(found.box, t.identifier('current')),
    value,
  );
  const body: Statement[] = [t.expressionStatement(store)];
  if ('adapter' in target && found.tag.kind === TAG_KIND.native)
    body.push(
      t.returnStatement(
        t.arrowFunctionExpression([], nativeRefCleanup(found.box, value)),
      ),
    );
  const callback = t.arrowFunctionExpression([param], t.blockStatement(body));
  path.node.value = t.jsxExpressionContainer(callback);
  return true;
}

// A props bag cannot hold a ref the port writes its own way, so what `isTaken` claims leaves it
export function takeAttributes(
  element: JSXElement,
  isTaken: (attribute: JSXAttribute) => boolean,
) {
  const taken: JSXAttribute[] = [];
  const attributes = element.openingElement.attributes.filter(each => {
    if (!t.isJSXAttribute(each) || !isTaken(each)) return true;
    taken.push(each);
    return false;
  });
  const openingElement = { ...element.openingElement, attributes };
  return { rest: { ...element, openingElement }, taken };
}

// A box a host tag fills holds the engine node, whatever React type its `useRef` declared
export function typeHostRefs(
  body: NodePath<BlockStatement>,
  returned: NodePath<ReturnStatement>,
  context: { tagOf: ITagOf; rules: IHookRules },
): void {
  const declarations = refDeclarations(body, context.rules);
  const localRefs = new Set(declarations.map(({ name }) => name));
  const hosts = new Set<string>();
  returned.parentPath.traverse({
    JSXAttribute(path) {
      const box = hostRefBox(path, localRefs, context.tagOf);
      if (box !== null) hosts.add(box.name);
    },
  });
  const hostType = hostNodeType(context.rules.reactivity.hostAdapter);
  for (const { name, call } of declarations) {
    if (hosts.has(name))
      call.typeParameters = t.tsTypeParameterInstantiation([hostType]);
  }
}
