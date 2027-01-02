// What differs per target once a file is parsed: reactivity, the factory port, the component port
import type { NodePath } from '@babel/traverse';
import type { Node, Program } from '@babel/types';
import { lowerAngularContextProviders } from './angular/context-provider.ts';
import { alignAngularNativeCommandRefs } from './angular/native-command-refs.ts';
import { angularRun } from './angular/run.ts';
import { solidRun } from './solid/run.ts';
import { svelteSfcDialect } from './svelte/dialect.ts';
import { portSvelteFactory } from './svelte/factory.ts';
import { svelteImportLines, svelteReactivity } from './svelte/reactivity.ts';
import type { ISvelteApi } from './svelte/reactivity.ts';
import { PORT_TARGET } from './targets.ts';
import type { IPortTarget } from './targets.ts';
import type { ISfcDialect } from './vue-sfc/component.ts';
import { vueSfcDialect } from './vue-sfc/dialect.ts';
import { portVueFactory } from './vue-sfc/text-factory.ts';
import { vueReactivity } from './vue-sfc/reactivity.ts';
import type { IVueApi } from './vue-sfc/hooks.ts';
import type { IFileRun, ITargetRun } from './vue-sfc/statements.ts';
import {
  babelTypes as t,
  createFileReader,
  type IReadFile,
} from '../source-graph.ts';
import { portTsxComponent } from './vue-tsx/component.ts';
import type { ITsxPrinter } from './vue-tsx/component.ts';

// Проверяем чтения отдельно, т.к. даже параметр типа `{}` может попасть в spread
function ignoresProps({ fn }: IFileRun['components'][number]): boolean {
  const [first] = fn.node.params;
  if (!first) return true;
  if (!t.isIdentifier(first) && !t.isObjectPattern(first)) return false;
  const type = first.typeAnnotation;
  if (!t.isTSTypeAnnotation(type) || !t.isTSTypeLiteral(type.typeAnnotation))
    return false;
  if (type.typeAnnotation.members.length > 0) return false;
  return t.isObjectPattern(first)
    ? first.properties.length === 0
    : fn.scope.getBinding(first.name)?.referenced === false;
}

export function acceptIgnoredProps(
  { file, program, components }: IFileRun,
  target: IPortTarget,
): void {
  if (target === PORT_TARGET.vueSfc || target === PORT_TARGET.svelte) {
    const readFile = createFileReader();
    for (const { fn } of components)
      lowerAngularContextProviders(fn, file, readFile);
  }
  if (
    !program.node.extra?.fromFlow ||
    (target !== PORT_TARGET.solid && target !== PORT_TARGET.svelte)
  )
    return;
  for (const { fn } of components.filter(ignoresProps)) {
    const param = t.objectPattern([]);
    const args = t.tsTypeParameterInstantiation([
      t.tsStringKeyword(),
      t.tsUnknownKeyword(),
    ]);
    param.typeAnnotation = t.tsTypeAnnotation(
      t.tsTypeReference(t.identifier('Record'), args),
    );
    fn.node.params[0] = param;
  }
}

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
    portFactory: portVueFactory,
    importLines: () => [],
    print,
  };
}

function svelteRun(): ITargetRun {
  const apis = new Set<ISvelteApi>();
  let isRuneModule = false;
  return {
    moduleApis: new Set(),
    reactivity: svelteReactivity(() => {
      isRuneModule = true;
    }, apis),
    hasRunes: () => isRuneModule,
    portFactory: (fn, rules) => portSvelteFactory(fn, rules, apis),
    importLines: () => svelteImportLines(apis),
    print: null,
  };
}

const ANGULAR_ADAPTER = '@symbiote-native/angular';

function alignCommandHostRefs(
  program: NodePath<Program>,
  file: string,
  readFile: IReadFile,
  adapter: string,
): void {
  const existing = new Set<Node>();
  program.traverse({
    TSImportType(path) {
      if (path.node.argument.value === ANGULAR_ADAPTER) {
        existing.add(path.node);
      }
    },
  });
  alignAngularNativeCommandRefs(program, file, readFile);
  program.traverse({
    TSImportType(path) {
      if (
        !existing.has(path.node) &&
        path.node.argument.value === ANGULAR_ADAPTER &&
        t.isIdentifier(path.node.qualifier, { name: 'IHostInstance' })
      ) {
        path.node.argument = t.stringLiteral(adapter);
      }
    },
  });
}

function targetRunFor(
  target: IPortTarget,
  input: Pick<IFileRun, 'program' | 'react'>,
): ITargetRun {
  switch (target) {
    case PORT_TARGET.vueSfc:
      return vueRun(null);
    case PORT_TARGET.vueTsx:
      return vueRun(portTsxComponent);
    case PORT_TARGET.solid:
      return solidRun(input);
    case PORT_TARGET.svelte:
      return svelteRun();
    case PORT_TARGET.angular:
      return angularRun();
    case PORT_TARGET.react:
      throw new Error(
        'a React port keeps upstream code, no printer rewrites it',
      );
  }
}

export function targetRun(
  target: IPortTarget,
  input: Pick<IFileRun, 'program' | 'react'>,
): ITargetRun {
  const run = targetRunFor(target, input);
  const adapter = run.reactivity.hostAdapter;
  if (adapter === ANGULAR_ADAPTER) return run;
  const existingFactoryCalls = run.portFactoryCalls;
  const existingPrint = run.print;
  return {
    ...run,
    print: existingPrint
      ? site => {
          lowerAngularContextProviders(site.fn, site.file, site.readFile);
          return existingPrint(site);
        }
      : null,
    portFactoryCalls: (program, file, readFile) => {
      alignCommandHostRefs(program, file, readFile, adapter);
      existingFactoryCalls?.(program, file, readFile);
    },
  };
}
