// The body of a component with its JSX turned into what the template and the providers read
import type { NodePath } from '@babel/traverse';
import type {
  CallExpression,
  Expression,
  Function as IFunction,
  Identifier,
  TSType,
} from '@babel/types';
import { babelTypes as t, someNode } from '../../source-graph.ts';
import { importedType } from '../codegen.ts';
import { toArrayProps } from '../children-calls.ts';
import { refuse } from '../ledger.ts';
import { snapshotReads } from '../pair-reactivity.ts';
import type { componentShape } from '../vue-sfc/component.ts';
import { PORT_RUNTIME, rewriteComponentHooks } from '../vue-sfc/hooks.ts';
import type { IHookRules, IPortRuntime } from '../vue-sfc/hooks.ts';
import type { IHandle } from '../vue-sfc/imperative-handle.ts';
import { projectRestQueries, readsOf } from '../vue-sfc/whole-props.ts';
import { readsNonChildKey } from './detector.ts';
import type { ITsxComponentInput } from '../vue-tsx/component.ts';
import {
  DYNAMIC_COMPONENT_TYPE,
  ROOT_KEY,
  recordSpreadRequired,
  rootValues,
  usesValues,
} from './content.ts';
import type { IRoot } from './content.ts';
import { resolveTargetRequired } from './forwarded-inputs.ts';
import type { IPropMember } from './prop-names.ts';
import { propSignals, settleBodyReads } from './prop-signals.ts';
import { registryLines } from './registry.ts';
import { requiredCheckIgnoresChildren } from './required-child-check.ts';

// The base class of a component: one with no view takes none of a view's inputs
export const baseOf = (root: IRoot | null): IPortRuntime =>
  root ? PORT_RUNTIME.portedElement : PORT_RUNTIME.portedHeadless;

type ISetupParts = {
  input: ITsxComponentInput;
  shape: ReturnType<typeof componentShape>;
  root: IRoot | null;
  handle: IHandle | null;
  propsType: TSType;
  inputs: IPropMember[];
};

// What `setup` returns for the class, under this name: the methods a parent calls
export const HANDLE_SCOPE = 'handle';

// `Children.toArray<ReactElement<P>>(...)` becomes a read of the registry typed by `P`; false for
// any other call
function lowerChildrenCall(
  call: NodePath<CallExpression>,
  registry: string,
  rules: IHookRules,
): boolean {
  const params = toArrayProps(call, rules.react);
  if (params === null) return false;
  const elements = t.callExpression(t.identifier(PORT_RUNTIME.childElements), [
    t.callExpression(t.identifier(registry), []),
  ]);
  elements.typeParameters =
    params.length === 0 ? null : t.tsTypeParameterInstantiation(params);
  call.replaceWith(elements);
  return true;
}

function patternIgnoresChildren(
  pattern: import('@babel/types').ObjectPattern,
): boolean {
  return pattern.properties.every(
    property =>
      t.isObjectProperty(property) &&
      !property.computed &&
      !t.isIdentifier(property.key, { name: 'children' }) &&
      !t.isStringLiteral(property.key, { value: 'children' }),
  );
}
// `check(props)` gets a copy that includes `children` even when it only reads other keys
function ignoresChildren(object: NodePath): boolean {
  const call = object.parentPath;
  if (!call?.isCallExpression() || call.node.arguments[0] !== object.node)
    return false;
  const { callee } = call.node;
  if (!t.isIdentifier(callee)) return false;
  const target = call.scope.getBinding(callee.name);
  if (!target?.constant || !target.path.isFunctionDeclaration()) return false;
  const [param] = target.path.node.params;
  if (t.isObjectPattern(param)) {
    const readsArguments = someNode(
      target.path.node,
      node =>
        t.isIdentifier(node, { name: 'arguments' }) ||
        t.isIdentifier(node, { name: 'eval' }),
    );
    if (readsArguments) return false;
    return patternIgnoresChildren(param);
  }
  if (!t.isIdentifier(param)) return false;
  const binding = target.path.scope.getBinding(param.name);
  if (!binding?.constant) return false;
  const direct = binding.referencePaths.filter(path => !readsNonChildKey(path));
  const reads = readsOf(direct);
  return (
    !reads.has('children') &&
    [...reads.values()].flat().length === direct.length
  );
}

