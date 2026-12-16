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
import { PORT_RUNTIME } from '../vue-sfc/runtime-names.ts';
import { refuseLostRef, renderProps } from '../vue-sfc/factory.ts';
import { rewriteComponentHooks } from '../vue-sfc/hooks.ts';
import type { IHookRules } from '../vue-sfc/hooks.ts';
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

// The class takes what the caller of the returned component passed, and adds what the factory did.
// It is built whole here, so the factory port below reads as its checks and one swap
function outletClass(factory: string, setup: BlockStatement) {
  const name = `${factory.charAt(0).toUpperCase()}${factory.slice(1)}`;
  const outlet =
    '[ngComponentOutlet]="component" [ngComponentOutletInputs]="outletInputs()"';
  const component = parsedClass([
    ...decorator(
      name,
      ANGULAR_API.componentOutlet,
      `<ng-container ${outlet} />`,
    ),
    `class ${name} {`,
    '  @Input() component: Type<unknown> | null = null;',
    '  @Input() inputs?: Record<string, unknown>;',
    '  @ViewChild(NgComponentOutlet) private outlet?: NgComponentOutlet<unknown>;',
    `  private readonly added = this.${SETUP}();`,
    '  // The wrapped component, where the ref React forwarded went',
    '  get instance(): unknown { return this.outlet?.componentInstance; }',
    '  outletInputs(): Record<string, unknown> { return { ...this.inputs, ...this.added() }; }',
    '}',
  ]);
  component.body.body.push(
    t.classMethod('method', t.identifier(SETUP), [], setup),
  );
  return { name, component };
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
  const parts = factoryParts(fn, rules);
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
  const declared =
    fn.node.id?.name ?? refuse('a component factory without a name');
  const { name, component } = outletClass(declared, body.node);
  fn.replaceWith(component);
  const own = [ANGULAR_API.component, ANGULAR_API.input, ANGULAR_API.viewChild];
  for (const api of [
    ...own,
    ANGULAR_API.componentType,
    ANGULAR_API.componentOutlet,
  ])
    apis.add(api);
  const renamed = `exported as \`${name}\`, which takes the wrapped class as \`[component]\``;
  return refName === null
    ? [renamed]
    : [renamed, 'a caller reaches the wrapped component as `instance`'];
}
