// The runtime packages a port imports its helpers from
import type { Program } from '@babel/types';
import { projectFlowBase } from '../flow-native-props.ts';
import { ENGINE } from '../oracle/runtime-mock.ts';
import { isCodegenModule } from './native-prop-types.ts';
import { PORT_TARGET } from './targets.ts';
import type { IPortTarget } from './targets.ts';
import { PORT_RUNTIME } from './vue-sfc/hooks.ts';
import type { IPortRuntime } from './vue-sfc/hooks.ts';

export function addFlowRuntime(
  file: string,
  program: Program,
  runtime: Set<IPortRuntime>,
) {
  if (
    file.endsWith('.js') &&
    isCodegenModule(program) &&
    projectFlowBase(program)
  ) {
    runtime.add(PORT_RUNTIME.viewProps);
  }
}

const ENGINE_PORT_RUNTIME = `${ENGINE}/port-runtime`;

const ADAPTER_PORT_RUNTIME: Partial<Record<IPortTarget, string>> = {
  [PORT_TARGET.vueSfc]: '@symbiote-native/vue/port-runtime',
  [PORT_TARGET.vueTsx]: '@symbiote-native/vue/port-runtime',
  [PORT_TARGET.svelte]: '@symbiote-native/svelte/port-runtime',
  [PORT_TARGET.angular]: '@symbiote-native/angular/port-runtime',
  [PORT_TARGET.solid]: '@symbiote-native/solid/port-runtime',
};

const ENGINE_ONLY_RUNTIME: ReadonlySet<IPortRuntime> = new Set([
  PORT_RUNTIME.viewProps,
  PORT_RUNTIME.setter,
  PORT_RUNTIME.id,
  PORT_RUNTIME.portedComponent,
  PORT_RUNTIME.drawData,
]);

// Vue overrides React's child helpers over VNodes; other targets share the engine's
const VUE_OVERRIDDEN_RUNTIME: ReadonlySet<IPortRuntime> = new Set([
  PORT_RUNTIME.children,
  PORT_RUNTIME.cloneElement,
  PORT_RUNTIME.isValidElement,
]);

export function runtimeModuleOf(
  name: IPortRuntime,
  target: IPortTarget,
): string {
  if (ENGINE_ONLY_RUNTIME.has(name)) return ENGINE_PORT_RUNTIME;
  if (VUE_OVERRIDDEN_RUNTIME.has(name)) {
    const isVue =
      target === PORT_TARGET.vueSfc || target === PORT_TARGET.vueTsx;
    return isVue ? '@symbiote-native/vue/port-runtime' : ENGINE_PORT_RUNTIME;
  }
  const adapterRuntime = ADAPTER_PORT_RUNTIME[target];
  if (adapterRuntime === undefined) {
    throw new Error(
      `No port-runtime package for target "${target}" (helper ${name})`,
    );
  }
  return adapterRuntime;
}

export { lowerLazyDrawer } from './vue-sfc/lazy-drawer.ts';

export function runtimeImportLines(
  runtime: ReadonlySet<IPortRuntime>,
  target: IPortTarget,
): string[] {
  return [...runtime].sort().map(name => {
    const binding =
      name === PORT_RUNTIME.viewProps ? `type IViewBase as ${name}` : name;
    return `import { ${binding} } from '${runtimeModuleOf(name, target)}';`;
  });
}
