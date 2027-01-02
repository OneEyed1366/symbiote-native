// One React function component as the parts of a Vue SFC: props, setup from its body, template
import type { NodePath } from '@babel/traverse';
import type {
  BlockStatement,
  Expression,
  Function as IFunction,
  JSXElement,
  Node,
  Program,
  ReturnStatement,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import type { ISfcSource } from './sfc-source.ts';
import { refuse } from '../ledger.ts';
import {
  containsJsx,
  isHeadless,
  memoBody,
  normalizeBareReactFragments,
} from '../react-shapes.ts';
export { normalizeBareReactFragments };
import { blockBody } from './block-body.ts';
import { CHILDREN_PROP, boundName, readProps } from './component-props.ts';
import { printSfcSetup } from './sfc-setup.ts';
import type { IProps, IPropsTyping } from './component-props.ts';
import {
  BRIDGE_METHOD,
  customHookName,
  rewriteComponentHooks,
} from './hooks.ts';

import { typeHostRefs } from './host-refs.ts';
import { ambientStatementOf, namedTypes } from './sfc-imports.ts';
import { nodePropsOf } from './node-props.ts';
import type { IHandleTarget } from './imperative-handle.ts';
import type { IHookRules, IReactivity, IVueApi } from './hooks.ts';
import { normalizeForwardedRef, settleRefs } from './forwarded-ref.ts';
import { lowerSlotFallbacks } from './slot-fallback.ts';
import { settleProps } from './slot-reads.ts';
import { jsxToTemplate, soleChild, spreadsName } from './template.ts';
import { lowerScrollRefresh } from './scroll-refresh.ts';
import type { ITag, ITemplateDialect, ITemplateHost } from './template.ts';
import { destructureRestReads, destructureWholeProps } from './whole-props.ts';

export {
  CHILDREN_PROP,
  REF_PROP,
  boundName,
  carriedType,
  dropChildrenMember,
  fcDeclaratorRef,
  propKey,
  propsTypeOf,
  stripPatternTypes,
} from './component-props.ts';
export type { IProps, IPropsTyping } from './component-props.ts';

// How a target's single-file component spells what the shared pipeline reads off a React one
export type ISfcDialect = ITemplateDialect & {
  extension: string;
  // Vue's template unwraps refs, so it is written from the JSX as authored; Svelte reads as script
  isTemplateUnwrapping: boolean;
  // Whether the script keeps the source's types
  isTyped: boolean;
  // What the target calls the type of an element held in a prop
  nodeTypes: readonly string[];
  scriptTag: string;
  // The script that runs once per module, the only place a `declare` is legal
  moduleScriptTag: string;
  reactivity: (apis: Set<IVueApi>) => IReactivity;
  // `slotName` is the binding the template renders the children from, or null when it renders none
  propsLine: (
    props: IProps,
    slotName: string | null,
    typing: IPropsTyping,
  ) => string;
  notes: (props: IProps) => string[];
  // The script statements that give an imperative handle to the component's caller
  handOut: IHandleTarget['handOut'];
  usesDerivedExports?: boolean;
  // Set for Vue: a forwarded ref below the root is handed out as methods, or refused
  isRefRootOnly?: boolean;
  // Set for Vue, where `children` is no binding of the script
  isChildrenSlot?: boolean;
  // Rewrites `Children.toArray` calls against a target's child registry before hook lowering
  lowerChildren?: (
    body: NodePath<BlockStatement>,
    props: IProps,
    rules: IHookRules,
  ) => void;
  // Called for a headless component (`return null`) to register its props with a parent reader
  onHeadless?: (
    props: IProps,
    body: NodePath<BlockStatement>,
    rules: IHookRules,
  ) => void;
  // The lines importing what the script and template name beyond the package's own
  importLines: (
    apis: ReadonlySet<IVueApi>,
    typeNames: ReadonlySet<string>,
  ) => string[];
};

export type IComponentInput = {
  fn: NodePath<IFunction>;
  program: NodePath<Program>;
  rules: IHookRules;
  tagOf: (name: JSXElement['openingElement']['name']) => ITag;
  source?: ISfcSource;
  requiredRestProps?: ReadonlySet<string>;
};

export type IComponentPort = {
  generics?: string;
  setup: string;
  template: string;
  programNames: Set<string>;
  typeNames: Set<string>;
  notes: string[];
};

const PROVIDE = BRIDGE_METHOD.provide;

export { blockBody };

export function soleReturn(
  body: NodePath<BlockStatement>,
): NodePath<ReturnStatement> {
  let returns = 0;
  body.traverse({
    Function: path => path.skip(),
    ReturnStatement: () => {
      returns += 1;
    },
  });
  const last = body.get('body').at(-1);
  if (returns !== 1 || !last?.isReturnStatement())
    return refuse('more than one return');
  return last;
}

// A type is stripped from the SFC script, so a name used only as a type needs no import there
function collectProgramNames(
  path: NodePath,
  program: NodePath<Program>,
  into: Set<string>,
) {
  path.traverse({
    TSType: each => each.skip(),
    Identifier(each) {
      // `count += 1` only writes the name, which the script still has to hold
      if (
        !t.isBinding(each.node, each.parent) &&
        !each.isReferencedIdentifier()
      )
        return;
      const { name } = each.node;
      const binding = each.scope.getBinding(name);
      const isGlobal =
        binding === undefined &&
        ambientStatementOf(program, name) !== undefined;
      if (isGlobal || binding?.scope === program.scope) into.add(name);
    },
  });
}

type IProvides = { raw: [string, string][] };

type ISetup = {
  input: IComponentInput;
  dialect: ISfcDialect;
  props: IProps;
  returned: NodePath<ReturnStatement>;
  provides: IProvides;
  refs: { boxes: ReadonlySet<string>; merged: string | null };
};

function nodeValuesOf(
  input: IComponentInput,
  dialect: ISfcDialect,
): Set<string> {
  const drawn = Object.values(input.fn.scope.bindings).filter(
    ({ constant, path }) => {
      if (!constant || !path.isVariableDeclarator()) return false;
      const { id, init } = path.node;
      if (dialect.isChildrenSlot) {
        return (
          t.isObjectPattern(id) &&
          t.isCallExpression(init) &&
          customHookName(init, input.rules) !== null
        );
      }
      if (!init) return false;
      const body = memoBody(init, input.rules.react);
      const last = t.isBlockStatement(body) ? body.body.at(-1) : body;
      const value = t.isReturnStatement(last) ? last.argument : last;
      return (
        t.isMemberExpression(value, { computed: false }) &&
        t.isIdentifier(value.property, { name: CHILDREN_PROP })
      );
    },
  );
  const values = nodePropsOf(input, dialect.nodeTypes);
  for (const binding of drawn) values.add(binding.identifier.name);
  return values;
}

function hoistTemplateBinding(
  returned: NodePath<ReturnStatement>,
  preferredName: string,
  value: Expression,
): string {
  const name = returned.scope.hasBinding(preferredName)
    ? returned.scope.generateUidIdentifier(preferredName).name
    : preferredName;
  returned.insertBefore(
    t.variableDeclaration('const', [
      t.variableDeclarator(t.identifier(name), value),
    ]),
  );
  return name;
}

function setupHost({
  input,
  dialect,
  props,
  returned,
  provides,
  refs,
}: ISetup) {
  // A template that unwraps refs provides a named one as it is, anything else is boxed
  const provide = (context: string, value: Expression): void => {
    if (dialect.isTemplateUnwrapping && t.isIdentifier(value)) {
      provides.raw.push([context, value.name]);
      return;
    }
    const boxed = input.rules.reactivity.box(
      t.arrowFunctionExpression([], value),
    );
    returned.insertBefore(t.expressionStatement(provideCall(context, boxed)));
  };
  let slotName: string | null = null;
  const slot = (): string => {
    slotName = props.childrenName ?? CHILDREN_PROP;
    return dialect.slot(slotName, host);
  };
  const propNames = new Set(
    props.kept.flatMap(each =>
      t.isObjectProperty(each) ? [boundName(each)] : [],
    ),
  );
  const host: ITemplateHost = {
    ...props,
    dialect,
    tagOf: input.tagOf,
    localRefs: refs.boxes,
    mergedRef: refs.merged,
    runtime: input.rules.runtime,
    slot,
    body: returned.scope.path,
    source: input.source,
    propNames,
    nodeProps: nodeValuesOf(input, dialect),
    hoist: (name, value) => hoistTemplateBinding(returned, name, value),
    provide,
  };
  return { host, usedSlot: () => slotName };
}

export function provideCall(context: string, value: Expression): Expression {
  return t.callExpression(
    t.memberExpression(t.identifier(context), t.identifier(PROVIDE)),
    [value],
  );
}

// What every printer reads off a React component: its props, its body, its one JSX return
export function componentShape(
  fn: NodePath<IFunction>,
  options?: { declaresRestReads: boolean },
) {
  const hasDeclaredRestReads =
    options?.declaresRestReads === true && destructureRestReads(fn);
  destructureWholeProps(fn);
  normalizeBareReactFragments(fn);
  const props = readProps(fn.node);
  normalizeForwardedRef(fn, props.refName);
  const body = blockBody(fn);
  return {
    props,
    body,
    returned: soleReturn(body),
    isHeadless: isHeadless(fn.node),
    hasDeclaredRestReads,
  };
}

export const VUE_REF_NOTE =
  'a parent reads the forwarded ref as `$el` of its component ref';

// Vue hands a caller's attributes to a sole root by itself, anywhere else they have to be written.
// Here for both Vue printers to ask
export function isSpreadBelowRoot(
  root: Expression,
  restName: string | null,
  scope: Node = root,
): boolean {
  const only = t.isJSXFragment(root) ? soleChild(root) : root;
  let isBelow = false;
  t.traverseFast(scope, node => {
    if (t.isJSXElement(node) && node !== only && spreadsName(node, restName))
      isBelow = true;
  });
  return restName !== null && isBelow;
}

export const noInheritAttrs = () =>
  t.objectProperty(t.identifier('inheritAttrs'), t.booleanLiteral(false));

function disableInheritedAttrs(
  body: NodePath<BlockStatement>,
  host: ITemplateHost,
  root: Expression,
  restAttrs: string | undefined,
): void {
  if (
    host.writtenRest === undefined &&
    restAttrs !== undefined &&
    isSpreadBelowRoot(root, host.restName)
  )
    host.writtenRest = restAttrs;
  if (host.writtenRest === undefined) return;
  const options = t.objectExpression([noInheritAttrs()]);
  const defined = t.callExpression(t.identifier('defineOptions'), [options]);
  body.unshiftContainer('body', t.expressionStatement(defined));
}

function settleComponentProps(
  input: IComponentInput,
  dialect: ISfcDialect,
  shape: ReturnType<typeof componentShape>,
) {
  const { props, body, returned } = shape;
  if (dialect.isChildrenSlot && props.childrenName !== null)
    lowerSlotFallbacks(returned, props.childrenName);
  const scriptProps: Parameters<typeof settleProps>[0] = {
    fn: input.fn,
    body,
    vueApis: input.rules.vueApis,
  };
  settleProps(scriptProps, props, dialect);
  dialect.lowerChildren?.(body, props, input.rules);
  return scriptProps;
}

export function portComponent(
  input: IComponentInput,
  dialect: ISfcDialect,
): IComponentPort {
  if (dialect.isChildrenSlot)
    lowerScrollRefresh(input.fn, input.rules.runtime, true);
  const shape = componentShape(input.fn, {
    declaresRestReads: input.requiredRestProps !== undefined,
  });
  const { props, body, returned } = shape;
  const scriptProps = settleComponentProps(input, dialect, shape);
  const refs = settleRefs(shape, input, dialect);
  typeHostRefs(body, returned, input);
  const provides: IProvides = { raw: [] };
  const { host, usedSlot } = setupHost({
    input,
    dialect,
    props,
    returned,
    provides,
    refs,
  });
  if (scriptProps.holdsAttrsRest === true && host.restName !== null)
    host.writtenRest = host.restName;
  if (!dialect.isTemplateUnwrapping) rewriteComponentHooks(body, input.rules);
  const programNames = new Set<string>();
  const argument = returned.get('argument');
  if (!argument.isExpression()) return refuse('component returns nothing');
  collectProgramNames(argument, input.program, programNames);
  const templateTypes = namedTypes(
    t.program([t.expressionStatement(argument.node)]),
  );
  disableInheritedAttrs(body, host, argument.node, dialect.restAttrs);
  const isNullReturn = argument.isNullLiteral();
  const template = isNullReturn
    ? dialect.wrap([])
    : jsxToTemplate(argument.node, host);
  returned.remove();
  const script = finishSetup(input, dialect, shape, {
    isNullReturn,
    provides,
    programNames,
    slotName: usedSlot(),
  });
  const templateWords = new Set(template.match(/[\w$]+/g));
  for (const name of templateTypes) {
    if (templateWords.has(name)) script.typeNames.add(name);
  }
  return { ...script, template, programNames, notes: dialect.notes(props) };
}

// Setup follows template lowering because template bindings can add script statements
function finishSetup(
  input: IComponentInput,
  dialect: ISfcDialect,
  shape: ReturnType<typeof componentShape>,
  state: {
    isNullReturn: boolean;
    provides: IProvides;
    programNames: Set<string>;
    slotName: string | null;
  },
) {
  const { props, body } = shape;
  const { isNullReturn, provides, programNames, slotName } = state;
  if (containsJsx(body.node)) refuse('markup in the script: no rule');
  if (dialect.isTemplateUnwrapping)
    rewriteComponentHooks(body, input.rules, { isReadByName: true });
  for (const [context, name] of provides.raw) {
    body.pushContainer(
      'body',
      t.expressionStatement(provideCall(context, t.identifier(name))),
    );
  }
  if (isNullReturn) dialect.onHeadless?.(props, body, input.rules);
  body.scope.crawl();
  // The whole function, as a prop's default sits among the params and not in the body
  collectProgramNames(input.fn, input.program, programNames);
  const hasScriptPropReads = props.kept.some(
    each =>
      t.isObjectProperty(each) &&
      body.scope.getBinding(boundName(each))?.referenced,
  );
  const requiredRestProps =
    shape.hasDeclaredRestReads || hasScriptPropReads
      ? input.requiredRestProps
      : undefined;
  return printSfcSetup(input, dialect, body, {
    props,
    requiredRestProps,
    slotName,
  });
}
