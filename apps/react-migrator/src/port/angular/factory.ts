// A component made at run time in React, as a static class: AOT compiles no class later
import type { NodePath } from '@babel/traverse';
import type {
  BlockStatement,
  ClassDeclaration,
  FunctionDeclaration,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { printCode } from '../codegen.ts';
import { assignedComponent } from '../assigned-component.ts';
import { soleReturn } from '../vue-sfc/component.ts';
import { refuse } from '../ledger.ts';
import {
  defineText,
  factoryParts,
  type ITextFactory,
} from '../named-factory.ts';
import { isDisplayNameBlock } from '../react-shapes.ts';
import { PORT_RUNTIME } from '../vue-sfc/runtime-names.ts';
import {
  factoryComponent,
  refuseLostRef,
  renderProps,
} from '../vue-sfc/factory.ts';
import { replaceReads, rewriteComponentHooks } from '../vue-sfc/hooks.ts';
import { declareHandle } from '../vue-sfc/imperative-handle.ts';
import type { IHookRules } from '../vue-sfc/hooks.ts';
import {
  deriveFactoryPrefix,
  factoryInputs,
  portFactoryChildren,
  stripRefAttr,
} from './factory-children.ts';
import { parsedClass } from './parsed-class.ts';
import { ANGULAR_API } from './reactivity.ts';
import type { IAngularApi } from './reactivity.ts';

const SETUP = 'setup';

const decorator = (
  selector: string,
  imported: IAngularApi,
  template: string,
): string[] => [
  '@Component({',
  `  selector: '${selector}',`,
  '  standalone: true,',
  `  imports: [${imported}],`,
  `  template: '${template}',`,
  '})',
];

// `export const X = Ctx.Consumer`: the app's template takes the value as its `$implicit`
export function portAngularConsumer(
  name: string,
  context: string,
  apis: Set<IAngularApi>,
): ClassDeclaration {
  const outlet =
    '[ngTemplateOutlet]="content ?? null" [ngTemplateOutletContext]="{ $implicit: value() }"';
  for (const api of [
    ANGULAR_API.component,
    ANGULAR_API.contentChild,
    ANGULAR_API.templateRef,
  ])
    apis.add(api);
  apis.add(ANGULAR_API.templateOutlet);
  return parsedClass([
    ...decorator(
      name,
      ANGULAR_API.templateOutlet,
      `<ng-container ${outlet} />`,
    ),
    `class ${name} {`,
    `  readonly value = ${context}.read();`,
    '  @ContentChild(TemplateRef) content?: TemplateRef<unknown>;',
    '}',
  ]);
}

const SIMPLE_OUTLET_TEMPLATE =
  '<ng-container [ngComponentOutlet]="component" [ngComponentOutletInputs]="outletInputs()" />';
const SIMPLE_OUTLET_MEMBERS = [
  '@Input() inputs?: Record<string, unknown>;',
  '@ViewChild(NgComponentOutlet) private outlet?: NgComponentOutlet<unknown>;',
  'outletInputs(): Record<string, unknown> { return { ...this.inputs, ...this.added() }; }',
];

// The class takes what the caller of the returned component passed, and adds what the factory did.
// It is built whole here, so the factory port below reads as its checks and one swap
function outletClass(
  factory: string,
  setup: BlockStatement,
  {
    template = SIMPLE_OUTLET_TEMPLATE,
    members = SIMPLE_OUTLET_MEMBERS,
    defaultInstance = true,
    delayedSetup = false,
  }: {
    template?: string;
    members?: string[];
    defaultInstance?: boolean;
    delayedSetup?: boolean;
  } = {},
) {
  const name = `${factory.charAt(0).toUpperCase()}${factory.slice(1)}`;
  const instanceLine = defaultInstance
    ? [
        '  // The wrapped component, where the ref React forwarded went',
        '  get instance(): unknown { return this.outlet?.componentInstance; }',
      ]
    : [];
  const component = parsedClass([
    ...(delayedSetup
      ? [
          '@Component({',
          `  selector: '${name}',`,
          '  standalone: true,',
          "  template: '',",
          '})',
        ]
      : decorator(name, ANGULAR_API.componentOutlet, template)),
    `class ${name} {`,
    '  @Input() component: Type<unknown> | null = null;',
    ...members.map(line => `  ${line}`),
    ...(delayedSetup
      ? [
          '  private readonly injector = inject(Injector);',
          `  protected added!: ReturnType<this['${SETUP}']>;`,
          `  ngOnInit() { this.added = runInInjectionContext(this.injector, () => this.${SETUP}()) as typeof this.added; }`,
        ]
      : [`  protected readonly added = this.${SETUP}();`]),
    ...instanceLine,
    '}',
  ]);
  component.body.body.push(
    t.classMethod('method', t.identifier(SETUP), [], setup),
  );
  return { name, component };
}

function finishOutlet(
  fn: NodePath<FunctionDeclaration>,
  setup: BlockStatement,
  apis: Set<IAngularApi>,
  options: {
    hasRef: boolean;
    template?: string;
    members?: string[];
    defaultInstance?: boolean;
    delayedSetup?: boolean;
    typeParameters?: FunctionDeclaration['typeParameters'];
  },
) {
  const declared =
    fn.node.id?.name ?? refuse('a component factory without a name');
  const { name, component } = outletClass(declared, setup, options);
  const program = fn.scope.getProgramParent().path;
  for (const statement of program.isProgram() ? program.node.body : []) {
    if (
      t.isExportDefaultDeclaration(statement) &&
      t.isIdentifier(statement.declaration, { name: declared })
    )
      statement.declaration.name = name;
  }
  if (options.typeParameters) component.typeParameters = options.typeParameters;
  fn.replaceWith(component);
  for (const api of [
    ANGULAR_API.component,
    ANGULAR_API.input,
    ANGULAR_API.componentType,
  ])
    apis.add(api);
  if (!options.delayedSetup)
    apis.add(ANGULAR_API.viewChild).add(ANGULAR_API.componentOutlet);
  if (options.delayedSetup)
    apis
      .add(ANGULAR_API.inject)
      .add(ANGULAR_API.injector)
      .add(ANGULAR_API.runInInjectionContext);
  const renamed = `exported as \`${name}\`, which takes the wrapped class as \`[component]\``;
  return options.hasRef
    ? [renamed, 'a caller reaches the wrapped component as `instance`']
    : [renamed];
}

function angularText(
  fn: NodePath<FunctionDeclaration>,
  local: ITextFactory,
  rules: IHookRules,
) {
  defineText(local, rules, { hasReactiveProps: false });
  const result = fn.node.returnType;
  const type = t.isTSTypeAnnotation(result) ? result.typeAnnotation : undefined;
  if (t.isTSTypeReference(type) && t.isIdentifier(type.typeName)) {
    const name = type.typeName.name;
    fn.scope.getProgramParent().path.traverse({
      TSTypeAliasDeclaration(path) {
        if (path.node.id.name !== name || !path.scope.path.isProgram()) return;
        const signature = path.node.typeAnnotation;
        const parts = t.isTSIntersectionType(signature)
          ? signature.types
          : [signature];
        for (const part of parts) {
          if (
            !t.isTSImportType(part) ||
            !t.isIdentifier(part.qualifier, { name: ANGULAR_API.componentType })
          )
            continue;
          const [partial] = part.typeParameters?.params ?? [];
          if (!t.isTSTypeReference(partial) || !partial.typeParameters)
            continue;
          const query = t.tsTypeQuery(
            t.identifier(PORT_RUNTIME.textComponent),
            partial.typeParameters,
          );
          const output = t.tsTypeReference(
            t.identifier('ReturnType'),
            t.tsTypeParameterInstantiation([query]),
          );
          if (t.isTSIntersectionType(signature))
            signature.types[parts.indexOf(part)] = output;
          else path.node.typeAnnotation = output;
        }
      },
    });
  }
  return ['Для `NgComponentOutlet` используйте `component` и `inputs(props)`'];
}

function portHeadlessFactory(
  fn: NodePath<FunctionDeclaration>,
  wrapper: ReturnType<typeof factoryParts>['wrapper'],
  rules: IHookRules,
  apis: Set<IAngularApi>,
) {
  const { inner, body, refName, props, returned } = wrapper;
  if (!props) return refuse('a headless factory without props');
  if (
    !props.typeAnnotation &&
    returned.isCallExpression() &&
    t.isTSTypeParameterInstantiation(returned.node.typeParameters)
  ) {
    const type = returned.node.typeParameters.params[1];
    if (type)
      props.typeAnnotation = t.tsTypeAnnotation(t.cloneNode(type, true));
  }
  const handle = declareHandle(
    inner,
    body,
    { refName },
    { rules, handOut: () => [], isKept: true },
  );
  soleReturn(body).replaceWith(
    t.returnStatement(
      t.objectExpression(
        handle
          ? [
              t.objectProperty(
                t.identifier('handle'),
                t.identifier(handle.name),
              ),
            ]
          : [],
      ),
    ),
  );
  deriveFactoryPrefix(wrapper, props, rules);
  rewriteComponentHooks(body, rules);
  const inputs = factoryInputs(fn, props, 0);
  rules.runtime.add(PORT_RUNTIME.createState);
  return finishOutlet(fn, body.node, apis, {
    hasRef: refName !== null,
    template: '',
    members: [
      ...inputs,
      ...(handle
        ? ['get instance() { return this.added?.handle ?? null; }']
        : []),
    ],
    defaultInstance: false,
    delayedSetup: true,
    typeParameters: fn.node.typeParameters ?? undefined,
  });
}
export function portAngularFactory(
  fn: NodePath<FunctionDeclaration>,
  rules: IHookRules,
  apis: Set<IAngularApi>,
) {
  const wrapper = factoryComponent(fn, rules, argument =>
    assignedComponent(argument, fn),
  );
  if (t.isNullLiteral(soleReturn(wrapper.body).node.argument))
    return portHeadlessFactory(fn, wrapper, rules, apis);
  const parts = factoryParts(fn, rules, { allowsChildren: true });
  const { element } = parts.view;
  if (element.children.length) {
    const { template, members, ref, defaultInstance, typeParameters } =
      portFactoryChildren(fn, parts, rules, apis);
    for (const step of fn.get('body').get('body'))
      if (isDisplayNameBlock(step.node)) step.remove();
    return finishOutlet(fn, parts.wrapper.body.node, apis, {
      hasRef: ref !== null,
      template,
      members,
      defaultInstance,
      typeParameters,
    });
  }
  if (parts.local) return angularText(fn, parts.local, rules);
  return angularWrapper(fn, parts, rules, apis);
}

// Параметры фабрики отдельно, чтобы проверки `angularWrapper` оставались читаемыми
function factoryArgumentInputs(
  fn: NodePath<FunctionDeclaration>,
  body: NodePath<BlockStatement>,
): string[] {
  const owner = body.scope.generateUidIdentifier('factory');
  const inputs = fn.node.params.slice(1).map(param => {
    const id = t.isAssignmentPattern(param) ? param.left : param;
    if (!t.isIdentifier(id))
      return refuse('a factory with a destructured parameter');
    const type = t.isTSTypeAnnotation(id.typeAnnotation)
      ? printCode(id.typeAnnotation.typeAnnotation)
      : 'unknown';
    const initial = t.isAssignmentPattern(param)
      ? ` = ${printCode(param.right)}`
      : '';
    replaceReads(fn.scope, id.name, () =>
      t.memberExpression(t.cloneNode(owner), t.identifier(id.name)),
    );
    return `@Input() ${id.name}${initial ? '' : '!'}: ${type}${initial};`;
  });
  if (inputs.length)
    body.unshiftContainer(
      'body',
      t.variableDeclaration('const', [
        t.variableDeclarator(owner, t.thisExpression()),
      ]),
    );
  return inputs;
}
// Только обёртка получает компонент от вызывающего кода, поэтому проверяем его здесь
function angularWrapper(
  fn: NodePath<FunctionDeclaration>,
  { wrapper, view }: ReturnType<typeof factoryParts>,
  rules: IHookRules,
  apis: Set<IAngularApi>,
) {
  const { inner, props, refName, body } = wrapper;
  const { innerReturn, element, tagName } = view;
  const [wrapped] = fn.node.params;
  const isWrapper = t.isIdentifier(wrapped, { name: tagName });
  if (!isWrapper)
    refuse('a factory that renders another component than the one it takes');
  const propsName = props?.name ?? '';
  const ref = stripRefAttr(element);
  const [first] = element.openingElement.attributes;
  const isHandedOn =
    t.isJSXSpreadAttribute(first) &&
    t.isIdentifier(first.argument, { name: propsName });
  if (!isHandedOn)
    refuse('Angular needs a factory that hands its props on first');
  // `<Wrapped {...props} a={x}>` as `{ a: x }`: the caller's props come first, ours override them
  const added = t.objectExpression(renderProps(element, refName).slice(1));
  refuseLostRef(element, refName, propsName);
  const values = rules.reactivity.derive(t.arrowFunctionExpression([], added));
  const localRef = ref === refName ? null : ref;
  const handle = declareHandle(
    inner,
    body,
    { refName },
    {
      rules,
      handOut: () => [],
      isKept: true,
    },
  );
  if (Boolean(localRef) !== Boolean(handle))
    refuse('a factory handle without a local component ref');
  const result =
    handle && localRef
      ? t.objectExpression([
          t.objectProperty(t.identifier('values'), values),
          t.objectProperty(t.identifier('ref'), t.identifier(localRef)),
          t.objectProperty(t.identifier('handle'), t.identifier(handle.name)),
        ])
      : values;
  innerReturn.replaceWith(t.returnStatement(result));
  inner.scope.crawl();
  if (inner.scope.getBinding(propsName)?.referencePaths.length)
    refuse('a factory that reads its props');
  rewriteComponentHooks(body, rules);
  const inputs = factoryArgumentInputs(fn, body);
  const members =
    handle && localRef
      ? [
          ...inputs,
          '@Input() inputs?: Record<string, unknown>;',
          '@ViewChild(NgComponentOutlet) private outlet?: NgComponentOutlet<unknown>;',
          'outletInputs(): Record<string, unknown> { return { ...this.inputs, ...this.added.values() }; }',
          'private syncRef(target: { current: unknown }) { target.current = this.outlet?.componentInstance ?? null; }',
          'ngDoCheck() { this.syncRef(this.added.ref); }',
          'ngOnDestroy() { this.added.ref.current = null; }',
          'get instance() { this.syncRef(this.added.ref); return this.added.handle; }',
        ]
      : [...inputs, ...SIMPLE_OUTLET_MEMBERS];
  return finishOutlet(fn, body.node, apis, {
    hasRef: refName !== null,
    members,
    defaultInstance: !handle,
  });
}
