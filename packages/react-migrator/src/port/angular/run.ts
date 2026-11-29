// What the Angular target does with a parsed file: signals, `inject*` names, static classes
import type { IPortRuntime } from '../vue-sfc/hooks.ts';
import type { ITargetRun } from '../vue-sfc/statements.ts';
import { portAngularComponent } from './component.ts';
import { portAngularConsumer, portAngularFactory } from './factory.ts';
import { renameHooks } from './hook-names.ts';
import { angularImportLines, angularReactivity } from './reactivity.ts';
import type { IAngularApi } from './reactivity.ts';

export function angularRun(): ITargetRun {
  const apis = new Set<IAngularApi>();
  const runtime = new Set<IPortRuntime>();
  return {
    moduleApis: new Set(),
    runtime,
    reactivity: angularReactivity(apis, runtime),
    portFactory: (fn, rules) => portAngularFactory(fn, rules, apis),
    portConsumer: (name, context) => portAngularConsumer(name, context, apis),
    importLines: () => angularImportLines(apis),
    print: (input) => portAngularComponent(input, apis),
    renameHooks,
  };
}