// A memoized props copy may omit children when every consumer selects other named keys
function memoCopyIgnoresChildren(object: NodePath): boolean {
  const arrow = object.parentPath;
  if (!arrow?.isArrowFunctionExpression() || arrow.node.body !== object.node)
    return false;
  const call = arrow.parentPath;
  if (
    !call?.isCallExpression() ||
    !t.isIdentifier(call.node.callee, { name: 'useMemo' })
  )
    return false;
  const declaration = call.parentPath;
  if (
    !declaration?.isVariableDeclarator() ||
    !t.isIdentifier(declaration.node.id)
  )
    return false;
  const binding = declaration.scope.getBinding(declaration.node.id.name);
  if (!binding?.constant) return false;
  return binding.referencePaths.every(reference => {
    const parent = reference.parentPath;
    if (!parent?.isVariableDeclarator() || !t.isObjectPattern(parent.node.id))
      return false;
    const pattern = parent.node.id;
    return patternIgnoresChildren(pattern);
  });
}
function isIgnoredChildrenCopy(
  reference: NodePath,
  input: ITsxComponentInput,
): boolean {
  const parent = reference.parentPath;
  if (!parent?.isObjectProperty({ computed: false })) return false;
  const object = parent.parentPath;
  const isChild = t.isIdentifier(parent.node.key, { name: 'children' });
  return (
    isChild &&
    object.isObjectExpression() &&
    (ignoresChildren(object) ||
      memoCopyIgnoresChildren(object) ||
      requiredCheckIgnoresChildren(object, input))
  );
}

// Keep dependency handling apart so `lowerChildReference` handles one use per branch
function lowerChildDependency(
  reference: NodePath,
  registry: string | null,
  projected: string,
): boolean {
  if (registry !== null) {
    reference.replaceWith(t.identifier(registry));
    return false;
  }
  if (reference.node.loc == null) {
    reference.remove();
    return false;
  }
  reference.replaceWith(t.identifier(projected));
  return true;
}
// Keep boolean lowering apart so `lowerChildReference` handles one use per branch
function lowerBooleanChild(
  reference: NodePath,
  registry: string | null,
  projected: string,
): boolean | null {
  const parent = reference.parentPath;
  const isCondition =
    parent?.isIfStatement() || parent?.isConditionalExpression();
  const isBooleanTest = isCondition
    ? parent.node.test === reference.node
    : parent?.isLogicalExpression() ||
      parent?.isUnaryExpression({ operator: '!' });
  if (!isBooleanTest) return null;
  const value = t.callExpression(t.identifier(registry ?? projected), []);
  const present =
    registry === null
      ? t.binaryExpression('!=', value, t.nullLiteral())
      : t.binaryExpression(
          '>',
          t.memberExpression(value, t.identifier('length')),
          t.numericLiteral(0),
        );
  reference.replaceWith(present);
  return registry === null;
}
// A generated dependency can outlive the copy of `children` passed to a check
function lowerChildReference(
  reference: NodePath,
  registry: string | null,
  projected: string,
  input: ITsxComponentInput,
): boolean {
  if (isIgnoredChildrenCopy(reference, input)) {
    reference.parentPath?.remove();
    return false;
  }
  const parent = reference.parentPath;
  const isDependency =
    parent?.isArrayExpression() &&
    parent.parentPath?.isCallExpression() &&
    parent.key === 1;
  if (isDependency) return lowerChildDependency(reference, registry, projected);
  const booleanRead = lowerBooleanChild(reference, registry, projected);
  if (booleanRead !== null) return booleanRead;
  if (parent?.isCallExpression() && parent.node.callee !== reference.node) {
    reference.replaceWith(t.callExpression(t.identifier(projected), []));
    return true;
  }
  return refuse('children used outside the content of the view');
}

// Reads of `children` as data become reads of the registry or projected host signal
function lowerRegistryReads(options: {
  fn: NodePath<IFunction>;
  childrenName: string;
  rules: IHookRules;
  registry: string;
  projected: string;
  input: ITsxComponentInput;
}): { isRegistryRead: boolean; isProjectedRead: boolean } {
  const { fn, childrenName, rules, registry, projected, input } = options;
  const references = fn.scope.getBinding(childrenName)?.referencePaths ?? [];
  const remaining: NodePath[] = [];
  let isRead = false;
  let isProjectedRead = false;
  for (const reference of references) {
    const parent = reference.parentPath;
    if (
      parent?.isCallExpression() &&
      lowerChildrenCall(parent, registry, rules)
    ) {
      isRead = true;
    } else remaining.push(reference);
  }
  for (const reference of remaining) {
    if (
      lowerChildReference(reference, isRead ? registry : null, projected, input)
    ) {
      isProjectedRead = true;
    }
  }
  if (isRead)
    rules.runtime.add(PORT_RUNTIME.childElements).add(PORT_RUNTIME.portedChild);
  if (isProjectedRead)
    rules.runtime.add(PORT_RUNTIME.portedChild).add(PORT_RUNTIME.drawData);
  return { isRegistryRead: isRead, isProjectedRead };
}

