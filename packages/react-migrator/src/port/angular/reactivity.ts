// React hooks as Angular signals: a state stays `[value, setter]`, every read of it is a call
import { babelTypes as t, someNode } from '../../source-graph.ts';
import { apiCall, drawnElementType, importedType } from '../codegen.ts';
import { frameworkImportLines } from '../module-imports.ts';
import { copiedStateCall, pairReactivity } from '../pair-reactivity.ts';
import type { IPortRuntime, IReactivity } from '../vue-sfc/hooks.ts';

export const ANGULAR_API = {
  computed: 'computed',
  signal: 'Signal',
  writableSignal: 'signal',
  component: 'Component',
  input: 'Input',
  noErrorsSchema: 'NO_ERRORS_SCHEMA',
  contentChild: 'ContentChild',
  contentChildSignal: 'contentChild',
  templateRef: 'TemplateRef',
  inject: 'inject',
  injector: 'Injector',
  runInInjectionContext: 'runInInjectionContext',
  destroyRef: 'DestroyRef',
  forwardRef: 'forwardRef',
  viewChild: 'ViewChild',
  viewChildren: 'ViewChildren',
  contentChildren: 'contentChildren',
  elementRef: 'ElementRef as AngularElementRef',
  // Narrows what a query hands back to the engine's host instance
  hostInstance: 'hostInstance',
  componentType: 'Type',
  // A ported component hands its native view one bag of props through this directive
  hostProps: 'SymbioteHostPropsDirective',
  // The host primitives (`<view>`, `<text>`) a template writes by tag
  elements: 'SYMBIOTE_ELEMENTS',
  // Draws a view whose type is picked at run time
  descriptorOutlet: 'DescriptorOutlet',
  templateOutlet: 'NgTemplateOutlet',
  componentOutlet: 'NgComponentOutlet',
} as const;
export type IAngularApi = (typeof ANGULAR_API)[keyof typeof ANGULAR_API];

const ANGULAR_CORE = '@angular/core';
// The names another package than `@angular/core` exports
const OTHER_MODULES: Partial<Record<IAngularApi, string>> = {
  [ANGULAR_API.hostProps]: '@symbiote-native/angular',
  [ANGULAR_API.elements]: '@symbiote-native/angular',
  [ANGULAR_API.descriptorOutlet]: '@symbiote-native/angular',
  [ANGULAR_API.hostInstance]: '@symbiote-native/angular',
  [ANGULAR_API.templateOutlet]: '@angular/common',
  [ANGULAR_API.componentOutlet]: '@angular/common',
};
const TYPE_APIS: ReadonlySet<IAngularApi> = new Set([
  ANGULAR_API.signal,
  ANGULAR_API.componentType,
]);

export function angularReactivity(
  apis: Set<IAngularApi>,
  runtime: Set<IPortRuntime>,
): IReactivity {
  const elementType = () => {
    apis.add(ANGULAR_API.templateRef);
    const unknownArgument = t.tsTypeParameterInstantiation([
      t.tsUnknownKeyword(),
    ]);
    const template = t.tsTypeReference(
      t.identifier(ANGULAR_API.templateRef),
      unknownArgument,
    );
    return t.tsUnionType([template, drawnElementType()]);
  };
  return pairReactivity({
    // A signal is no `[value, setter]` pair, so the copied helper hands React's
    stateCall: start => copiedStateCall(runtime, start),
    derive: getter => {
      if (
        t.isArrowFunctionExpression(getter) &&
        t.isTSTypeAnnotation(getter.returnType) &&
        t.isExpression(getter.body)
      ) {
        let name = '_derivedValue';
        while (someNode(getter.body, node => t.isIdentifier(node, { name })))
          name += '_';
        const id = t.identifier(name);
        id.typeAnnotation = t.cloneNode(getter.returnType, true);
        getter.body = t.blockStatement([
          t.variableDeclaration('const', [
            t.variableDeclarator(id, getter.body),
          ]),
          t.returnStatement(t.identifier(name)),
        ]);
      }
      return apiCall<IAngularApi>(apis, ANGULAR_API.computed, [getter]);
    },
    derivedTypeName: () => {
      apis.add(ANGULAR_API.signal);
      return ANGULAR_API.signal;
    },
    elementType,
    childType: () =>
      t.tsUnionType([
        elementType(),
        t.tsArrayType(elementType()),
        t.tsUndefinedKeyword(),
      ]),
    componentType: props => {
      const partial = t.tsTypeReference(
        t.identifier('Partial'),
        t.tsTypeParameterInstantiation([props]),
      );
      return importedType(ANGULAR_CORE, ANGULAR_API.componentType, partial);
    },
    hasContextConsumer: false,
    isChildrenProp: false,
    hasChildRegistry: true,
    hasChildReads: true,
    hasTypedElements: true,
    hostAdapter: '@symbiote-native/angular',
  });
}

export function angularImportLines(apis: ReadonlySet<IAngularApi>): string[] {
  const byModule = new Map<string, IAngularApi[]>();
  for (const api of apis) {
    const source = OTHER_MODULES[api] ?? ANGULAR_CORE;
    byModule.set(source, [...(byModule.get(source) ?? []), api]);
  }
  return [...byModule].flatMap(([source, names]) =>
    frameworkImportLines(names, TYPE_APIS, source),
  );
}
