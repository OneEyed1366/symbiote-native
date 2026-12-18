// The Babel packages that ship as CommonJS, loaded once for every module that builds an AST
import { createRequire } from 'node:module';
import type { TraverseOptions } from '@babel/traverse';
import type { Node } from '@babel/types';

const require_ = createRequire(import.meta.url);

// NOTE: `@babel/traverse` and `@babel/generator` are CommonJS with `exports.default`
export const traverse: (parent: Node, options: TraverseOptions) => void =
  require_('@babel/traverse').default;
export const babelTypes: typeof import('@babel/types') =
  require_('@babel/types');