// `setup` takes the inputs as one signal of partial props, and what the class queried of its
// children as a second one (plus projected host identity as a third when read directly)
function setupParams(options: {
  inputs: string;
  propsType: TSType;
  registry: string | null;
  projected: string | null;
  rules: IHookRules;
}): Identifier[] {
  const { inputs, propsType, registry, projected, rules } = options;
  const signalOf = (name: string, held: TSType): Identifier => {
    const param = t.identifier(name);
    param.typeAnnotation = t.tsTypeAnnotation(
      rules.reactivity.derivedType(held),
    );
    return param;
  };
  const own = signalOf(inputs, t.cloneNode(propsType));
  if (registry === null && projected === null) return [own];
  const child = t.tsTypeReference(t.identifier(PORT_RUNTIME.portedChild));
  const registeredParam = signalOf(
    registry ?? '_registered',
    t.tsTypeOperator(t.tsArrayType(child), 'readonly'),
  );
  if (projected === null) return [own, registeredParam];
  const nodeShape = t.tsTypeLiteral([
    t.tsPropertySignature(
      t.identifier('component'),
      t.tsTypeAnnotation(t.tsStringKeyword()),
    ),
  ]);
  const projectedParam = signalOf(
    projected,
    t.tsTypeOperator(t.tsArrayType(nodeShape), 'readonly'),
  );
  return [own, registeredParam, projectedParam];
}

function derivedScopeValue(
  name: string,
  value: Expression,
  isInputRef: boolean,
  rules: IHookRules,
) {
  if (isInputRef && name === `${ROOT_KEY}Ref`) {
    rules.runtime.add(PORT_RUNTIME.hostRefProp);
    return t.objectProperty(
      t.identifier(name),
      t.callExpression(t.identifier(PORT_RUNTIME.hostRefProp), [
        t.arrowFunctionExpression([], value),
      ]),
    );
  }
  const arrow = t.arrowFunctionExpression([], value);
  if (value.extra?.[DYNAMIC_COMPONENT_TYPE] === true) {
    arrow.returnType = t.tsTypeAnnotation(
      importedType('@angular/core', 'Type', t.tsUnknownKeyword()),
    );
  }
  return t.objectProperty(t.identifier(name), rules.reactivity.derive(arrow));
}

// Replace the view first so projected `children` drop out of the registry reads
function setupScope({ input, shape, root, handle, propsType }: ISetupParts) {
  const { props, returned } = shape;
  const { rules, fn } = input;
  const values = root ? rootValues(root, props.refName) : [];
  if (root && usesValues(root.content))
    rules.runtime.add(PORT_RUNTIME.shownValue);
  // Local refs must be populated by `ViewChild` before the first handle effect runs
  const rootRef = root?.view?.ref;
  const isInputRef = Boolean(
    rootRef && fn.scope.getBinding(rootRef)?.path.node === fn.node.params[0],
  );
  const scope = values.map(([name, value]) =>
    derivedScopeValue(name, value, isInputRef, rules),
  );
  const handed = handle
    ? [t.objectProperty(t.identifier(HANDLE_SCOPE), t.identifier(handle.name))]
    : [];
  returned.replaceWith(
    t.returnStatement(t.objectExpression([...scope, ...handed])),
  );
  fn.scope.crawl();
  if (props.restName !== null)
    projectRestQueries(fn, props.restName, propsType);
  const source = fn.scope.generateUid('inputs');
  const registry = fn.scope.generateUid('registered');
  const projected = fn.scope.generateUid('projected');
  const readState =
    props.childrenName === null
      ? { isRegistryRead: false, isProjectedRead: false }
      : lowerRegistryReads({
          fn,
          childrenName: props.childrenName,
          rules,
          registry,
          projected,
          input,
        });
  return { source, registry, projected, ...readState };
}

