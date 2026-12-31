// React hooks as Solid primitives: a state stays `[value, setter]`, every read of it is a call
import { babelTypes as t } from '../../source-graph.ts';
import { apiCall, importedType } from '../codegen.ts';
import { frameworkImportLines } from '../module-imports.ts';
import { copiedStateCall, pairReactivity } from '../pair-reactivity.ts';
import { GUARDED_GETTER } from '../vue-sfc/early-returns.ts';
import type { IPortRuntime, IReactivity } from '../vue-sfc/hooks.ts';

export const SOLID_MODULE = 'solid-js';
export const SOLID_API = {
  createSignal: 'createSignal',
  onCleanup: 'onCleanup',
  createMemo: 'createMemo',
  splitProps: 'splitProps',
  accessor: 'Accessor',
  component: 'Component',
  ref: 'Ref',
  jsx: 'JSX',
} as const;
export type ISolidApi = (typeof SOLID_API)[keyof typeof SOLID_API];

export const solidRefType: NonNullable<IReactivity['hostRefType']> = host =>
  importedType(SOLID_MODULE, SOLID_API.ref, host);

const TYPE_APIS: ReadonlySet<ISolidApi> = new Set([
  SOLID_API.accessor,
  SOLID_API.component,
  SOLID_API.ref,
  SOLID_API.jsx,
]);

// React's setter takes a value or an updater and skips an equal value, as Solid's does
export function solidReactivity(
  apis: Set<ISolidApi>,
  runtime: Set<IPortRuntime>,
): IReactivity {
  return {
    ...pairReactivity({
      stateCall: (start, isOpenType) => {
        if (!isOpenType)
          return apiCall<ISolidApi>(apis, SOLID_API.createSignal, start);
        // Solid's setter takes no value its type cannot tell from an updater
        return copiedStateCall(runtime, start);
      },
      // `createMemo` runs at once, so a value behind a guard stays a plain function
      derive: getter => {
        if (getter.extra?.[GUARDED_GETTER] === true) return getter;
        if (
          t.isArrowFunctionExpression(getter) &&
          t.isTSTypeAnnotation(getter.returnType) &&
          t.isExpression(getter.body)
        ) {
          getter.body = t.tsSatisfiesExpression(
            getter.body,
            t.cloneNode(getter.returnType.typeAnnotation, true),
          );
        }
        return apiCall<ISolidApi>(apis, SOLID_API.createMemo, [getter]);
      },
      derivedTypeName: () => {
        apis.add(SOLID_API.accessor);
        return SOLID_API.accessor;
      },
      elementType: () => {
        apis.add(SOLID_API.jsx);
        return t.tsTypeReference(
          t.tsQualifiedName(
            t.identifier(SOLID_API.jsx),
            t.identifier('Element'),
          ),
        );
      },
      componentType: props =>
        importedType(SOLID_MODULE, SOLID_API.component, props),
      hostRefType: solidRefType,
      hasContextConsumer: true,
      isChildrenProp: true,
      hasChildRegistry: true,
      hasChildReads: true,
      hasTypedElements: true,
      hostAdapter: '@symbiote-native/solid',
    }),
    isRefProp: true,
  };
}

export function solidImportLines(apis: ReadonlySet<ISolidApi>): string[] {
  const primitives = [...apis].filter(name => name !== SOLID_API.jsx);
  const lines = frameworkImportLines(primitives, TYPE_APIS, SOLID_MODULE);
  if (apis.has(SOLID_API.jsx))
    lines.push(
      "import type { JSX } from '@symbiote-native/solid/jsx-runtime';",
    );
  return lines;
}
