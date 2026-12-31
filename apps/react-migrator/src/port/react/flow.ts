import { parseSource } from '../../source-graph.ts';
import type { IModuleFile } from '../module-imports.ts';
import type { IReactBindings } from '../react-shapes.ts';
import { rootNativeTypes } from '../react-types.ts';
import { addFlowRuntime, runtimeImportLines } from '../runtime-files.ts';
import type { IPortRuntime } from '../vue-sfc/hooks.ts';
import { typeFlowChildren } from './flow-children.ts';
import { flowComponents } from './flow-components.ts';
import { lowerFlowHooks } from './flow-hooks.ts';

// Kept apart so the JSX visitor receives the same component shape from Flow and TS
export function prepareFlowViews(
  program: IModuleFile['program'],
  react: IReactBindings,
): void {
  if (!program.node.extra?.fromFlow) return;
  rootNativeTypes(program);
  typeFlowChildren(program, react);
  flowComponents(program, react);
  lowerFlowHooks(program, react);
}

export function projectFlowViewImports({
  file,
  program,
  state,
  outPath,
}: IModuleFile): Set<IPortRuntime> {
  const runtime = new Set<IPortRuntime>();
  addFlowRuntime(file, program.node, runtime);
  const imports = runtimeImportLines(runtime, outPath, state.target);
  if (imports.length) {
    const { body } = parseSource(imports.join('\n'), 'runtime.ts').program;
    program.node.body.unshift(...body);
  }
  return runtime;
}
