// What differs per target once a file is parsed: reactivity, the factory port, the component port
import { angularRun } from './angular/run.ts';
import { portSolidComponent } from './solid/component.ts';
import { portSolidFactory } from './solid/factory.ts';
import { solidImportLines, solidReactivity } from './solid/reactivity.ts';
import type { ISolidApi } from './solid/reactivity.ts';
import { svelteSfcDialect } from './svelte/dialect.ts';
import { portSvelteFactory } from './svelte/factory.ts';
import { svelteImportLines, svelteReactivity } from './svelte/reactivity.ts';
import type { ISvelteApi } from './svelte/reactivity.ts';
import { PORT_TARGET } from './targets.ts';
import type { IPortTarget } from './targets.ts';
import type { ISfcDialect } from './vue-sfc/component.ts';
import { vueSfcDialect } from './vue-sfc/dialect.ts';
import { portComponentFactory } from './vue-sfc/factory.ts';
import { vueReactivity } from './vue-sfc/hooks.ts';
import type { IVueApi } from './vue-sfc/hooks.ts';
import type { ITargetRun } from './vue-sfc/statements.ts';
import { portTsxComponent } from './vue-tsx/component.ts';
import type { ITsxPrinter } from './vue-tsx/component.ts';


// The dialect a single-file target spells its components in, fresh for each component
export function sfcDialect(target: IPortTarget): ISfcDialect {
  return target === PORT_TARGET.svelte ? svelteSfcDialect() : vueSfcDialect();
}

// `print` null: the target moves each component to a file of its own
function vueRun(print: ITsxPrinter | null): ITargetRun {
  const moduleApis = new Set<IVueApi>();
  return {
    moduleApis,
    reactivity: vueReactivity(moduleApis),
    portFactory: portComponentFactory,
    importLines: () => [],
    print,
  };
}

function solidRun(): ITargetRun {
  const apis = new Set<ISolidApi>();
  return {
    moduleApis: new Set(),
    reactivity: solidReactivity(apis),
    portFactory: (fn, rules) => portSolidFactory(fn, rules, apis),
    importLines: () => solidImportLines(apis),
    print: (input) => portSolidComponent(input, apis),
  };
}

function svelteRun(): ITargetRun {
  const apis = new Set<ISvelteApi>();
  return {
    moduleApis: new Set(),
    reactivity: svelteReactivity({ hasRunes: false }),
    portFactory: (fn, rules) => portSvelteFactory(fn, rules, apis),
    importLines: () => svelteImportLines(apis),
    print: null,
  };
}

export function targetRun(target: IPortTarget): ITargetRun {
  switch (target) {
    case PORT_TARGET.vueSfc:
      return vueRun(null);
    case PORT_TARGET.vueTsx:
      return vueRun(portTsxComponent);
    case PORT_TARGET.solid:
      return solidRun();
    case PORT_TARGET.svelte:
      return svelteRun();
    case PORT_TARGET.angular:
      return angularRun();
    case PORT_TARGET.react:
      throw new Error('a React port keeps upstream code, no printer rewrites it');
  }
}
