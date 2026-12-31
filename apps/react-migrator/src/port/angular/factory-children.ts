import type { NodePath } from '@babel/traverse';
import type {
  ArrowFunctionExpression,
  Expression,
  FunctionDeclaration,
  FunctionExpression,
  Identifier,
  JSXElement,
  ObjectProperty,
  Statement,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { printCode } from '../codegen.ts';
import {
  UNSUPPORTED_CHILDREN,
  wrappedChild,
} from '../factory-children-helpers.ts';
import { factoryPrefixGetter } from '../factory-prefix.ts';
import { refuse } from '../ledger.ts';
import type { factoryParts } from '../named-factory.ts';
import { isNativeImport } from '../native-value-imports.ts';
import { REACT_API } from '../react-shapes.ts';
import { renderProps } from '../vue-sfc/factory.ts';
import { constDeclaration, hookNameOf } from '../vue-sfc/hook-rules.ts';
import {
  replaceReads,
  rewriteComponentHooks,
  type IHookRules,
} from '../vue-sfc/hooks.ts';
import {
  assertNestedWrapper,
  hasHook,
  isLocalRef,
  takeDestructuredRef,
} from '../vue-sfc/nested-factory.ts';
import { PORT_RUNTIME } from '../vue-sfc/runtime-names.ts';
import { ANGULAR_API, type IAngularApi } from './reactivity.ts';

type IParts = ReturnType<typeof factoryParts>;
const INPUTS = 'inputs';
const readInput = (name: string) => {
  const state = t.memberExpression(
    t.thisExpression(),
    t.identifier(`_${name}`),
  );
  return t.callExpression(
    t.memberExpression(state, t.numericLiteral(0), true),
    [],
  );
};

export function deriveFactoryPrefix(
  { body }: IParts['wrapper'],
  props: Identifier,
  rules: IHookRules,
) {
  const { first, names, getter } = factoryPrefixGetter(
    body,
    props.name,
    readInput(INPUTS),
    hasHook,
  );
  const split = body.scope.generateUidIdentifier('split');
  const values = rules.reactivity.derive(getter);
  body.node.body.splice(0, first, constDeclaration(split.name, values));
  body.scope.crawl();
  body.traverse({
    ReferencedIdentifier(path) {
      const { name } = path.node;
      if (!names.includes(name) || path.scope.getBinding(name)) return;
      const read = t.callExpression(t.cloneNode(split), []);
      path.replaceWith(t.memberExpression(read, t.identifier(name)));
    },
  });
  replaceReads(body.scope, props.name, () => readInput(INPUTS));
}

function stateInput(name: string, type: string, initial: string) {
  const stateType = type ? `<${type}>` : '';
  return [
    `private readonly _${name} = createState${stateType}(${initial});`,
    `@Input() set ${name}(value: ReturnType<typeof this._${name}[0]> | undefined) { this._${name}[1](() => value === undefined ? (${initial}) : value); }`,
  ];
}

export function factoryInputs(
  fn: NodePath<FunctionDeclaration>,
  props: Identifier,
  first = 1,
) {
  const annotation = props.typeAnnotation;
  const type = t.isTSTypeAnnotation(annotation)
    ? printCode(annotation.typeAnnotation)
    : 'Record<string, unknown>';
  const lines = stateInput(INPUTS, type, `{} as ${type}`);
  for (const param of fn.node.params.slice(first)) {
    const id = t.isAssignmentPattern(param) ? param.left : param;
    if (!t.isIdentifier(id)) return refuse(UNSUPPORTED_CHILDREN);
    const declared = id.typeAnnotation;
    const held = t.isTSTypeAnnotation(declared)
      ? printCode(declared.typeAnnotation)
      : '';
    const missing = held ? `undefined as unknown as ${held}` : 'undefined';
    const initial = t.isAssignmentPattern(param)
      ? printCode(param.right)
      : missing;
    replaceReads(fn.scope, id.name, () => readInput(id.name));
    lines.push(...stateInput(id.name, held, initial));
  }
  return lines;
}

const template = [
  '<ng-template #projected><ng-content /></ng-template>',
  '<ng-template #inner><ng-container #wrapped="ngComponentOutlet" [ngComponentOutlet]="component"',
  '[ngComponentOutletInputs]="innerInputs(wrapped)" [ngComponentOutletContent]="projectedNodes" /></ng-template>',
  '<ng-container [ngComponentOutlet]="outer()" [ngComponentOutletInputs]="outerInputs()"',
  '[ngComponentOutletContent]="innerNodes" />',
].join(' ');

const EMPTY_INPUTS = 'emptyInputs';
const outerHelpers = [
  'private outerDescriptor(',
  '  value: Type<unknown> | { component: Type<unknown>; inputs: (forwardedProps: object) => Record<string, unknown> },',
  ') {',
  '  return value;',
  '}',
  'outer(): Type<unknown> {',
  '  const value = this.outerDescriptor(this.added.outer());',
  "  return typeof value === 'function' ? value : value.component;",
  '}',
];
const members = [
  ...outerHelpers,
  'outerInputs(): Record<string, unknown> {',
  '  const value = this.outerDescriptor(this.added.outer());',
  '  const props = this.added.outerInputs();',
  "  return typeof value === 'function' ? props : value.inputs(props);",
  '}',
  'projectedNodes: Node[][] = [];',
  'innerNodes: Node[][] = [];',
  `private readonly ${EMPTY_INPUTS}: Record<string, unknown> = {};`,
  'private outlet?: NgComponentOutlet<unknown>;',
  'private readonly destroyRef = inject(DestroyRef);',
  'private innerView?: ReturnType<TemplateRef<unknown>["createEmbeddedView"]>;',
  '@ViewChild("projected", {static: true}) projected!: TemplateRef<unknown>;',
  '@ViewChild("inner", {static: true}) inner!: TemplateRef<unknown>;',
  'innerInputs(outlet: NgComponentOutlet<unknown>) {',
  '  this.outlet = outlet;',
  '  return this.added.innerInputs();',
  '}',
  'ngOnInit() {',
  '  const content = this.projected.createEmbeddedView({});',
  '  this.projectedNodes = [content.rootNodes];',
  '  this.innerView = this.inner.createEmbeddedView({});',
  '  this.destroyRef.onDestroy(() => { this.innerView?.destroy(); content.destroy(); });',
  '}',
  'ngDoCheck() {',
  '  if (!this.innerView) return;',
  '  const previous = this.instance;',
  '  this.innerView.detectChanges();',
  '  if (previous !== this.instance) this.innerNodes = [this.innerView.rootNodes];',
  '}',
];

const handleTemplate = [
  '<ng-template #projected><ng-content /></ng-template>',
  '<ng-template #inner><ng-container #wrapped="ngComponentOutlet" [ngComponentOutlet]="component"',
  '[ngComponentOutletInputs]="innerInputs(wrapped)" [ngComponentOutletContent]="projectedNodes" /></ng-template>',
  '<ng-container #outerOutlet="ngComponentOutlet" [ngComponentOutlet]="outer()"',
  '[ngComponentOutletInputs]="outerInputs(outerOutlet)" [ngComponentOutletContent]="innerNodes" />',
].join(' ');

const handleMembers = [
  ...outerHelpers,
  'projectedNodes: Node[][] = [];',
  'innerNodes: Node[][] = [];',
  `private readonly ${EMPTY_INPUTS}: Record<string, unknown> = {};`,
  'private outlet?: NgComponentOutlet<unknown>;',
  'private outerOutlet?: NgComponentOutlet<unknown>;',
  'private readonly destroyRef = inject(DestroyRef);',
  'private innerView?: ReturnType<TemplateRef<unknown>["createEmbeddedView"]>;',
  '@ViewChild("projected", {static: true}) projected!: TemplateRef<unknown>;',
  '@ViewChild("inner", {static: true}) inner!: TemplateRef<unknown>;',
  'outerInputs(outlet: NgComponentOutlet<unknown>): Record<string, unknown> {',
  '  this.outerOutlet = outlet;',
  '  const value = this.outerDescriptor(this.added.outer());',
  '  const props = this.added.outerInputs();',
  "  return typeof value === 'function' ? props : value.inputs(props);",
  '}',
  'innerInputs(outlet: NgComponentOutlet<unknown>) {',
  '  this.outlet = outlet;',
  '  return this.added.innerInputs();',
  '}',
  'private destroyed = false;',
  'private setRef(target: { current: unknown }, value: unknown) {',
  '  target.current = value;',
  '}',
  'private syncRefs() {',
  '  if (this.destroyed) return;',
  '  this.setRef(this.added.innerRef, this.outlet?.componentInstance ?? null);',
  '  this.setRef(this.added.outerRef, this.outerOutlet?.componentInstance ?? null);',
  '}',
  'private clearRefs() {',
  '  this.destroyed = true;',
  '  this.outlet = undefined;',
  '  this.outerOutlet = undefined;',
  '  this.setRef(this.added.innerRef, null);',
  '  this.setRef(this.added.outerRef, null);',
  '}',
  'get instance(): unknown {',
  '  this.syncRefs();',
  '  return this.added.handle();',
  '}',
  'ngOnInit() {',
  '  const content = this.projected.createEmbeddedView({});',
  '  this.projectedNodes = [content.rootNodes];',
  '  this.innerView = this.inner.createEmbeddedView({});',
  '  this.destroyRef.onDestroy(() => { this.clearRefs(); this.innerView?.destroy(); content.destroy(); });',
  '}',
  'ngDoCheck() {',
  '  if (!this.innerView) return;',
  '  const previous = this.outlet?.componentInstance;',
  '  this.innerView.detectChanges();',
  '  this.syncRefs();',
  '  if (previous !== this.outlet?.componentInstance) this.innerNodes = [this.innerView.rootNodes];',
  '}',
];

type IHandleInfo = {
  innerRef: string;
  outerRef: string | null;
  factory: ArrowFunctionExpression | FunctionExpression;
};

export function stripRefAttr(element: JSXElement): string | null {
  const attrs = element.openingElement.attributes;
  const index = attrs.findIndex(
    attr =>
      t.isJSXAttribute(attr) && t.isJSXIdentifier(attr.name, { name: 'ref' }),
  );
  if (index < 0) return null;
  const attr = attrs[index];
  if (
    !t.isJSXAttribute(attr) ||
    !t.isJSXExpressionContainer(attr.value) ||
    !t.isIdentifier(attr.value.expression)
  )
    return refuse(UNSUPPORTED_CHILDREN);
  attrs.splice(index, 1);
  return attr.value.expression.name;
}

function takeImperativeHandle(
  { body, props }: IParts['wrapper'],
  rules: IHookRules,
): ArrowFunctionExpression | FunctionExpression | null {
  const isHandle = (step: NodePath<Statement>) =>
    step.isExpressionStatement() &&
    t.isCallExpression(step.node.expression) &&
    hookNameOf(step.node.expression, rules) === REACT_API.useImperativeHandle;
  const statement = body.get('body').find(isHandle);
  if (!statement?.isExpressionStatement()) return null;
  const call = statement.node.expression;
  if (!t.isCallExpression(call) || !props) return null;
  const refArg = call.arguments[0];
  if (
    !t.isMemberExpression(refArg, { computed: false }) ||
    !t.isIdentifier(refArg.object, { name: props.name }) ||
    !t.isIdentifier(refArg.property, { name: 'ref' })
  )
    return refuse('a ref other than the forwarded one');
  const factory = call.arguments[1];
  if (!t.isArrowFunctionExpression(factory) && !t.isFunctionExpression(factory))
    return refuse(UNSUPPORTED_CHILDREN);
  statement.remove();
  return factory;
}

// Переписывает возврат внутренней обёртки на вычисляемые `outer`/`outerInputs`/`innerInputs`
function replaceOutletReturn(
  parts: IParts,
  child: IParts['view']['element'],
  ref: string | null,
  options: { rules: IHookRules; handle?: IHandleInfo | null },
) {
  const { wrapper, view } = parts;
  const { rules, handle } = options;
  const derive = (value: Expression) =>
    rules.reactivity.derive(t.arrowFunctionExpression([], value));
  let outerExpr: Expression = t.identifier(view.tagName);
  const outerBinding = wrapper.body.scope.getOwnBinding(view.tagName);
  if (outerBinding) {
    if (!outerBinding.constant || !outerBinding.path.isVariableDeclarator())
      return refuse(UNSUPPORTED_CHILDREN);
    const { init } = outerBinding.path.node;
    if (!init || outerBinding.references !== 2)
      return refuse(UNSUPPORTED_CHILDREN);
    outerBinding.path.remove();
    outerExpr = init;
  }
  const outer = derive(outerExpr);
  const outside = derive(t.objectExpression(renderProps(view.element, null)));
  // `NgComponentOutlet` требует `Record`, а `TProps` может быть без ограничения
  const innerProps = t.objectExpression([
    t.spreadElement(
      t.memberExpression(t.thisExpression(), t.identifier(EMPTY_INPUTS)),
    ),
    ...renderProps(child, ref),
  ]);
  const inside = derive(innerProps);
  const fields: ObjectProperty[] = [
    t.objectProperty(t.identifier('outer'), outer),
    t.objectProperty(t.identifier('outerInputs'), outside),
    t.objectProperty(t.identifier('innerInputs'), inside),
  ];
  if (handle) {
    const outerRefExpr: Expression = handle.outerRef
      ? t.identifier(handle.outerRef)
      : t.objectExpression([
          t.objectProperty(t.identifier('current'), t.nullLiteral()),
        ]);
    fields.push(
      t.objectProperty(t.identifier('innerRef'), t.identifier(handle.innerRef)),
      t.objectProperty(t.identifier('outerRef'), outerRefExpr),
      t.objectProperty(t.identifier('handle'), handle.factory),
    );
  }
  view.innerReturn.replaceWith(t.returnStatement(t.objectExpression(fields)));
}

function prepareFactoryChildren(
  wrapper: IParts['wrapper'],
  props: Identifier,
  rules: IHookRules,
  apis: Set<IAngularApi>,
) {
  deriveFactoryPrefix(wrapper, props, rules);
  rewriteComponentHooks(wrapper.body, rules);
  rules.runtime.add(PORT_RUNTIME.createState);
  apis
    .add(ANGULAR_API.templateRef)
    .add(ANGULAR_API.destroyRef)
    .add(ANGULAR_API.inject);
}
function portProjectedChildren(
  fn: NodePath<FunctionDeclaration>,
  parts: IParts,
  rules: IHookRules,
  apis: Set<IAngularApi>,
) {
  const { wrapper, view } = parts;
  const { props } = wrapper;
  if (!props || wrapper.refName || view.isIntrinsic)
    return refuse(UNSUPPORTED_CHILDREN);
  const derive = (value: Expression) =>
    rules.reactivity.derive(t.arrowFunctionExpression([], value));
  const fields = [
    t.objectProperty(t.identifier('outer'), derive(t.identifier(view.tagName))),
    t.objectProperty(
      t.identifier('outerInputs'),
      derive(t.objectExpression(renderProps(view.element, null))),
    ),
  ];
  view.innerReturn.replaceWith(t.returnStatement(t.objectExpression(fields)));
  prepareFactoryChildren(wrapper, props, rules, apis);
  return {
    template:
      '<ng-template #projected><ng-content /></ng-template><ng-container [ngComponentOutlet]="outer()" [ngComponentOutletInputs]="outerInputs()" [ngComponentOutletContent]="projectedNodes" />',
    members: [
      ...factoryInputs(fn, props, 0),
      ...outerHelpers,
      'outerInputs(): Record<string, unknown> { return this.added.outerInputs(); }',
      'projectedNodes: Node[][] = [];',
      'private readonly destroyRef = inject(DestroyRef);',
      '@ViewChild("projected", {static: true}) projected!: TemplateRef<unknown>;',
      'ngOnInit() { const view = this.projected.createEmbeddedView({}); this.projectedNodes = [view.rootNodes]; this.destroyRef.onDestroy(() => view.destroy()); }',
    ],
    ref: null,
    defaultInstance: false,
    typeParameters: fn.node.typeParameters ?? undefined,
  };
}
function portNestedFactoryChildren(
  fn: NodePath<FunctionDeclaration>,
  parts: IParts,
  rules: IHookRules,
  apis: Set<IAngularApi>,
) {
  const { wrapper, view, body, props } = assertNestedWrapper(parts);
  if (isNativeImport(body.scope, view.tagName, view.tagName))
    return refuse(UNSUPPORTED_CHILDREN);
  const { child, tag } = wrappedChild(parts, {
    allowsDirectProps: true,
    allowsOuterRef: true,
  });
  if (!t.isIdentifier(fn.node.params[0], { name: tag }))
    return refuse(UNSUPPORTED_CHILDREN);
  const { forwarded: ref, local: innerLocalRef } = takeDestructuredRef(
    child,
    wrapper,
    rules,
  );
  const outerRef = stripRefAttr(view.element);
  if (outerRef && !isLocalRef(outerRef, body, rules))
    return refuse(UNSUPPORTED_CHILDREN);
  const factory = takeImperativeHandle(wrapper, rules);
  let handle: IHandleInfo | null = null;
  if (innerLocalRef || outerRef || factory) {
    if (!innerLocalRef || !factory) return refuse(UNSUPPORTED_CHILDREN);
    stripRefAttr(child);
    handle = { innerRef: innerLocalRef, outerRef, factory };
  }
  replaceOutletReturn(parts, child, ref, { rules, handle });
  prepareFactoryChildren(wrapper, props, rules, apis);
  const inputs = factoryInputs(fn, props);
  return {
    template: handle ? handleTemplate : template,
    members: [...inputs, ...(handle ? handleMembers : members)],
    ref: handle ? handle.innerRef : ref,
    defaultInstance: !handle,
    typeParameters: fn.node.typeParameters ?? undefined,
  };
}
// Nested wrappers stay separate so the direct slot check remains readable
export function portFactoryChildren(
  fn: NodePath<FunctionDeclaration>,
  parts: IParts,
  rules: IHookRules,
  apis: Set<IAngularApi>,
) {
  const children = t.react.buildChildren(parts.view.element);
  const [slot] = children;
  if (
    children.length === 1 &&
    t.isMemberExpression(slot, { computed: false })
  ) {
    const matchesProps = t.isIdentifier(slot.object, {
      name: parts.wrapper.props?.name,
    });
    if (matchesProps && t.isIdentifier(slot.property, { name: 'children' }))
      return portProjectedChildren(fn, parts, rules, apis);
  }
  return portNestedFactoryChildren(fn, parts, rules, apis);
}
