// `ts.createProgram` that reads `.vue` files the way `vue-tsc` does
import { proxyCreateProgram } from '@volar/typescript/lib/node/proxyCreateProgram.js';
import {
  createVueLanguagePlugin,
  getDefaultCompilerOptions,
} from '@vue/language-core';
import ts from 'typescript';
import { VUE_RUNTIME } from '../port/vue-sfc/runtime-names.ts';

// The template's own types come from the module an app of ours renders with
const createProgram = proxyCreateProgram(
  ts,
  ts.createProgram,
  (compiler, { options }) => [
    createVueLanguagePlugin<string>(
      compiler,
      options,
      getDefaultCompilerOptions(undefined, VUE_RUNTIME),
      fileName => fileName,
    ),
  ],
);

// A generated SFC imports `vue`, which an app's Metro points at the runtime package
export function createVueProgram(input: ts.CreateProgramOptions): ts.Program {
  const { resolvedFileName } = ts.resolveModuleName(
    VUE_RUNTIME,
    import.meta.filename,
    input.options,
    ts.sys,
  ).resolvedModule ?? { resolvedFileName: VUE_RUNTIME };
  const paths = { ...input.options.paths, vue: [resolvedFileName] };
  // Without it a `.vue` root is an extension tsc turns away
  const options = { ...input.options, paths, allowNonTsExtensions: true };
  return createProgram({ ...input, options });
}
