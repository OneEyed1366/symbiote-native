// What the Angular target does with a parsed file: signals, `inject*` names, static classes
import { apiRun } from '../api-run.ts';
import { inlineMarkupLocals } from '../vue-sfc/markup-locals.ts';
import type { ITargetRun } from '../vue-sfc/statements.ts';
import { portAngularComponent } from './component.ts';
import { portKeptComponent } from './emit-kept-component.ts';
import { portAngularConsumer, portAngularFactory } from './factory.ts';
import { renameHooks } from './hook-names.ts';
import { angularImportLines, angularReactivity } from './reactivity.ts';

export function angularRun(): ITargetRun {
  const { apis, run } = apiRun({
    reactivity: angularReactivity,
    factory: portAngularFactory,
    importLines: angularImportLines,
    // Markup a local holds is written where it is drawn, before the component is read
    component: (site, componentApis) => {
      inlineMarkupLocals(site.fn, site.rules.react);
      return portAngularComponent(site, componentApis);
    },
  });
  return {
    ...run,
    portConsumer: (name, context) => portAngularConsumer(name, context, apis),
    portKept: parts => portKeptComponent(parts, apis),
    renameHooks,
  };
}
