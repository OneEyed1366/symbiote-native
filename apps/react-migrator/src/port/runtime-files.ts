// The copied helpers: where each lands in a port, and the import a ported file writes for it
import { PORT_TARGET } from './targets.ts';
import type { Program } from '@babel/types';
import { projectFlowBase } from '../flow-native-props.ts';
import { isCodegenModule } from './native-prop-types.ts';
import type { IPortTarget } from './targets.ts';
import { PORT_RUNTIME } from './vue-sfc/hooks.ts';
import type { IPortRuntime } from './vue-sfc/hooks.ts';
import { relativeSpecifier } from './vue-sfc/sfc-imports.ts';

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

// The module each copied helper lands in at the port's root; its extension is the target's own
export const RUNTIME_FILE: Readonly<Record<IPortRuntime, string>> = {
  ViewProps: 'view-props',
  createContextBridge: 'context-bridge',
  runEffect: 'effect',
  mountHandle: 'native-handle',
  bindHostRefProp: 'host-ref-prop',
  forwardHostRefProp: 'host-ref-prop',
  NativeView: 'native-view',
  DrawerLayout: 'drawer-layout',
  mergeProps: 'merge-props',
  createState: 'create-state',
  createSetter: 'create-setter',
  createId: 'create-id',
  PortedElement: 'ported-element',
  PortedHeadless: 'ported-headless',
  PortedChild: 'ported-props',
  childElements: 'ported-props',
  asChild: 'ported-props',
  hostInstance: 'host-instance',
  committedRef: 'host-instance',
  PortedComponent: 'ported-component',
  keptElement: 'kept-element',
  textComponent: 'text-component',
  KeptComponent: 'kept-component',
  drawData: 'ported-component',
  shownValue: 'drawn-descriptor',
  DrawNode: 'draw-node',
  pageSnippet: 'draw-node',
  Children: 'children',
  cloneElement: 'children',
  isValidElement: 'children',
};

const SVELTE_RUNE_HELPERS: ReadonlySet<IPortRuntime> = new Set([
  PORT_RUNTIME.effect,
  PORT_RUNTIME.mountHandle,
  PORT_RUNTIME.asChild,
  PORT_RUNTIME.childElements,
]);

// Svelte helpers with runes compile only under a `.svelte.ts` name
export function runtimeFileOf(name: IPortRuntime, target: IPortTarget): string {
  const isRuneHelper =
    target === PORT_TARGET.svelte && SVELTE_RUNE_HELPERS.has(name);
  return isRuneHelper ? `${RUNTIME_FILE[name]}.svelte` : RUNTIME_FILE[name];
}

export { lowerLazyDrawer } from './vue-sfc/lazy-drawer.ts';

export function runtimeImportLines(
  runtime: ReadonlySet<IPortRuntime>,
  fromOut: string,
  target: IPortTarget,
): string[] {
  return [...runtime].sort().map(name => {
    const binding =
      name === PORT_RUNTIME.viewProps ? `type IViewBase as ${name}` : name;
    return `import { ${binding} } from '${relativeSpecifier(fromOut, runtimeFileOf(name, target))}';`;
  });
}
