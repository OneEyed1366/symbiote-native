// React hooks as Angular signals: a state stays `[value, setter]`, every read of it is a call
import { babelTypes as t } from '../../source-graph.ts';
import { apiCall } from '../codegen.ts';
import { frameworkImportLines } from '../module-imports.ts';
import { pairReactivity } from '../pair-reactivity.ts';
import { PORT_RUNTIME } from '../vue-sfc/hooks.ts';
import type { IPortRuntime, IReactivity } from '../vue-sfc/hooks.ts';

export const ANGULAR_API = {
  computed: 'computed',
  signal: 'Signal',
  component: 'Component',
  input: 'Input',
  noErrorsSchema: 'NO_ERRORS_SCHEMA',
  contentChild: 'ContentChild',
  templateRef: 'TemplateRef',
  inject: 'inject',
  forwardRef: 'forwardRef',
  viewChild: 'ViewChild',
  componentType: 'Type',
  // A ported component hands its native view one bag of props through this directive
  hostProps: 'SymbioteHostPropsDirective',
  templateOutlet: 'NgTemplateOutlet',
  componentOutlet: 'NgComponentOutlet',
} as const;
export type IAngularApi = (typeof ANGULAR_API)[keyof typeof ANGULAR_API];

const ANGULAR_CORE = '@angular/core';
// The names another package than `@angular/core` exports
const OTHER_MODULES: Partial<Record<IAngularApi, string>> = {
  [ANGULAR_API.hostProps]: '@symbiote-native/angular',
  [ANGULAR_API.templateOutlet]: '@angular/common',
  [ANGULAR_API.componentOutlet]: '@angular/common',
};
const TYPE_APIS: ReadonlySet<IAngularApi> = new Set([ANGULAR_API.signal, ANGULAR_API.componentType]);

export function angularReactivity(apis: Set<IAngularApi>, runtime: Set<IPortRuntime>): IReactivity {
  return pairReactivity({
    // A signal is no `[value, setter]` pair, so the copied helper hands React's
    stateCall: (start) => {
      runtime.add(PORT_RUNTIME.createState);
      return t.callExpression(t.identifier(PORT_RUNTIME.createState), start);
    },
    derive: (getter) => apiCall<IAngularApi>(apis, ANGULAR_API.computed, [getter]),
    derivedTypeName: () => {
      apis.add(ANGULAR_API.signal);
      return ANGULAR_API.signal;
    },
    hasEffectHelper: false,
    hasContextConsumer: false,
  });
}

export function angularImportLines(apis: ReadonlySet<IAngularApi>): string[] {
  const byModule = new Map<string, IAngularApi[]>();
  for (const api of apis) {
    const source = OTHER_MODULES[api] ?? ANGULAR_CORE;
    byModule.set(source, [...(byModule.get(source) ?? []), api]);
  }
  return [...byModule].flatMap(([source, names]) => frameworkImportLines(names, TYPE_APIS, source));
}