function prependReaderCheck(body: ISetupParts['shape']['body']): void {
  if (!body.node.extra?.requiresReader) return;
  const check = t.memberExpression(
    t.identifier(PORT_RUNTIME.portedChild),
    t.identifier('requireReader'),
  );
  body.unshiftContainer(
    'body',
    t.expressionStatement(t.callExpression(check, [])),
  );
}

// Kept apart so `prependProjectedValue` stays readable while building the `drawData` call
function drawProjectedElement(target: Expression): CallExpression {
  return t.callExpression(t.identifier(PORT_RUNTIME.drawData), [
    t.objectExpression([
      t.objectProperty(
        t.identifier('type'),
        t.memberExpression(target, t.identifier('component')),
      ),
      t.objectProperty(t.identifier('props'), t.objectExpression([])),
    ]),
  ]);
}

function prependProjectedValue(
  body: ISetupParts['shape']['body'],
  rawParam: string,
  valueName: string,
  rules: IHookRules,
): void {
  const nodes = body.scope.generateUidIdentifier('nodes');
  const item = body.scope.generateUidIdentifier('node');
  const mapped = t.callExpression(
    t.memberExpression(t.cloneNode(nodes), t.identifier('map')),
    [t.arrowFunctionExpression([item], drawProjectedElement(item))],
  );
  const first = t.memberExpression(
    t.cloneNode(nodes),
    t.numericLiteral(0),
    true,
  );
  const size = t.memberExpression(t.cloneNode(nodes), t.identifier('length'));
  const singleOrList = t.conditionalExpression(
    t.binaryExpression('===', t.cloneNode(size), t.numericLiteral(1)),
    drawProjectedElement(first),
    mapped,
  );
  const selected = t.conditionalExpression(
    t.binaryExpression('===', size, t.numericLiteral(0)),
    t.identifier('undefined'),
    singleOrList,
  );
  const readNodes = t.variableDeclaration('const', [
    t.variableDeclarator(nodes, t.callExpression(t.identifier(rawParam), [])),
  ]);
  const arrow = t.arrowFunctionExpression(
    [],
    t.blockStatement([readNodes, t.returnStatement(selected)]),
  );
  const binding = t.variableDeclarator(
    t.identifier(valueName),
    rules.reactivity.derive(arrow),
  );
  body.unshiftContainer('body', t.variableDeclaration('const', [binding]));
}

function recordForwardedRequired({
  input,
  root,
  inputs,
  shape,
}: ISetupParts): void {
  if (root === null) return;
  const ownerRequired = inputs
    .filter(({ isRequired }) => isRequired)
    .map(({ name }) => name);
  const destructured = new Set(
    shape.props.restName === null ? [] : shape.props.names,
  );
  recordSpreadRequired(root, ownerRequired, destructured, element =>
    resolveTargetRequired(element, input),
  );
}

export function moduleSetup(parts: ISetupParts) {
  const { input, shape, root, propsType, inputs } = parts;
  const { props, body } = shape;
  const { rules, fn } = input;
  recordForwardedRequired(parts);
  const { source, registry, projected, isRegistryRead, isProjectedRead } =
    setupScope(parts);
  const rawProjected = isProjectedRead
    ? fn.scope.generateUid('projectedNodes')
    : null;
  const signals = propSignals({
    fn,
    props,
    source,
    rules,
    inputs,
    base: baseOf(root),
  });
  const params = setupParams({
    inputs: source,
    propsType,
    registry: isRegistryRead ? registry : null,
    projected: rawProjected,
    rules,
  });
  fn.node.params = params;
  fn.scope.crawl();
  body.unshiftContainer('body', signals.statements);
  if (rawProjected !== null)
    prependProjectedValue(body, rawProjected, projected, rules);
  prependReaderCheck(body);
  const reads = [
    ...signals.names,
    ...rewriteComponentHooks(body, rules),
    ...(isRegistryRead ? [registry] : []),
    ...(isProjectedRead ? [projected] : []),
  ];
  settleBodyReads(fn, reads, parts.handle?.name ?? null);
  snapshotReads(fn, reads);
  const statement = t.functionDeclaration(
    t.identifier(`setup${input.name}`),
    params,
    body.node,
  );
  if (t.isTSTypeParameterDeclaration(fn.node.typeParameters))
    statement.typeParameters = t.cloneNode(fn.node.typeParameters);
  return {
    statement,
    registry: registryLines(
      input.name,
      root === null,
      isRegistryRead,
      isProjectedRead,
    ),
  };
}
