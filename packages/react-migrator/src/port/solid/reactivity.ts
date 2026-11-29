// React hooks as Solid primitives: a state stays `[value, setter]`, every read of it is a call
import { apiCall } from '../codegen.ts';
import { frameworkImportLines } from '../module-imports.ts';
import { pairReactivity } from '../pair-reactivity.ts';
import type { IReactivity } from '../vue-sfc/hooks.ts';

export const SOLID_MODULE = 'solid-js';
export const SOLID_API = {
  createSignal: 'createSignal',
  createMemo: 'createMemo',
  splitProps: 'splitProps',
  accessor: 'Accessor',
  component: 'Component',
  ref: 'Ref',
} as const;
export type ISolidApi = (typeof SOLID_API)[keyof typeof SOLID_API];

const TYPE_APIS: ReadonlySet<ISolidApi> = new Set([SOLID_API.accessor, SOLID_API.component, SOLID_API.ref]);

// React's setter takes a value or an updater and skips an equal value, as Solid's does
export function solidReactivity(apis: Set<ISolidApi>): IReactivity {
  return pairReactivity({
    stateCall: (start) => apiCall<ISolidApi>(apis, SOLID_API.createSignal, start),
    derive: (getter) => apiCall<ISolidApi>(apis, SOLID_API.createMemo, [getter]),
    derivedTypeName: () => {
      apis.add(SOLID_API.accessor);
      return SOLID_API.accessor;
    },
    hasEffectHelper: true,
    hasContextConsumer: true,
  });
}

export const solidImportLines = (apis: ReadonlySet<ISolidApi>): string[] =>
  frameworkImportLines(apis, TYPE_APIS, SOLID_MODULE);
