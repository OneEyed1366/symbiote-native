// Solid and Angular wire one shape: each part notes the APIs it takes in one set per file
import type { IPortRuntime, IReactivity } from './vue-sfc/hooks.ts';
import type { ITargetRun } from './vue-sfc/statements.ts';
import type {
  ITsxComponentInput,
  ITsxPort,
  ITsxPrinter,
} from './vue-tsx/component.ts';

type IFactoryArgs = Parameters<ITargetRun['portFactory']>;
export type IFactoryPrinter = NonNullable<IFactoryArgs[2]> & {
  print: ITsxPrinter;
};

type IApiParts<TApi> = {
  reactivity: (apis: Set<TApi>, runtime: Set<IPortRuntime>) => IReactivity;
  factory: (
    fn: IFactoryArgs[0],
    rules: IFactoryArgs[1],
    apis: Set<TApi>,
    source?: IFactoryPrinter,
  ) => string[];
  importLines: (apis: ReadonlySet<TApi>) => string[];
  component: (input: ITsxComponentInput, apis: Set<TApi>) => ITsxPort;
};

// `apis` is handed back for a part only one of the targets has
export function apiRun<TApi>(parts: IApiParts<TApi>): {
  apis: Set<TApi>;
  run: ITargetRun;
} {
  const apis = new Set<TApi>();
  const runtime = new Set<IPortRuntime>();
  const print: ITsxPrinter = input => parts.component(input, apis);
  const run: ITargetRun = {
    moduleApis: new Set(),
    runtime,
    reactivity: parts.reactivity(apis, runtime),
    portFactory: (fn, rules, source) =>
      parts.factory(fn, rules, apis, source && { ...source, print }),
    importLines: () => parts.importLines(apis),
    print,
  };
  return { apis, run };
}
