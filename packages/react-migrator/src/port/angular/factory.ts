// A component made at run time in React, as a static class: AOT compiles no class later
import type { NodePath } from '@babel/traverse';
import type {
  BlockStatement,
  ClassDeclaration,
  FunctionDeclaration,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { refuse } from '../ledger.ts';
import {
  defineText,
  factoryParts,
  type ITextFactory,
} from '../named-factory.ts';
import { isDisplayNameBlock } from '../react-shapes.ts';
import { PORT_RUNTIME } from '../vue-sfc/runtime-names.ts';
import { refuseLostRef, renderProps } from '../vue-sfc/factory.ts';
import { rewriteComponentHooks } from '../vue-sfc/hooks.ts';
import type { IHookRules } from '../vue-sfc/hooks.ts';
import { portFactoryChildren } from './factory-children.ts';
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
  }: {
    template?: string;
    members?: string[];
    defaultInstance?: boolean;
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
    ...decorator(name, ANGULAR_API.componentOutlet, template),
    `class ${name} {`,
    '  @Input() component: Type<unknown> | null = null;',
    ...members.map(line => `  ${line}`),
    `  protected readonly added = this.${SETUP}();`,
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
    typeParameters?: FunctionDeclaration['typeParameters'];
  },
) {
  const declared =
    fn.node.id?.name ?? refuse('a component factory without a name');
  const { name, component } = outletClass(declared, setup, options);
  if (options.typeParameters) component.typeParameters = options.typeParameters;
  fn.replaceWith(component);
  const own = [ANGULAR_API.component, ANGULAR_API.input, ANGULAR_API.viewChild];
  for (const api of [
    ...own,
    ANGULAR_API.componentType,
    ANGULAR_API.componentOutlet,
  ])
    apis.add(api);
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

export function portAngularFactory(
  fn: NodePath<FunctionDeclaration>,
  rules: IHookRules,
  apis: Set<IAngularApi>,
) {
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

// Только обёртка получает компонент от вызывающего кода, поэтому проверяем его здесь
function angularWrapper(
  fn: NodePath<FunctionDeclaration>,
  { wrapper, view }: ReturnType<typeof factoryParts>,
  rules: IHookRules,
  apis: Set<IAngularApi>,
) {
  const { inner, props, refName, body } = wrapper;
  const { innerReturn, element, tagName } = view;
  const [wrapped, ...others] = fn.node.params;
  const isWrapper =
    others.length === 0 && t.isIdentifier(wrapped, { name: tagName });
  if (!isWrapper)
    refuse('a factory that renders another component than the one it takes');
  const propsName = props?.name ?? '';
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
  innerReturn.replaceWith(t.returnStatement(values));
  inner.scope.crawl();
  if (inner.scope.getBinding(propsName)?.referencePaths.length)
    refuse('a factory that reads its props');
  rewriteComponentHooks(body, rules);
  return finishOutlet(fn, body.node, apis, { hasRef: refName !== null });
}
