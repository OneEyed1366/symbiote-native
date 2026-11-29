// One React function component as the parts of a Vue SFC: props, setup from its body, template
import type { NodePath } from '@babel/traverse';
import type {
  BlockStatement,
  Expression,
  Function as IFunction,
  JSXElement,
  ObjectPattern,
  ObjectProperty,
  Program,
  ReturnStatement,
  TSTypeAnnotation,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { printCode, stripStatementTypes } from '../codegen.ts';
import { refuse } from '../ledger.ts';
import { BRIDGE_METHOD, rewriteComponentHooks } from './hooks.ts';
import type { IHookRules, IReactivity, IVueApi } from './hooks.ts';
import { TAG_KIND, isRefAttribute, jsxToTemplate } from './template.ts';
import type { ITag, ITemplateDialect, ITemplateHost } from './template.ts';

// How a target's single-file component spells what the shared pipeline reads off a React one
export type ISfcDialect = ITemplateDialect & {
  extension: string;
  // Vue's template unwraps refs, so it is written from the JSX as authored; Svelte reads as script
  isTemplateUnwrapping: boolean;
  scriptTag: string;
  reactivity: (apis: Set<IVueApi>) => IReactivity;
  // `slotName` is the binding the template renders the children from, or null when it renders none
  propsLine: (props: IProps, slotName: string | null) => string;
  notes: (props: IProps) => string[];
  // Refuses a forwarded ref the target's caller could not reach
  checkRef?: (returned: NodePath<ReturnStatement>, refName: string | null, tagOf: IComponentInput['tagOf']) => void;
  // The lines importing what the script and template name beyond the package's own
  importLines: (apis: ReadonlySet<IVueApi>) => string[];
};

export type IComponentInput = {
  fn: NodePath<IFunction>;
  program: NodePath<Program>;
  rules: IHookRules;
  tagOf: (name: JSXElement['openingElement']['name']) => ITag;
};

export type IComponentPort = {
  setup: string;
  template: string;
  programNames: Set<string>;
  notes: string[];
};

export type IProps = {
  kept: ObjectPattern['properties'];
  names: string[];
  childrenName: string | null;
  restName: string | null;
  refName: string | null;
};

const CHILDREN_PROP = 'children';
const REF_PROP = 'ref';
const PROVIDE = BRIDGE_METHOD.provide;

export function propKey(property: ObjectProperty): string {
  if (t.isIdentifier(property.key)) return property.key.name;
  return t.isStringLiteral(property.key) ? property.key.value : refuse('computed prop key');
}

export function boundName(property: ObjectProperty): string {
  const { value } = property;
  if (t.isIdentifier(value)) return value.name;
  if (t.isAssignmentPattern(value) && t.isIdentifier(value.left)) return value.left.name;
  return refuse(`prop ${propKey(property)} destructured further`);
}

// `children` becomes the default slot and `ref` is dropped, so neither is a Vue prop
function readPropsEntry(property: ObjectPattern['properties'][number], props: IProps): void {
  if (t.isRestElement(property)) {
    props.restName = t.isIdentifier(property.argument) ? property.argument.name : null;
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

function readProps(fn: IFunction): IProps {
  const [first, second] = fn.params;
  const props: IProps = {
    kept: [],
    names: [],
    childrenName: null,
    restName: null,
    refName: t.isIdentifier(second) ? second.name : null,
  };
  if (first === undefined) return props;
  if (!t.isObjectPattern(first)) return refuse('props taken whole, not destructured');
  for (const property of first.properties) readPropsEntry(property, props);
  return props;
}

export function blockBody(fn: NodePath<IFunction>): NodePath<BlockStatement> {
  const body = fn.get('body');
  if (body.isBlockStatement()) return body;
  if (!body.isExpression()) return refuse('component body shape');
  body.replaceWith(t.blockStatement([t.returnStatement(body.node)]));
  const block = fn.get('body');
  return block.isBlockStatement() ? block : refuse('component body shape');
}

export function soleReturn(body: NodePath<BlockStatement>): NodePath<ReturnStatement> {
  let returns = 0;
  body.traverse({
    Function: (path) => path.skip(),
    ReturnStatement: () => {
      returns += 1;
    },
  });
  const last = body.get('body').at(-1);
  if (returns !== 1 || !last?.isReturnStatement()) return refuse('more than one return');
  return last;
}

// A type is stripped from the SFC script, so a name used only as a type needs no import there
function collectProgramNames(path: NodePath, program: NodePath<Program>, into: Set<string>) {
  path.traverse({
    TSType: (each) => each.skip(),
    Identifier(each) {
      if (!each.isReferencedIdentifier()) return;
      const binding = each.scope.getBinding(each.node.name);
      if (binding?.scope === program.scope) into.add(each.node.name);
    },
  });
}

type IProvides = { raw: [string, string][] };

export function stripPatternTypes(pattern: ObjectPattern): ObjectPattern {
  const declaration = t.variableDeclaration('const', [t.variableDeclarator(pattern, t.nullLiteral())]);
  const stripped = stripStatementTypes(declaration);
  const [declarator] = t.isVariableDeclaration(stripped) ? stripped.declarations : [];
  return t.isObjectPattern(declarator?.id) ? declarator.id : pattern;
}

type ISetup = {
  input: IComponentInput;
  dialect: ISfcDialect;
  props: IProps;
  returned: NodePath<ReturnStatement>;
  provides: IProvides;
};

function setupHost({ input, dialect, props, returned, provides }: ISetup) {
  let slotName: string | null = null;
  const hoist = (preferredName: string, value: Expression): string => {
    const name = returned.scope.hasBinding(preferredName)
      ? returned.scope.generateUidIdentifier(preferredName).name
      : preferredName;
    returned.insertBefore(t.variableDeclaration('const', [t.variableDeclarator(t.identifier(name), value)]));
    return name;
  };
  // A template that unwraps refs provides a named one as it is, anything else is boxed
  const provide = (context: string, value: Expression): void => {
    if (dialect.isTemplateUnwrapping && t.isIdentifier(value)) {
      provides.raw.push([context, value.name]);
      return;
    }
    const boxed = input.rules.reactivity.box(t.arrowFunctionExpression([], value));
    returned.insertBefore(t.expressionStatement(provideCall(context, boxed)));
  };
  const slot = (): string => {
    slotName = props.childrenName ?? CHILDREN_PROP;
    return dialect.slot(slotName);
  };
  const host: ITemplateHost = { ...props, dialect, tagOf: input.tagOf, slot, hoist, provide };
  return { host, usedSlot: () => slotName };
}

export function provideCall(context: string, value: Expression): Expression {
  return t.callExpression(t.memberExpression(t.identifier(context), t.identifier(PROVIDE)), [value]);
}

// `(props) => { const { a } = props; ... }` takes the props `({ a }) => ...` takes, when that one
// top-level statement is the only read of `props`
function destructureWholeProps(fn: NodePath<IFunction>): void {
  const [first] = fn.node.params;
  if (!t.isIdentifier(first)) return;
  const [reference, ...others] = fn.scope.getBinding(first.name)?.referencePaths ?? [];
  const declarator = reference?.parentPath;
  if (others.length > 0 || !declarator?.isVariableDeclarator()) return;
  const declaration = declarator.parentPath;
  if (!declaration.isVariableDeclaration() || declaration.node.declarations.length !== 1) return;
  if (declaration.parentPath.parentPath !== fn) return;
  const { id, init } = declarator.node;
  if (!t.isObjectPattern(id) || init !== reference?.node) return;
  id.typeAnnotation = first.typeAnnotation;
  fn.node.params[0] = id;
  declaration.remove();
  fn.scope.crawl();
}

// `forwardRef<Instance, Props>(({ a }, ref) => ...)` types its props through the wrapper
export function propsTypeOf(fn: NodePath<IFunction>): TSTypeAnnotation | null {
  const [first] = fn.node.params;
  if (t.isObjectPattern(first) && t.isTSTypeAnnotation(first.typeAnnotation)) return first.typeAnnotation;
  const wrapper = fn.parentPath.node;
  const propsType = t.isCallExpression(wrapper) ? wrapper.typeParameters?.params[1] : undefined;
  return propsType === undefined ? null : t.tsTypeAnnotation(propsType);
}

// What every printer reads off a React component: its props, its body, its one JSX return
export function componentShape(fn: NodePath<IFunction>) {
  destructureWholeProps(fn);
  const props = readProps(fn.node);
  const body = blockBody(fn);
  return { props, body, returned: soleReturn(body) };
}

export const VUE_REF_NOTE = 'a parent reads the forwarded ref as `$el` of its component ref';

// The one thing an element wraps, the layout whitespace around it aside
export function soleChild(element: JSXElement): JSXElement['children'][number] | null {
  const [only, ...others] = element.children.filter((each) => !t.isJSXText(each) || each.value.trim() !== '');
  return only !== undefined && others.length === 0 ? only : null;
}

// `$el` is the node the root rendered, so only a ref on the root reaches what React's ref got
// A Provider around one element renders nothing of its own, so it is passed over
export function refuseRefBelowRoot(
  returned: NodePath<ReturnStatement>,
  refName: string | null,
  tagOf: IComponentInput['tagOf'],
): void {
  if (refName === null) return;
  returned.traverse({
    JSXAttribute(path) {
      if (!isRefAttribute(path.node)) return;
      const wrapper = path.parentPath.parentPath?.findParent(
        (parent) =>
          parent.isJSXFragment() ||
          (parent.isJSXElement() &&
            (tagOf(parent.node.openingElement.name).kind !== TAG_KIND.provider ||
              !t.isJSXElement(soleChild(parent.node)))),
      );
      if (wrapper) refuse('a forwarded ref below the root: no rule yet');
    },
  });
}

export function portComponent(input: IComponentInput, dialect: ISfcDialect): IComponentPort {
  const { props, body, returned } = componentShape(input.fn);
  dialect.checkRef?.(returned, props.refName, input.tagOf);
  // Rewritten first where the template reads state as the script does
  if (!dialect.isTemplateUnwrapping) rewriteComponentHooks(body, input.rules);
  const programNames = new Set<string>();
  const provides: IProvides = { raw: [] };
  const argument = returned.get('argument');
  if (!argument.isExpression()) return refuse('component returns nothing');
  collectProgramNames(argument, input.program, programNames);
  const { host, usedSlot } = setupHost({ input, dialect, props, returned, provides });
  const template = jsxToTemplate(argument.node, host);
  returned.remove();
  if (dialect.isTemplateUnwrapping) rewriteComponentHooks(body, input.rules);
  for (const [context, name] of provides.raw) {
    body.pushContainer('body', t.expressionStatement(provideCall(context, t.identifier(name))));
  }
  body.scope.crawl();
  collectProgramNames(body, input.program, programNames);
  const statements = body.node.body.map((statement) => printCode(stripStatementTypes(statement)));
  return {
    setup: `${dialect.propsLine(props, usedSlot())}${statements.join('\n')}\n`,
    template,
    programNames,
    notes: dialect.notes(props),
  };
}
