// An interface naming a module's hooks must declare the boxed return type a target's
// composables hand back, otherwise the exported module object misses its interface
import type { NodePath } from '@babel/traverse';
import type { Program } from '@babel/types';
import { babelTypes as t, parseSource } from '../source-graph.ts';
import { printModule } from './codegen.ts';
import { prependImports } from './module-imports.ts';
import { derivedHookReturns } from './derived-hooks.ts';
import { PORT_TARGET } from './targets.ts';
import type { IPortTarget } from './targets.ts';
import { programOf } from './vue-sfc/statement-forms.ts';

type IModuleSource = { outPath: string; moduleCode: string | null };

const TYPE_IMPORTS: Partial<
  Record<IPortTarget, { name: string; line: string }>
> = {
  [PORT_TARGET.vueSfc]: {
    name: 'ComputedRef',
    line: "import type { ComputedRef } from '@vue/runtime-core';",
  },
  [PORT_TARGET.vueTsx]: {
    name: 'ComputedRef',
    line: "import type { ComputedRef } from '@vue/runtime-core';",
  },
  [PORT_TARGET.solid]: {
    name: 'Accessor',
    line: "import type { Accessor } from 'solid-js';",
  },
  [PORT_TARGET.angular]: {
    name: 'Signal',
    line: "import type { Signal } from '@angular/core';",
  },
};

export function alignHookInterfaceReturns(
  files: IModuleSource[],
  target: IPortTarget,
): void {
  try {
    if (derivedHookReturns.size === 0 || target === PORT_TARGET.react) return;
    for (const file of files) alignFile(file, target);
  } finally {
    derivedHookReturns.clear();
  }
}

function alignFile(file: IModuleSource, target: IPortTarget): void {
  if (!file.moduleCode || file.outPath.endsWith('.d.ts')) return;
  const ast = parseSource(file.moduleCode, file.outPath);
  const program: NodePath<Program> = programOf(ast);
  let changed = false;
  program.traverse({
    TSPropertySignature(path) {
      const { key, typeAnnotation } = path.node;
      if (!t.isIdentifier(key) || !t.isTSTypeAnnotation(typeAnnotation)) return;
      const wrap = derivedHookReturns.get(key.name);
      if (!wrap || !t.isTSFunctionType(typeAnnotation.typeAnnotation)) return;
      const fnType = typeAnnotation.typeAnnotation;
      if (!t.isTSTypeAnnotation(fnType.typeAnnotation)) return;
      fnType.typeAnnotation = t.tsTypeAnnotation(
        wrap(t.cloneNode(fnType.typeAnnotation.typeAnnotation, true)),
      );
      changed = true;
    },
    TSMethodSignature(path) {
      const { key, typeAnnotation } = path.node;
      if (!t.isIdentifier(key) || !t.isTSTypeAnnotation(typeAnnotation)) return;
      const wrap = derivedHookReturns.get(key.name);
      if (!wrap) return;
      typeAnnotation.typeAnnotation = wrap(
        t.cloneNode(typeAnnotation.typeAnnotation, true),
      );
      changed = true;
    },
  });
  if (!changed) return;
  program.scope.crawl();
  const holderImport = TYPE_IMPORTS[target];
  if (holderImport && !program.scope.hasBinding(holderImport.name)) {
    prependImports(program, [holderImport.line]);
  }
  file.moduleCode = `${printModule(ast)}\n`;
}
